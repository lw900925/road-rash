import {
  DataTexture, Group, LinearFilter, Mesh, MeshBasicMaterial, MeshPhongMaterial,
  PlaneGeometry, Scene, Vector3, type Object3D, type Material, type BufferGeometry,
} from 'three'
import { bikes } from '../../config/catalog'
import { mounts } from './bike-fit'
import type { Pose, Road, Snapshot, TrafficState, RaceEvent } from '../../core/types'
import { feedbackCursor } from '../../audio/feedback'
import { createSupplies, equipment } from './gear'
import { createNitroMarkers } from './nitro'
import { makePatrol } from './patrol'
import { makeBike, settleBike } from './bike'
import { ease, makeRider } from './rider'
import { coal, graphite, group, ivory, mesh, Parts, rubber, signs, steel } from './shapes'
import { automobile } from './traffic'

type Rider=Snapshot['riders'][number]

/** 远处保留车轮、姿态、骑行服与灯光轮廓，所有形状合为一次绘制。 */
function distantBike({color,bike}:Rider){
  const p=new Parts()
  const a=mounts[bike], {axle,radius:r,bend,tail:[tw,ty,tz],saddle:[,y,z]}=a
  for(const side of signs){
    const w=side<0?a.frontWidth:a.rearWidth
    p.rod(rubber,[-w,r,side*axle],[w,r,side*axle],r,r,12)
    p.rod(steel,[0,y-.081,side*axle*.42],[0,r,side*axle],.064)
  }
  const tank=bike==='storm'?.845:y+.055
  p.loft(graphite,[[-.54,tank-.098,.118,.145],[-.145,y-.234,.18,.263],[.287,y-.176,.159,.153],[tz,ty-.04,tw,.054]])
  p.loft(color,[[-.506,tank-.06,.151,.099],[-.242,tank,.191,.123],[z,y-.062,.142,.062],[tz,ty,tw,.052]])
  p.box(0xff250d,[0,ty,tz+.009],[tw*2,.047,.022],2)
  if(bike==='storm'){
    p.rod(steel,[.21,.278,.181],[.244,.307,1.031],.07)
    p.rod(ivory,[0,.851,-.63],[0,.851,-.82],.138)
  }else if(bike==='shadow'){
    p.loft(color,[[-.896,.828,.123,.065],[-.41,.629,.238,.311],[.186,.316,.115,.077]])
  }else if(bike==='eagle'){
    p.box(color,[0,.921,-axle],[.206,.07,.706])
    p.box(ivory,[0,1.048,-axle],[.271,.267,.117])
    p.rod(steel,[.154,.654,.236],[.2,.819,.842],.075)
  }else if(bike==='aurora'){
    p.box(graphite,[0,1.049,-.63],[.351,.398,.106])
    for(const side of signs){
      p.box(graphite,[side*.248,.675,.669],[.21,.35,.426])
      p.box(color,[side*.248,.743,.89],[.187,.083,.025])
    }
  }
  // 用同一俯身角计算头盔和肩膀，避免前后景切换时重机和仿赛的姿态跳变。
  const top=y+.095, c=Math.cos(bend+.125), s=Math.sin(bend+.125)
  p.rod(color,[0,top,z],[0,top+.443*c,z-.443*s],.168,.224)
  p.oval(ivory,[0,top+.66*c,z-.66*s-.05],[.158,.175,.174],8)
  p.oval(color,[0,top+.647*c,z-.66*s-.051],[.165,.103,.189],8)
  for(const side of signs){
    const [x,gy,gz]=a.grip(side)
    p.rod(coal,a.footpeg(side),[side*.228,y-.106,-.122],.068,.092)
    p.rod(graphite,[side*.213,y-.106,-.115],[side*.09,top,z],.093,.098)
    p.rod(color,[side*.177,top+.42*c,z-.42*s],[x,gy,gz-axle],.091,.057)
  }
  return p
}

function shadowMap(){
  const n=32, data=new Uint8Array(n*n*4)
  for(let i=0;i<n*n;i++){
    const x=(i%n+.5)*2/n-1,y=(Math.floor(i/n)+.5)*2/n-1
    data.set([255,255,255,Math.floor(255*ease(1-x*x-y*y))],i*4)
  }
  const map=new DataTexture(data,n,n)
  map.magFilter=map.minFilter=LinearFilter
  map.needsUpdate=true
  return map
}

/** 所有原始素材均为本模块原创的程序化几何和径向阴影。场景与光照由外部维护。 */
export function createActors(scene:Scene,road:Road,light=false){
  const consume=feedbackCursor(), hits=new Set<number>()
  const strikes=new Map<number,RaceEvent>()
  const impact=new Vector3()
  const root=group(scene,'车辆与骑手')
  const shader=new MeshPhongMaterial({vertexColors:true,shininess:31,specular:0x393b42})
  const map=shadowMap(), pad=new PlaneGeometry(1,1).rotateX(-Math.PI/2)
  const gear=equipment()
  const shared=new Set([...Object.values(gear),pad])
  const supplies=createSupplies(root,road,gear)
  const nitro=createNitroMarkers(root,road,map)
  function shadow(parent:Group,width:number,length:number){
    const shade=new Mesh(pad,new MeshBasicMaterial({map,color:0x090815,transparent:true,opacity:.61,
      depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-1}))
    shade.scale.set(width,1,length)
    parent.add(shade)
    return shade
  }

  function remove(g:Group){
    g.removeFromParent()
    const materials=new Set<Material>(), geometries=new Set<BufferGeometry>()
    g.traverse(m=>{
      if(!(m instanceof Mesh)) return
      if(!shared.has(m.geometry))geometries.add(m.geometry)
      if(m.material!==shader)materials.add(m.material)
    })
    materials.forEach(m=>m.dispose())
    geometries.forEach(g=>g.dispose())
  }

  /** 模型本地 -Z 是车头，绕 +Y 的负转角对应道路的正右转角。 */
  function place(obj:Object3D,pose:Readonly<Pose>,reverse=false){
    const sample=road.sample(pose.s), {center,right,slope,heading}=sample
    obj.position.set(center.x+right.x*pose.d,center.y+right.y*pose.d+pose.h,center.z+right.z*pose.d)
    obj.rotation.set(0,-heading,0)
    obj.rotateX(slope)
    obj.rotateY((reverse?Math.PI:0)-pose.yaw)
    return sample
  }

  function buildRider(r:Rider){
    const parent=group(root,'车手-'+r.id)
    const hero=r.id===0, dimensions=bikes[r.bike], fit=mounts[r.bike]
    const paint=new MeshPhongMaterial({vertexColors:true,shininess:36,specular:0x414454})
    const frame=group(parent,'机车'), human=group(parent,'骑手')
    const tilt=group(frame,'压弯')
    // 发车时仅创建镜头附近的完整模型。第一次驶近后保留骨架，反复超车无需重新上传几何。
    let bike:ReturnType<typeof makeBike>|undefined, animate:ReturnType<typeof makeRider>|undefined
    const distant=hero?null:mesh(frame,'远景',distantBike(r),shader)
    const ground=shadow(parent,dimensions.width*1.82,dimensions.length*1.56)
    const foot=shadow(parent,.924,1.387)
    const patrol=r.style==='police'?makePatrol(frame,paint,ground,map):null
    function update(current:Rider, distance:number,state:Snapshot,lowFlash:boolean){
      const rec=current.recovery
      const progress=rec?ease(rec.elapsed/Math.max(.001,rec.duration)):0
      const vehicle=rec?.bike??current
      // 近身预警和动作保留完整骨架。普通车手切换时留 1.5 米余量，避免并排行驶时来回闪变。
      const limit=current.telegraph||current.action||current.protection>0?21:light?10:15
      const far=!!distant&&!rec&&distance>limit+(distant.visible?0:1.5)
      const sample=place(frame,vehicle)
      ground.position.copy(frame.position)
      ground.position.y+=.024-vehicle.h
      ground.quaternion.copy(frame.quaternion)
      ground.material.opacity=.67/(1+Math.max(0,vehicle.h))
      ground.visible=distance<(light?76:114)
      // 车辆侧倒时将车体抬起少许，确保把手与护盖最终落在路面。
      const fall=rec?rec.phase==='roll'?progress:rec.phase==='mount'?1-ease(progress*2):1:0
      const lean=rec?fall*1.276:current.lean
      const turn=-current.steer*.34
      settleBike(frame,fit,hero,lean,turn,fall)
      if(!rec&&vehicle.h>.012){
        // 起飞时跟随实际运动方向，接近路面后回到两轮的接地俯仰。
        const pitch=Math.atan2(current.vy,Math.max(6,current.speed))-sample.slope
        frame.rotateX(Math.max(-.16,Math.min(.16,pitch))*ease((vehicle.h-.012)/.055))
      }
      tilt.rotation.z=-lean
      tilt.visible=human.visible=!far
      foot.visible=false
      if(distant){
        distant.visible=far
        distant.rotation.z=-lean
      }
      patrol?.(state.time,lean,'duty' in current && current.duty==='pursuit'&&!rec,!far&&vehicle.h<.1,lowFlash)
      if(far)return
      bike??=makeBike(tilt,paint,r.color,hero,r.bike)
      animate??=makeRider(human,paint,r.color,r.id,hero,gear)
      const spin=-current.wheelDistance/dimensions.radius
      bike.front.rotation.x=bike.rear.rotation.x=spin
      bike.rack.rotation.y=turn
      bike.lamp.color.setScalar(current.brake>.03?(lowFlash?1.9:3.3):1.04)
      // 低闪烁用恒定的青色表示保护期，保留刹车灯和追捕车轮廓。
      const glow=lowFlash ? .09 : .09+.06*Math.sin(10*current.protection)
      paint.emissive.setHex(0x4ceaff).multiplyScalar(current.protection>0?glow:0)

      let mountSide=-1
      if(!rec){
        human.position.copy(frame.position)
        human.quaternion.copy(frame.quaternion).multiply(tilt.quaternion)
      } else {
        place(human,rec.person)
        foot.position.copy(human.position)
        foot.position.y+=.022-rec.person.h
        foot.quaternion.copy(human.quaternion)
        foot.visible=true
        if(rec.phase==='mount'){
          const approach=rec.person.d-rec.bike.d
          mountSide=Math.sign(Math.abs(approach)>.065?approach:-Math.sin(rec.person.yaw))||-1
          const groundY=human.position.y
          human.position.lerp(frame.position,ease(progress/.84))
          human.position.y=groundY+(frame.position.y-groundY)*ease((progress-.54)/.46)
          human.quaternion.slerp(frame.quaternion,ease(progress/.62))
        }
      }
      const strike=strikes.get(r.id)
      const point=current.action&&strike?.actionId===current.action.id?strike.point:undefined
      if(point){
        const lane=road.sample(point.s)
        impact.set(lane.center.x+lane.right.x*point.d,lane.center.y+lane.right.y*point.d+point.h,
          lane.center.z+lane.right.z*point.d)
        human.worldToLocal(impact)
      }
      animate(current,bike.rack,state.time,hits.has(r.id),point?impact:undefined,mountSide,state.raceId,light,lowFlash)
    }
    return {parent,color:r.color,bike:r.bike,update}
  }

  function buildTraffic(car:Readonly<TrafficState>){
    const parent=group(root,'社会车-'+car.id)
    const model=mesh(parent,'车身',automobile(car.kind,car.color),shader)
    if(car.kind==='truck')model.scale.set(car.width/2.46,car.height/3.35,car.length/8.4)
    else model.scale.set(car.width/1.88,car.height/(car.kind==='pickup'?1.78:1.44),car.length/4.76)
    shadow(parent,car.width*1.56,car.length*1.49).position.y=.02
    return {parent,color:car.color,kind:car.kind}
  }

  const riders=new Map<number,ReturnType<typeof buildRider>>()
  const traffic=new Map<number,ReturnType<typeof buildTraffic>>()
  let disposed=false
  function update(state:Snapshot,events:readonly RaceEvent[]=[],lowFlash=false){
    if(disposed||!state.riders.length)return
    const here=state.riders[0].s
    hits.clear()
    strikes.clear()
    consume(state.raceId,events,e=>{
      if(e.type!=='hit')return
      hits.add(e.source)
      strikes.set(e.source,e)
      if(e.target!==undefined)hits.add(e.target)
    })
    supplies.update(state)
    nitro.update(state,lowFlash)
    const vehicles=state.police.length?[...state.riders,...state.police]:state.riders
    for(const r of vehicles){
      let entry=riders.get(r.id)
      if(!entry||entry.color!==r.color||entry.bike!==r.bike){
        if(entry)remove(entry.parent)
        entry=buildRider(r)
        riders.set(r.id,entry)
      }
      const delta=r.s-here
      entry.parent.visible=delta>=-44&&delta<470&&(r.id===0||!r.retired)
      if(entry.parent.visible)entry.update(r,Math.abs(delta),state,lowFlash)
    }
    for(const car of state.traffic){
      let entry=traffic.get(car.id)
      if(!entry||entry.color!==car.color||entry.kind!==car.kind){
        if(entry)remove(entry.parent)
        entry=buildTraffic(car)
        traffic.set(car.id,entry)
      }
      entry.parent.visible=car.s>here-44&&car.s<here+470
      if(entry.parent.visible)place(entry.parent,car,car.speed<0)
    }
    for(const [id,entry] of traffic) if(!state.traffic.some(c=>c.id===id)){
      remove(entry.parent);traffic.delete(id)
    }
    for(const [id,entry] of riders) if(!vehicles.some(r=>r.id===id)){
      remove(entry.parent);riders.delete(id)
    }
  }
  function dispose(){
    if(disposed)return
    disposed=true
    supplies.dispose()
    nitro.dispose()
    remove(root)
    for(const geometry of shared)geometry.dispose()
    map.dispose();shader.dispose()
    riders.clear();traffic.clear()
  }
  return {update,dispose,setLight(value:boolean){light=value}}
}
