import {MathUtils, PerspectiveCamera, Vector3} from 'three'
import type {Recovery, RaceState, Road, RoadSample, Snapshot} from '../../core/types'
import type {Preferences} from '../../platform/profile'

type MotionSettings=Pick<Preferences,'dynamicFov'|'shake'>
type Shot='follow'|'roadside'|'front'|'wide'|'slide'|'arrest'|'steady'

const {clamp,lerp,smoothstep}=MathUtils
const shots=[
  {name:'roadside',length:1.75},
  {name:'front',length:2.8},
  {name:'wide',length:3.25},
] as const
const firstShot=1.05
const cycle=shots.reduce((sum,s)=>sum+s.length,0)

function distance(speed:number,t:number,stop:number){
  const until=Math.min(t,stop)
  return speed*until*(1-until/(2*stop))
}
function slowRider(r:RaceState['riders'][number]){
  r.throttle=0
  r.boosting=false
  r.action=r.queued=null
  r.telegraph=null
  r.stun=r.protection=r.hitCooldown=0
}
function onRoad(v:Vector3,lane:RoadSample,d:number,y:number){
  return v.copy(lane.center).addScaledVector(lane.right,d).setY(lane.center.y+lane.right.y*d+y)
}

/** 只给绘制器使用的副本。终局统计、事件和固定步快照继续由比赛控制。 */
export function createCinematic(camera:PerspectiveCamera,road:Road,source:Snapshot,previousSpeed:number){
  const start=structuredClone(source)
  const view=structuredClone(start) as RaceState
  const reason=start.result?.reason
  const rider=start.riders[0], player=view.riders[0]
  const broken=reason==='broken', arrested=reason==='arrested'
  const speed=broken?clamp(rider.speed||previousSpeed||5,2,39):
    Math.max(0,rider.speed||(arrested?previousSpeed:0))
  const duration=broken ? 2.55 : arrested ? .85 : 11
  const side=rider.d>.7?1:-1
  const focus=new Vector3(), other=new Vector3()
  let elapsed=0, shot:Shot='follow'

  const {s,d,h,yaw}=rider
  const pose={s,d,h,yaw,speed}
  const sliding:Recovery|null=broken?{
    phase:'roll', elapsed:0, duration:1.15,
    start:{...pose}, bike:{...pose}, person:{...pose},
  }:null
  player.recovery=sliding
  slowRider(player)
  const pursuit=start.police.filter(p=>p.duty==='pursuit'&&!p.recovery)
    .sort((a,b)=>Math.abs(a.s-rider.s)-Math.abs(b.s-rider.s))
  const parkings=pursuit.slice(0,3).map((p,slot)=>{
    // 两台近车在车身两侧留出落脚区，第三台留在后方。
    const d=rider.d+(slot===1?side:-side)*(slot===2?1.15:2.3)
    const end=rider.s+distance(speed,duration,duration)+[2.5,-1.8,-6][slot%3]
    const width=road.sample(end).width/2-.65
    return {id:p.id,end,d:clamp(d,-width,width),time:clamp(.9+Math.abs(p.s-end)/19+.16*slot,.9,3.1)}
  })
  const runDistance=(t:number)=>distance(speed,t,duration)
  function clock(t:number){
    // 损坏的开始阶段略放慢，随后恢复正常播放，滑停的时间和路程连续。
    return broken?t-.42*(1-Math.exp(-t/.7)):t
  }
  function locate(){
    const t=clock(elapsed), progress=clamp(t/duration,0,1)
    const traveled=runDistance(t)
    view.time=start.time+t
    player.s=rider.s+traveled
    const lane=road.sample(player.s)
    const margin=(lane.width/2)-(broken ? .62:1.35)
    const offset=broken?side*1.9:arrested?0:-rider.d*.55
    player.d=clamp(rider.d+offset*smoothstep(progress,0,1),-margin,margin)
    player.h=rider.h*(1-smoothstep(t,0,.65))
    player.speed=speed*(1-progress)
    player.wheelDistance=rider.wheelDistance+traveled
    player.yaw=rider.yaw*Math.exp(-t*5)
    player.steer=rider.steer*Math.exp(-t*6)
    player.lean=rider.lean*Math.exp(-t*3)
    player.brake=!broken&&progress<1&&(arrested||progress>.34) ? .28 : 0
    player.rpm=rider.rpm*(broken ? 1-smoothstep(progress,0,1) : Math.exp(-t*.65))
    if(sliding){
      sliding.elapsed=Math.min(t,sliding.duration)
      Object.assign(sliding.bike,{s:player.s,d:player.d,h:player.h,speed:player.speed,
        yaw:player.yaw+side*.63*smoothstep(t,0,1.5)})
      const ps=rider.s+distance(speed*.7,t,1.25)
      const wd=road.sample(ps).width/2-.65
      Object.assign(sliding.person,{s:ps,h:player.h,speed:Math.max(0,speed*.7*(1-t/1.25)),
        d:clamp(rider.d-side*1.7*smoothstep(t,0,1.25),-wd,wd)})
    }
    function coast(entry:RaceState['riders'][number],base:Snapshot['riders'][number]){
      if(base.retired||base.recovery)return
      const travel=Math.max(0,base.speed)*Math.min(t,16)
      entry.s=base.s+travel
      entry.wheelDistance=base.wheelDistance+travel
      entry.h=base.h*(1-smoothstep(t,0,.55))
      entry.yaw=base.yaw*Math.exp(-t*4)
      entry.lean=base.lean*Math.exp(-t*2)
      if(t>0)slowRider(entry)
    }
    for(let i=1;i<view.riders.length;i++)coast(view.riders[i],start.riders[i])
    for(let i=0;i<view.police.length;i++){
      const p=view.police[i], base=start.police[i]
      const slot=arrested?parkings.find(v=>v.id===p.id):undefined
      if(!slot){coast(p,base);continue}
      const stop=clamp(t/slot.time,0,1), mix=stop*(2-stop)
      p.s=lerp(base.s,slot.end,mix)
      p.d=lerp(base.d,slot.d,smoothstep(stop,0,1))
      p.speed=Math.min(25,2*Math.abs(slot.end-base.s)/slot.time)*(1-stop)
      p.wheelDistance=base.wheelDistance+Math.hypot(p.s-base.s,p.d-base.d)
      p.lean=base.lean*(1-stop)
      p.yaw=base.yaw*(1-stop)
      p.brake=stop<1?.5:0
      slowRider(p)
    }
    for(let i=0;i<view.traffic.length;i++){
      view.traffic[i].s=start.traffic[i].s+Math.min(t,16)*start.traffic[i].speed
    }
  }
  function compose(settings:MotionSettings,reduced:boolean){
    const stable=reduced||!settings.dynamicFov||!settings.shake
    const lane=road.sample(player.s)
    let eyeS=player.s-6.3, sideOffset=player.d, eyeY=2.7, focusY=1, fov=54
    shot='follow'
    if(stable){
      shot='steady'
      eyeS-=1.7
      eyeY=3.25
      fov=58
    }else if(broken||arrested){
      shot=broken?'slide':'arrest'
      const mix=smoothstep(elapsed,0,1.5)
      eyeS-=mix*(broken?6.8:4.2)
      sideOffset=clamp(player.d-side*mix*3,-lane.width/2+.65,lane.width/2-.65)
      eyeY+=mix*(broken?1.25:2.1)
      focusY=lerp(1,.65,mix)
    }else if(elapsed>=firstShot){
      let cutTime=(elapsed-firstShot)%cycle
      for(const cut of shots){
        if(cutTime<cut.length){shot=cut.name;break}
        cutTime-=cut.length
      }
      if(shot==='roadside'){
        eyeS=rider.s+runDistance(elapsed-cutTime+1.1)
        const edge=road.sample(eyeS).width/2
        sideOffset=-edge+.72
        eyeY=.62
        focusY=.91
        fov=52
      }else if(shot==='front'){
        eyeS=player.s+5.1+cutTime*.38
        sideOffset=clamp(player.d-3.55,-lane.width/2+.65,lane.width/2-.65)
        eyeY=1.62
        fov=52
      }else if(shot==='wide'){
        eyeS=player.s-20-cutTime*1.45
        sideOffset=lane.tunnel?player.d:-lane.width*.33
        eyeY=lane.tunnel?3.6:10.5+cutTime*.55
        fov=48
      }
    }
    const eyeLane=road.sample(eyeS)
    const ceiling=eyeLane.tunnel?3.7:Infinity
    onRoad(camera.position,eyeLane,sideOffset,Math.min(ceiling,eyeY)+player.h*.45)
    onRoad(focus,lane,player.d,focusY+player.h)
    if(sliding){
      onRoad(other,road.sample(sliding.person.s),sliding.person.d,.56+sliding.person.h)
      focus.lerp(other,.36)
    }
    camera.fov=settings.dynamicFov?fov:58
    camera.lookAt(focus)
    // 结算卡在左侧。将人物向右取景，较窄的窗口额外留出边缘空间。
    const framing=.43*smoothstep(elapsed,0,.62)
    camera.rotateY(Math.atan(framing*Math.tan(camera.fov*Math.PI/360)*camera.aspect))
    camera.updateProjectionMatrix()
  }
  return {
    raceId:start.raceId,
    update(dt:number,settings:MotionSettings,reduced:boolean){
      elapsed+=Math.max(0,dt)
      locate()
      compose(settings,reduced)
      return view as Snapshot
    },
    info:()=>({cinematicShot:shot,cinematicTime:elapsed}),
  }
}
