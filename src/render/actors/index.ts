import {
  DataTexture, Group, LinearFilter, Mesh, MeshBasicMaterial, MeshPhongMaterial,
  PlaneGeometry, Scene, type Object3D, type Material, type BufferGeometry,
} from 'three'
import { BIKE } from '../../config/race'
import type { Pose, Road, Snapshot, TrafficState, RaceEvent } from '../../core/types'
import { feedbackCursor } from '../../audio/feedback'
import { createSupplies, equipment } from './gear'
import { createNitroMarkers } from './nitro'
import { makePatrol } from './patrol'
import { makeBike } from './bike'
import { ease, makeRider } from './rider'
import { coal, graphite, group, ivory, mesh, Parts, rubber, steel } from './shapes'
import { automobile } from './traffic'

type Rider=Snapshot['riders'][number]

/** 远处保留车轮、姿态、骑行服与灯光轮廓，所有形状合为一次绘制。 */
function distantBike(color:number){
  const p=new Parts()
  for(const z of [-BIKE.wheelbase/2,BIKE.wheelbase/2]){
    p.rod(rubber,[-.093,BIKE.radius,z],[.093,BIKE.radius,z],BIKE.radius,BIKE.radius,12)
    p.rod(steel,[0,.702,z*.42],[0,.33,z],.081)
  }
  p.loft(graphite,[[-.54,.741,.118,.155],[-.145,.56,.18,.292],[.286,.604,.159,.182],[.77,.826,.11,.07]])
  p.loft(color,[[-.506,.798,.171,.099],[-.242,.845,.196,.149],[.18,.721,.164,.074],[.814,.875,.126,.052]])
  p.box(0xff250d,[0,.846,.819],[.231,.048,.021],1.8)
  p.rod(color,[0,.883,.196],[0,1.265,-.102],.168,.224)
  p.oval(ivory,[0,1.402,-.241],[.158,.175,.174],8)
  p.oval(color,[0,1.386,-.242],[.165,.103,.189],8)
  for(const s of [-1,1]){
    p.rod(coal,[s*.169,.364,.136],[s*.228,.705,-.122],.068,.092)
    p.rod(graphite,[s*.213,.681,-.115],[s*.09,.914,.221],.093,.098)
    p.rod(color,[s*.177,1.214,-.107],[s*.343,1.01,-.413],.091,.057)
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
    const {center,right,slope,heading}=road.sample(pose.s)
    obj.position.set(center.x+right.x*pose.d,center.y+right.y*pose.d+pose.h,center.z+right.z*pose.d)
    obj.rotation.set(0,-heading,0)
    obj.rotateX(slope)
    obj.rotateY((reverse?Math.PI:0)-pose.yaw)
  }

  function buildRider(r:Rider){
    const parent=group(root,'车手-'+r.id)
    const hero=r.id===0
    const paint=new MeshPhongMaterial({vertexColors:true,shininess:36,specular:0x414454})
    const frame=group(parent,'机车'), human=group(parent,'骑手')
    const tilt=group(frame,'压弯')
    // 发车时仅创建镜头附近的完整模型。第一次驶近后保留骨架，反复超车无需重新上传几何。
    let bike:ReturnType<typeof makeBike>|undefined, animate:ReturnType<typeof makeRider>|undefined
    const distant=hero?null:mesh(frame,'远景',distantBike(r.color),shader)
    const ground=shadow(parent,1.38,3.31)
    const foot=shadow(parent,.924,1.387)
    const patrol=r.style==='police'?makePatrol(frame,paint,ground,map):null
    function update(current:Rider, distance:number,state:Snapshot){
      const rec=current.recovery
      const progress=rec?ease(rec.elapsed/Math.max(.001,rec.duration)):0
      const vehicle=rec?.bike??current
      // 近身预警和动作保留完整骨架。普通车手切换时留 1.5 米余量，避免并排行驶时来回闪变。
      const limit=current.telegraph||current.action||current.protection>0?21:light?10:15
      const far=!!distant&&!rec&&distance>limit+(distant.visible?0:1.5)
      place(frame,vehicle)
      ground.position.copy(frame.position)
      ground.position.y+=.024-vehicle.h
      ground.quaternion.copy(frame.quaternion)
      ground.material.opacity=.67/(1+Math.max(0,vehicle.h))
      ground.visible=distance<(light?76:114)
      // 车辆侧倒时将车体抬起少许，确保把手与护盖最终落在路面。
      const fall=rec?rec.phase==='roll'?progress:rec.phase==='mount'?1-ease(progress*2):1:0
      const lean=rec?fall*1.276:current.lean
      frame.position.y+=.266*fall+.046*Math.abs(Math.sin(lean))
      tilt.rotation.z=-lean
      tilt.visible=human.visible=!far
      foot.visible=false
      if(distant){
        distant.visible=far
        distant.rotation.z=-lean
      }
      patrol?.(state.time,lean,'duty' in current && current.duty==='pursuit'&&!rec,!far&&vehicle.h<.1)
      if(far)return
      bike??=makeBike(tilt,paint,r.color,hero)
      animate??=makeRider(human,paint,r.color,r.id,hero,gear,light)
      const spin=-current.wheelDistance/BIKE.radius
      bike.front.rotation.x=bike.rear.rotation.x=spin
      bike.rack.rotation.y=-current.steer*.34
      bike.lamp.color.setScalar(current.brake>.03?5:.87)
      paint.emissive.setHex(0x4ceaff).multiplyScalar(current.protection>0?.09+.06*Math.sin(10*current.protection):0)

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
          human.position.lerp(frame.position,progress)
          human.quaternion.slerp(frame.quaternion,progress)
        }
      }
      animate(current,bike.rack,state.time,hits.has(r.id),state.raceId)
    }
    return {parent,color:r.color,update}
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
  function update(state:Snapshot,events:readonly RaceEvent[]=[]){
    if(disposed||!state.riders.length)return
    const here=state.riders[0].s
    hits.clear()
    consume(state.raceId,events,e=>{
      if(e.type!=='hit')return
      hits.add(e.source)
      if(e.target!==undefined)hits.add(e.target)
    })
    supplies.update(state)
    nitro.update(state)
    const vehicles=state.police.length?[...state.riders,...state.police]:state.riders
    for(const r of vehicles){
      let entry=riders.get(r.id)
      if(!entry||entry.color!==r.color){
        if(entry)remove(entry.parent)
        entry=buildRider(r)
        riders.set(r.id,entry)
      }
      const delta=r.s-here
      entry.parent.visible=delta>=-44&&delta<470&&(r.id===0||!r.retired)
      if(entry.parent.visible)entry.update(r,Math.abs(delta),state)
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
  return {update,dispose}
}
