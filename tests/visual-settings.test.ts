import { InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshPhongMaterial, PerspectiveCamera, Scene, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { rider } from '../src/config/race'
import type { RaceEvent } from '../src/core/types'
import { defaults } from '../src/platform/profile'
import { createActors } from '../src/render/actors'
import { createCameraRig } from '../src/render/camera'
import { createEffects } from '../src/render/effects'
import { poseSample, straight } from './fixtures/race'

const hit:RaceEvent={raceId:1,step:7,seq:0,at:.5,source:0,target:1,type:'hit',point:{s:50.37,d:1,h:1.2}}

it('关闭动态视野保持画角，摔车只在前 240 毫秒震屏，暂停重绘没有漂移',()=>{
  const s=poseSample(), player=s.riders[0]
  const camera=new PerspectiveCamera(58,16/9)
  const rig=createCameraRig(camera,straight)
  const fixed={dynamicFov:false,shake:true}
  player.boosting=true
  rig.update(s,1/60,defaults)
  expect(camera.fov).toBeGreaterThan(60)
  rig.update(s,0,fixed)
  expect(camera.fov).toBe(58)
  player.boosting=false
  player.speed=0
  const pose={s:50,d:0,h:0,speed:0,yaw:0}
  player.recovery={phase:'roll',elapsed:.04,duration:.7,start:pose,bike:pose,person:pose}
  const source=structuredClone(s)
  rig.update(s,1/60,fixed)
  const shaken=camera.quaternion.clone()
  rig.update(s,0,fixed)
  expect(camera.quaternion.angleTo(shaken)).toBeLessThan(1e-6)
  rig.update(s,0,{...fixed,shake:false})
  const steady=camera.quaternion.clone()
  expect(steady.angleTo(shaken)).toBeGreaterThan(.001)
  expect(camera.fov).toBe(58)
  expect(s).toEqual(source)
  player.recovery.elapsed=.24
  rig.update(s,0,fixed)
  expect(camera.quaternion.angleTo(steady)).toBeLessThan(1e-6)
  rig.dispose()
})

it('低闪烁保持警灯、保护色和补给亮度稳定，切换画质复用同一位车手的近景骨架',()=>{
  const scene=new Scene(), s=poseSample(), crew=createActors(scene,straight)
  s.police=[{...rider(100),duty:'pursuit',s:53,d:1.5}]
  s.riders[0].protection=2
  s.riders[1].s+=13
  s.nitroSupplies=[{id:30000,s:88,d:0,claimed:[]}]
  crew.update(s,[],true)
  const patrol=scene.getObjectByName('红灯') as Mesh
  const paint=scene.getObjectByName('骑行服') as Mesh
  const halo=scene.getObjectByName('氮气光晕') as Mesh
  const rival=scene.getObjectByName('车手-1')!
  const body=rival.getObjectByName('躯干')!
  const brightness=()=>[(patrol.material as MeshBasicMaterial).color.r,
    (paint.material as MeshPhongMaterial).emissive.g,(halo.material as MeshBasicMaterial).opacity]
  const stable=brightness()
  expect(stable.every(v=>v>0)).toBe(true)
  s.time+=.1
  s.riders[0].protection-=.1
  crew.setLight(true)
  crew.update(s,[],true)
  expect(brightness()).toEqual(stable)
  expect(rival.getObjectByName('远景')?.visible).toBe(true)
  crew.setLight(false)
  crew.update(s,[],false)
  expect(rival.getObjectByName('远景')?.visible).toBe(false)
  expect(rival.getObjectByName('躯干')).toBe(body)
  expect(brightness().every((v,i)=>v!==stable[i])).toBe(true)
  crew.dispose()
  expect(scene.children).toHaveLength(0)
})

it('低闪烁保留少量命中提示，切档不会重放事件，氮气加速的边缘光线可关闭',()=>{
  const s=poseSample(), scene=new Scene(), fx=createEffects(scene,straight)
  const sparks=scene.getObjectByName('比赛轨迹') as InstancedMesh
  const lines=scene.getObjectByName('氮气边缘速度线') as Mesh
  fx.update(s,[hit],true)
  expect(sparks.count).toBeGreaterThan(0)
  expect(sparks.count).toBeLessThan(10)
  const count=sparks.count
  expect((sparks.material as MeshBasicMaterial).opacity).toBeLessThan(.5)
  const full=lines.geometry.drawRange.count
  fx.setLight(true)
  fx.update(s,[hit],true)
  expect(sparks.count).toBe(count)
  expect(lines.geometry.drawRange.count).toBe(full/2)
  s.time+=.1
  s.riders[0].boosting=true
  fx.update(s,[],true)
  expect(lines.visible).toBe(false)
  fx.setLight(false)
  fx.update(s,[],false)
  expect(lines.visible).toBe(true)
  expect(lines.geometry.drawRange.count).toBe(full)
  fx.dispose()
  expect(scene.children).toHaveLength(0)
})

it('无尽模式远离起点时，命中火花仍精确落在车旁',()=>{
  const s=poseSample(), scene=new Scene(), fx=createEffects(scene,{...straight,endless:true,length:Infinity})
  s.riders[0].s=1_000_000
  const point={s:s.riders[0].s+.37,d:.75,h:1.2}
  fx.update(s,[{...hit,point}])
  const trails=scene.getObjectByName('比赛轨迹') as InstancedMesh
  const matrix=new Matrix4()
  trails.getMatrixAt(0,matrix)
  const impact=new Vector3().setFromMatrixPosition(matrix).add(trails.position)
  expect(impact.distanceTo(new Vector3(point.d,point.h,-point.s))).toBeLessThan(.00001)
  fx.dispose()
})
