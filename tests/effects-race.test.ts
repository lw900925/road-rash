import { InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Scene, ShaderMaterial, Vector3 } from 'three'
import { expect, it, vi } from 'vitest'
import { configFor, initialRace, rider } from '../src/config/race'
import type { RaceEvent } from '../src/core/types'
import { createActors } from '../src/render/actors'
import { tips } from '../src/render/actors/gear'
import { createEffects } from '../src/render/effects'
import { poseSample, straight } from './fixtures/race'

const hit:RaceEvent={
  raceId:1,step:10,seq:0,type:'hit',source:0,target:1,actionId:1,side:'right',kind:'short',at:.3,
  point:{s:50.37,d:1.22,h:1.1},item:'bat'
}

it('完整车队、警摩与卡车均可绘制，警灯随比赛时间变化并在驶离时熄灭',()=>{
  const scene=new Scene(), actors=createActors(scene,straight)
  const s=initialRace(1,{...configFor(1),rivals:28})
  s.phase='racing'
  for(const r of s.riders)if(r.id)r.style='race'
  const last=s.riders[28]
  last.s=90
  s.police=Array.from({length:3},(_,i)=>({...rider(100+i),style:'police',s:3+i*5,d:2,duty:'pursuit'}))
  s.traffic=[{id:1000,kind:'truck',length:8.4,width:2.46,height:3.35,s:10,d:4,
    speed:20,yaw:0,h:0,color:0x4466ee}]
  actors.update(s)
  for(const r of [...s.riders,...s.police])expect(scene.getObjectByName('车手-'+r.id)).toBeDefined()
  const tail=scene.getObjectByName('车手-28')!
  expect(tail.getObjectByName('远景')?.visible).toBe(true)
  expect(tail.getObjectByName('骑行服')).toBeUndefined()
  last.s=1.2
  actors.update(s)
  const jacket=tail.getObjectByName('骑行服')
  expect(jacket).toBeDefined()
  const glove=(tail.getObjectByName('左手') as Mesh).geometry
  expect(glove).toBe((tail.getObjectByName('右手') as Mesh).geometry)
  const removed=vi.fn()
  glove.addEventListener('dispose',removed)
  last.s=52
  actors.update(s)
  last.s=1.7
  actors.update(s)
  expect(tail.getObjectByName('骑行服')).toBe(jacket)
  expect(scene.getObjectByName('车身')!.scale.toArray()).toEqual([1,1,1])
  const patrol=scene.getObjectByName('车手-100')!
  expect(patrol.getObjectByName('巡逻边箱')).toBeDefined()
  const beacon=patrol.getObjectByName('红灯') as Mesh
  const material=beacon.material as MeshBasicMaterial
  const intensity=material.color.r
  s.time=.1
  actors.update(s)
  const changed=material.color.r
  expect(changed).not.toBe(intensity)
  actors.update(s)
  expect(material.color.r).toBe(changed)
  expect(patrol.getObjectByName('警灯反光')!.visible).toBe(true)
  s.police[0].duty='leaving'
  actors.update(s)
  expect(patrol.getObjectByName('警灯反光')!.visible).toBe(false)
  const released=vi.fn()
  material.addEventListener('dispose',released)
  s.police=[]
  actors.update(s)
  expect(released).toHaveBeenCalledTimes(1)
  expect(scene.getObjectByName('车手-100')).toBeUndefined()
  actors.dispose()
  expect(removed).toHaveBeenCalledTimes(1)
  expect(scene.children).toHaveLength(0)
})

it('补给与随身道具共享几何，换装及最后一次动作锁定原道具，侧踢保持双手握把',()=>{
  const scene=new Scene(), actors=createActors(scene,straight)
  const s=poseSample(), r=s.riders[0]
  const items=['bat','baton','chain'] as const
  s.supplies=items.map((item,id)=>({id,item,s:65,d:2.7*(id-1)}))
  actors.update(s)
  const hero=scene.getObjectByName('车手-0')!
  const hand=hero.getObjectByName('左手')!
  const start=hand.position.clone()
  const mount=hero.getObjectByName('左道具挂点')!
  const released=vi.fn()
  for(const [i,item] of items.entries()){
    const icon=scene.getObjectByName('图标-'+item) as Mesh
    icon.geometry.addEventListener('dispose',released)
    r.item=null
    r.action={id:i,side:'left',kind:'short',phase:'active',elapsed:.11,duration:.31,item,hit:false}
    s.time+=.35
    const source=structuredClone(s)
    actors.update(s)
    expect(s).toEqual(source)
    const held=hero.getObjectByName('随身-'+item) as Mesh
    expect(held.geometry).toBe(icon.geometry)
    expect(held.visible).toBe(true)
    expect(held.getWorldPosition(new Vector3()).distanceTo(mount.getWorldPosition(new Vector3()))).toBeLessThan(1e-6)
    s.time+=.016
    r.action.elapsed+=.016
    actors.update(s)
    const ribbon=hero.getObjectByName('动作弧光') as Mesh
    const pos=ribbon.geometry.getAttribute('position')
    const tip=new Vector3(0,tips[item],0).applyQuaternion(held.quaternion).add(held.position)
    expect(ribbon.visible).toBe(true)
    expect(new Vector3().fromBufferAttribute(pos,1).distanceTo(tip)).toBeLessThan(1e-5)
    r.action=null
    s.time+=.15
    actors.update(s)
    expect(held.visible).toBe(false)
    expect(ribbon.visible).toBe(false)
  }
  r.item='chain'
  r.action={id:7,side:'left',kind:'long',phase:'active',elapsed:.11,duration:.3,hit:false}
  s.supplies=[]
  actors.update(s)
  expect(hand.position.distanceTo(start)).toBeLessThan(1e-6)
  expect(hero.getObjectByName('随身-chain')!.visible).toBe(true)
  expect(scene.getObjectByName('补给-0')).toBeUndefined()
  expect(released).not.toHaveBeenCalled()
  actors.dispose()
  expect(released).toHaveBeenCalledTimes(3)
})

it('预备动作只由主动侧驱动，命中保持双方局部姿势 40 毫秒，车辆和转向继续变化',()=>{
  const scene=new Scene(), actors=createActors(scene,straight)
  const s=poseSample(), [r,other]=s.riders
  const local=(id:number,name:string)=>scene.getObjectByName('车手-'+id)!.getObjectByName(name)!
  actors.update(s)
  const left=local(0,'左手').position.clone(), right=local(1,'右手').position.clone()
  r.warning='left'
  other.telegraph='right'
  actors.update(s)
  expect(local(0,'左手').position.toArray()).toEqual(left.toArray())
  expect(local(1,'右手').position.y-right.y).toBeGreaterThan(.15)
  other.telegraph=null
  other.hitCooldown=.32
  r.action={id:1,side:'right',kind:'short',item:'bat',phase:'active',elapsed:.081,duration:.3,hit:true}
  actors.update(s,[hit])
  const wrist=local(0,'右手').position.clone(), target=local(1,'躯干').quaternion.clone()
  const before=local(0,'机车').position.z
  s.time+=.039
  r.action.elapsed+=.039
  r.s+=2
  r.steer=.7
  r.wheelDistance+=2
  other.hitCooldown-=.039
  actors.update(s,[hit])
  expect(local(0,'右手').position.distanceTo(wrist)).toBeLessThan(1e-6)
  expect(local(1,'躯干').quaternion.angleTo(target)).toBeLessThan(1e-6)
  expect(local(0,'机车').position.z).toBeCloseTo(before-2)
  expect(local(0,'后轮').rotation.x).not.toBe(0)
  expect(local(0,'转向架').rotation.y).not.toBe(0)
  s.time+=.03
  r.action.elapsed+=.03
  other.hitCooldown-=.03
  actors.update(s)
  expect(local(0,'右手').position.distanceTo(wrist)).toBeGreaterThan(.01)
  expect(local(1,'躯干').quaternion.angleTo(target)).toBeGreaterThan(.01)
  actors.dispose()
})

for(const light of [false,true]) it((light?'触屏':'电脑')+'按真实事件点爆裂，速度线渐入渐出，暂停冻结且资源有界',()=>{
  const scene=new Scene(), s=poseSample(), effects=createEffects(scene,straight,light)
  const sparks=scene.getObjectByName('比赛轨迹') as InstancedMesh
  const lines=scene.getObjectByName('氮气边缘速度线') as Mesh
  const controls=(lines.material as ShaderMaterial).uniforms
  s.riders[0].boosting=true
  effects.update(s,[])
  s.time+=.032
  effects.update(s,[hit])
  const matrix=new Matrix4()
  sparks.getMatrixAt(0,matrix)
  const center=new Vector3().setFromMatrixPosition(matrix)
  expect(center.distanceTo(new Vector3(1.22,1.1,-50.37))).toBeLessThan(1e-5)
  expect(sparks.count).toBe((light?15:30)+(light?8:14))
  const power=controls.power.value
  expect(power).toBeGreaterThan(0)
  expect(lines.visible).toBe(true)
  const buffer=Array.from(sparks.instanceMatrix.array)
  effects.update(s,[hit])
  expect(controls.power.value).toBe(power)
  expect(Array.from(sparks.instanceMatrix.array)).toEqual(buffer)
  s.time+=.1
  effects.update(s,[])
  const full=controls.power.value
  expect(full).toBeGreaterThan(power)
  s.riders[0].boosting=false
  s.time+=.03
  effects.update(s,Array.from({length:20},(_,i)=>({...hit,step:11+i})))
  expect(controls.power.value).toBeLessThan(full)
  expect(lines.visible).toBe(true)
  expect(sparks.count).toBe(light?36:64)
  s.time+=1
  effects.update(s,[])
  expect(lines.visible).toBe(false)
  expect(sparks.count).toBe(0)
  const release=vi.fn()
  lines.geometry.addEventListener('dispose',release)
  effects.dispose()
  effects.dispose()
  expect(release).toHaveBeenCalledTimes(1)
  expect(scene.children).toHaveLength(0)
})

it('手机档提前使用远景，预备动作恢复完整骨架，临界处留有切换余量',()=>{
  const scene=new Scene(), s=poseSample(), actors=createActors(scene,straight,true)
  const other=s.riders[1]
  other.s=s.riders[0].s+13
  actors.update(s)
  const rival=scene.getObjectByName('车手-1')!
  const distant=rival.getObjectByName('远景')!
  expect(distant.visible).toBe(true)
  other.telegraph='left'
  actors.update(s)
  expect(distant.visible).toBe(false)
  expect(rival.getObjectByName('骑手')!.visible).toBe(true)
  other.telegraph=null
  other.s=s.riders[0].s+10.5
  actors.update(s)
  expect(distant.visible).toBe(false)
  other.s+=2
  actors.update(s)
  expect(distant.visible).toBe(true)
  actors.dispose()
})

it('对手擦碰产生的火星跟随主动方，超出近景范围后不绘制火星',()=>{
  const scene=new Scene(), s=poseSample(), effects=createEffects(scene,straight,true)
  const p=s.riders[0], r=s.riders[2]
  Object.assign(r,{s:p.s+3,d:2,h:.2,speed:35})
  const sparks=scene.getObjectByName('比赛轨迹') as InstancedMesh
  const event:RaceEvent={raceId:s.raceId,step:8,seq:0,type:'contact',source:r.id,target:p.id,at:.5}
  effects.update(s,[event],true)
  expect(sparks.count).toBeGreaterThan(0)
  const matrix=new Matrix4()
  sparks.getMatrixAt(0,matrix)
  expect(new Vector3().setFromMatrixPosition(matrix).distanceTo(new Vector3(2.38,.42,-r.s))).toBeLessThan(1e-5)
  s.time+=1
  r.s+=70
  effects.update(s,[{...event,step:9}],true)
  expect(sparks.count).toBe(0)
  effects.dispose()
})
