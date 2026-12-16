import { Mesh, Scene, Vector3 } from 'three'
import { expect, it, vi } from 'vitest'
import { bikes } from '../src/config/catalog'
import { configFor, initialRace } from '../src/config/race'
import { createActors } from '../src/render/actors'
import { mounts } from '../src/render/actors/bike-fit'
import { poseSample, straight } from './fixtures/race'

const models=Object.values(bikes)

// 从实际胎面顶点取最低点，避免仅检查坐标轴而漏掉轮胎尺寸错误。
function bottomY(wheel:Mesh){
  wheel.updateWorldMatrix(true,false)
  const attr=wheel.geometry.getAttribute('position'), v=new Vector3()
  let y=Infinity
  for(let i=0;i<attr.count;i++)y=Math.min(y,v.fromBufferAttribute(attr,i).applyMatrix4(wheel.matrixWorld).y)
  return y
}

// 比对几何包围盒，不依赖涂装颜色或三角形数量。
function dimensions(mesh:Mesh) {
  mesh.geometry.computeBoundingBox()
  return mesh.geometry.boundingBox!.getSize(new Vector3()).toArray().map(x=>x.toFixed(3)).join(',')
}

it.each(models)('$name 的两轮接地、转向压弯、左右动作和重新上车按自身尺寸对齐',({id,wheelbase,radius})=>{
  const scene=new Scene(), actors=createActors(scene,straight), a=mounts[id]
  const config=configFor(42,'standard',true,{track:'sunset',course:'quick',bike:id})
  const state=initialRace(1,{...config,rivals:0}), p=state.riders[0]
  state.phase='racing'
  Object.assign(p,{s:0,d:0,speed:0})
  const get=(name:string)=>scene.getObjectByName('车手-0')!.getObjectByName(name)!
  const world=(name:string)=>get(name).getWorldPosition(new Vector3())
  function aligned(){
    for(const s of [-1,1]){
      const label=s<0?'左':'右'
      const grip=get('转向架').localToWorld(new Vector3(...a.grip(s)))
      const boot=get('压弯').localToWorld(new Vector3(...a.footpeg(s)).add(new Vector3(0,.089,.047)))
      expect(world(label+'手').distanceTo(grip)).toBeLessThan(1e-6)
      expect(world(label+'脚').distanceTo(boot)).toBeLessThan(1e-6)
    }
  }
  actors.update(state)
  expect(world('前轮').distanceTo(world('后轮'))).toBeCloseTo(wheelbase,5)
  expect(world('躯干').y-a.saddle[1]).toBeCloseTo(.095)
  expect(get('躯干').rotation.x).toBeCloseTo(-a.bend)
  for(const name of ['前轮','后轮']){
    expect(world(name).y).toBeCloseTo(radius,5)
    expect(Math.abs(bottomY(get(name) as Mesh))).toBeLessThan(.003)
  }
  for(const side of ['left','right'] as const)for(const kind of ['short','long'] as const){
    const sign=side==='left'?-1:1, end=(sign===-1?'左':'右')+(kind==='short'?'手':'脚')
    p.action={id:1,side,kind,phase:'active',elapsed:.11,duration:.26,hit:false}
    actors.update(state)
    expect(world(end).x*sign).toBeGreaterThan(.75)
    p.action=null
    actors.update(state)
    aligned()
  }
  for(const lean of [-.72,-.34,.48,.69]){
    Object.assign(p,{lean,steer:lean*1.25,wheelDistance:12.78})
    actors.update(state)
    for(const name of ['前轮','后轮'])expect(Math.abs(bottomY(get(name) as Mesh))).toBeLessThan(.004)
  }
  Object.assign(p,{lean:.45,steer:-.65,h:.42,wheelDistance:7.3,yaw:.12})
  const source=structuredClone(state)
  actors.update(state)
  aligned()
  expect(state).toEqual(source)
  for(const name of ['前轮','后轮'])expect(get(name).rotation.x).toBeCloseTo(-7.3/radius)
  const start={s:0,d:0,yaw:0,h:0,speed:0}
  Object.assign(p,start,{lean:0,steer:0})
  p.recovery={start,phase:'mount',elapsed:1,duration:1,person:{...start,s:6},bike:{...start,s:8}}
  actors.update(state)
  expect(world('骑手').distanceTo(world('机车'))).toBeLessThan(1e-6)
  aligned()
  actors.dispose()
})

it('同一编号、同一涂装的对手换车时更换远近景轮廓，并且只回收一次旧资源',()=>{
  const state=poseSample(), scene=new Scene(), actors=createActors(scene,straight)
  const rival=state.riders[1]
  const silhouettes=new Set<string>(), frames=new Set<string>()
  const releases:ReturnType<typeof vi.fn>[]=[]
  for(const {id,wheelbase} of models){
    rival.bike=id
    rival.s=state.riders[0].s+70
    actors.update(state)
    for(const release of releases)expect(release).toHaveBeenCalledOnce()
    const parent=scene.getObjectByName('车手-1')!
    const find=(name:string)=>parent.getObjectByName(name) as Mesh
    const far=find('远景')
    expect(far.visible).toBe(true)
    expect(find('车架')).toBeUndefined()
    silhouettes.add(dimensions(far))
    rival.s=state.riders[0].s+2
    actors.update(state)
    expect(far.visible).toBe(false)
    const pos=(name:string)=>find(name).getWorldPosition(new Vector3())
    expect(pos('前轮').distanceTo(pos('后轮'))).toBeCloseTo(wheelbase,5)
    frames.add(dimensions(find('车架')))
    const lamp=find('后灯').material
    for(const resource of [far.geometry,find('车架').geometry,find('前轮').geometry,
      find('左手').geometry,...(Array.isArray(lamp)?lamp:[lamp])]){
      const release=vi.fn()
      resource.addEventListener('dispose',release)
      releases.push(release)
    }
    rival.s+=70
    actors.update(state)
    expect(far.visible).toBe(true)
    expect(find('车架').parent!.visible).toBe(false)
  }
  expect(silhouettes.size).toBe(models.length)
  expect(frames.size).toBe(models.length)
  actors.dispose()
  actors.dispose()
  for(const release of releases)expect(release).toHaveBeenCalledOnce()
  expect(scene.children).toHaveLength(0)
})
