import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import type { Pose, Road, Snapshot } from '../../core/types'
import { defaults, type Preferences } from '../../platform/profile'

const clamp = MathUtils.clamp
const smooth = MathUtils.damp

function anchor(road:Road,p:Pose) {
  const sample=road.sample(p.s)
  return new Vector3(sample.center.x+sample.right.x*p.d,sample.center.y+p.h,
    sample.center.z+sample.right.z*p.d)
}

/** 普通跟拍只平滑相对偏移。把整台相机延迟一个世界坐标帧会让高速时车手突然变小。 */
export function createCameraRig(camera:PerspectiveCamera,road:Road) {
  const eye = new Vector3(), focus = new Vector3(), aim=new Vector3()
  let lastRace=-1, lastS=-Infinity, prevTime=-1
  let d=0, air=0, curve=0, tilt=0, side=0, fov=54, recoveryMix=0, targetSide=0
  camera.near = .06
  camera.far = Math.max(camera.far,650)
  camera.updateProjectionMatrix()

  function update(s:Snapshot,dt:number,settings:Pick<Preferences,'dynamicFov'|'shake'>=defaults) {
    const r=s.riders[0]
    const snap=s.raceId!==lastRace || Math.abs(lastS-r.s)>20 || s.time<prevTime
    const frameDt=clamp(dt,0,.1)
    const ease=(before:number, after:number, response:number)=>snap?after:smooth(before,after,response,frameDt)
    const fast=clamp(r.speed/64,0,1)
    const here=road.sample(r.s), ahead=road.sample(r.s+17+fast*27)
    // 优先照顾当前缠斗目标，其次看向正在预警的车手。警摩同样参与构图。
    let nearest=Infinity
    targetSide=0
    const consider=(other:Snapshot['riders'][number])=>{
      const ds=Math.abs(other.s-r.s), dd=other.d-r.d
      if(other.id===r.id||other.recovery||other.retired||ds>=2.8||Math.abs(dd)>=3.5)return
      const cost=ds+Math.abs(dd)*.5-(s.duel.target===other.id?10:other.telegraph&&other.attackTarget===r.id?5:0)
      if(cost>=nearest)return
      nearest=cost
      targetSide=clamp(dd*.22,-.53,.53)
    }
    for(const other of s.riders)consider(other)
    for(const officer of s.police)if(officer.duty==='pursuit')consider(officer)
    d=ease(d,r.d,15)
    side=ease(side,targetSide,4.2)
    air=ease(air,Math.min(.58*r.h,1.9),9)
    curve=ease(curve,clamp((ahead.heading-here.heading)*.36+r.yaw*.19,-.125,.125),6)
    tilt=ease(tilt,here.slope*.63+ahead.slope*.37,7)
    fov=settings.dynamicFov ? ease(fov,54+fast*5+(r.boosting?6:0)+Math.abs(side)*3.5,5) : 58
    recoveryMix=ease(recoveryMix,r.recovery?1:0,6)
    const narrow=Math.max(0,1.5-camera.aspect)
    const along=new Vector3(Math.sin(here.heading),0,-Math.cos(here.heading))
    const right=new Vector3(here.right.x,0,here.right.z)
    const back=5.04+.50*fast+.8*narrow
    const height=2.04+fast*.40+air
    const base=new Vector3(here.center.x,here.center.y,here.center.z)
    eye.copy(base).addScaledVector(right,d+.47*side).addScaledVector(along,-back)
    eye.y+=height-back*tilt
    focus.copy(eye).addScaledVector(along,18).addScaledVector(right,18*curve+.53*side)
    focus.y+=18*(tilt-.161-fast*.027-air*.066)
    if(r.recovery) {
      const person=anchor(road,r.recovery.person), bike=anchor(road,r.recovery.bike)
      const middle=person.clone().lerp(bike,.45)
      const spread=person.distanceTo(bike)
      const farthestD=Math.abs(r.recovery.person.d)>Math.abs(r.recovery.bike.d)?
        r.recovery.person.d:r.recovery.bike.d
      const offset=(farthestD>0?-1:1)*clamp(3+spread*.12,3,4.8)
      const accidentEye=middle.clone().addScaledVector(right,offset)
        .addScaledVector(along,-5.3-spread*(.50+.20*narrow))
      accidentEye.y+=3.15+spread*.16
      middle.y+=.8
      // 首先保证两者可见，再逐渐侧移，跨坐末段回到道路后方。
      const blend=r.recovery.phase==='mount' ?
        1-MathUtils.smoothstep(r.recovery.elapsed/Math.max(.01,r.recovery.duration),.12,1) : 1
      eye.lerp(accidentEye,blend)
      aim.copy(middle).sub(accidentEye).normalize().multiplyScalar(18)
      focus.lerp(aim.add(eye),blend)
    }
    camera.position.lerp(eye,snap?1:1-Math.exp(-frameDt*(r.recovery?16:recoveryMix>.1?17:78)))
    // 移动时看向与注视点相同的方向，避免世界坐标滞后引起呼吸感。
    camera.lookAt(focus.sub(eye).add(camera.position))
    // 只在真正摔车的起始 240 毫秒轻晃视线。每帧从跟拍方向算起，暂停重绘不叠加。
    if(settings.shake && r.recovery?.phase==='roll' && r.recovery.elapsed<.24){
      const t=r.recovery.elapsed, strength=(1-t/.24)**2
      camera.rotateX(.012*Math.cos(68*t)*strength)
      camera.rotateZ(.009*Math.sin(53*t)*strength)
    }
    if(Math.abs(camera.fov-fov)>.001) {
      camera.fov=fov
      camera.updateProjectionMatrix()
    }
    lastRace=s.raceId
    lastS=r.s
    prevTime=s.time
  }
  return {update,dispose(){lastRace=-1}}
}
