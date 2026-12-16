import { Color, InstancedMesh, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, Vector3 } from 'three'
import { expect, it, vi } from 'vitest'
import { rider } from '../src/config/race'
import type { RaceEvent } from '../src/core/types'
import { createActors } from '../src/render/actors'
import { createCameraRig } from '../src/render/camera'
import { createEffects } from '../src/render/effects'
import { poseSample, straight } from './fixtures/race'

it('两条氮气路线共用一组领取记录，其他车手拾取不改变玩家视图，跨局复用并释放',()=>{
  const scene=new Scene(), s=poseSample(), actors=createActors(scene,straight,true)
  s.nitroSupplies=[
    {id:30000,s:75,d:-2.5,claimed:[1]},
    {id:30000,s:75,d:2.5,claimed:[1]},
    {id:30001,s:750,d:0,claimed:[]}
  ]
  const source=structuredClone(s)
  const bottles=()=>scene.getObjectsByProperty('name','闪电氮气瓶') as Mesh[]
  actors.update(s)
  expect(s).toEqual(source)
  const [left,right]=bottles()
  expect(bottles()).toHaveLength(2)
  expect(left.geometry).toBe(right.geometry)
  expect(left.getWorldPosition(new Vector3()).x).toBe(-2.5)
  expect(right.getWorldPosition(new Vector3()).x).toBe(2.5)
  const light=left.getObjectByName('氮气光晕') as Mesh
  const material=light.material as MeshBasicMaterial
  expect(material.depthWrite).toBe(false)
  const opacity=material.opacity
  actors.update(s)
  expect(material.opacity).toBe(opacity)
  s.time+=.15
  actors.update(s)
  expect(material.opacity).not.toBe(opacity)
  const released=vi.fn()
  for(const resource of [left.geometry,left.material as MeshBasicMaterial,light.geometry,material,material.map!]){
    resource.addEventListener('dispose',released)
  }
  s.nitroSupplies[1].claimed.push(0)
  actors.update(s)
  expect(bottles()).toHaveLength(0)
  s.riders[0].s=540
  actors.update(s)
  expect(bottles()).toHaveLength(1)
  expect(bottles()[0]).toBe(left)
  expect(left.getWorldPosition(new Vector3()).toArray()[2]).toBe(-750)
  source.raceId++
  actors.update(source)
  expect(bottles()).toHaveLength(2)
  expect(bottles()[1]).toBe(right)
  expect(released).not.toHaveBeenCalled()
  actors.dispose();actors.dispose()
  expect(scene.children).toHaveLength(0)
  expect(released).toHaveBeenCalledTimes(5)
})

for(const light of [false,true])it((light?'触屏':'电脑')+'仅玩家拾取出现青绿光点，连击加强但三连后不再放大',()=>{
  const scene=new Scene(), s=poseSample(), fx=createEffects(scene,straight,light)
  const sparks=scene.getObjectByName('比赛轨迹') as InstancedMesh
  const pickup:RaceEvent={type:'nitroPickup',raceId:1,step:1,seq:0,source:2,target:30000,at:1,value:40}
  fx.update(s,[pickup])
  expect(sparks.count).toBe(0)
  const event={...pickup,source:0,step:2}
  fx.update(s,[event])
  const count=sparks.count, tint=new Color()
  expect(count).toBeGreaterThan(0)
  sparks.getColorAt(1,tint)
  expect(tint.g).toBeGreaterThan(tint.r)
  expect(scene.getObjectByName('氮气边缘速度线')!.visible).toBe(false)
  fx.update(s,[event])
  expect(sparks.count).toBe(count)
  const counts:number[]=[]
  for(const combo of [1,2,3,6]){
    s.time+=.5
    fx.update(s,[{...event,type:'hit',step:combo+10,point:{s:50,d:1,h:.85},target:2,combo}])
    counts.push(sparks.count)
  }
  expect(counts[0]).toBeLessThan(counts[1])
  expect(counts[1]).toBeLessThan(counts[2])
  expect(counts[2]).toBe(counts[3])
  s.raceId++
  fx.update(s,[])
  expect(sparks.count).toBe(0)
  fx.dispose()
})

it('两名对手同时挑衅时各自抬手，镜头优先保持跟速对象和玩家入画',()=>{
  const scene=new Scene(), s=poseSample(), actors=createActors(scene,straight)
  const camera=new PerspectiveCamera(58,844/390)
  const rig=createCameraRig(camera,straight)
  s.riders.length=2
  s.police=[{...rider(100),duty:'pursuit',s:50,d:1.7,item:'baton',uses:5}]
  const officer=s.police[0], rival=s.riders[1]
  const wrist=(id:number,name:string)=>scene.getObjectByName('车手-'+id)!.getObjectByName(name)!.position.y
  actors.update(s)
  const a=wrist(rival.id,'右手'), b=wrist(officer.id,'左手')
  rival.telegraph='right'
  rival.attackTarget=0
  officer.telegraph='left'
  officer.attackTarget=0
  actors.update(s)
  expect(wrist(rival.id,'右手')-a).toBeGreaterThan(.15)
  expect(wrist(officer.id,'左手')-b).toBeGreaterThan(.15)
  expect(scene.getObjectByName('随身-baton')?.visible).toBe(true)
  for(const target of [officer,rival]){
    s.duel.target=target.id
    s.raceId++
    rig.update(s,1/60)
    camera.updateMatrixWorld()
    expect(Math.sign(camera.position.x)).toBe(Math.sign(target.d))
    for(const r of [s.riders[0],rival,officer]){
      const v=new Vector3(r.d,1,-r.s).project(camera)
      expect(Math.max(Math.abs(v.x),Math.abs(v.y),Math.abs(v.z))).toBeLessThan(1)
    }
  }
  rig.dispose()
  actors.dispose()
})
