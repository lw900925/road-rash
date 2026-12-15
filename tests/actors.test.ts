import { Mesh, Scene, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { BIKE } from '../src/config/race'
import { createActors } from '../src/render/actors'
import { footpeg, grip, saddle } from '../src/render/actors/bike'
import { poseSample, straight } from './fixtures/race'

function fixture(){
  const scene=new Scene(), state=poseSample(), actors=createActors(scene,straight)
  const player=state.riders[0]
  Object.assign(player,{s:0,lean:0,h:0,speed:0})
  actors.update(state)
  const find=(name:string)=>scene.getObjectByName('车手-0')!.getObjectByName(name)!
  const world=(name:string)=>find(name).getWorldPosition(new Vector3())
  return {scene,state,actors,player,find,world}
}

it('轴距、轮胎接地、压弯时握把与脚踏使用统一基准',()=>{
  const {actors,state,player,find,world}=fixture()
  expect(world('前轮').distanceTo(world('后轮'))).toBeCloseTo(BIKE.wheelbase)
  expect(world('前轮').y).toBeCloseTo(BIKE.radius)
  expect(world('躯干').y-saddle[1]).toBeCloseTo(.095)
  Object.assign(player,{steer:-.73,lean:-.46,wheelDistance:9.12,h:.32,yaw:.105})
  actors.update(state)
  for(const s of [-1,1]){
    const side=s<0?'左':'右'
    const handle=find('转向架').localToWorld(new Vector3(...grip(s)))
    const boot=find('压弯').localToWorld(new Vector3(...footpeg(s)).add(new Vector3(0,.089,.047)))
    expect(world(side+'手').distanceTo(handle)).toBeLessThan(1e-6)
    expect(world(side+'脚').distanceTo(boot)).toBeLessThan(1e-6)
  }
  expect(find('后轮').rotation.x).toBeCloseTo(-9.12/BIKE.radius)
  actors.dispose()
})

it('方向与动作阶段驱动左右手脚，收回后回到同一位置，画面不修改输入',()=>{
  const {actors,state,player,world}=fixture()
  for(const side of ['left','right'] as const)for(const kind of ['short','long'] as const){
    const sign=side==='left'?-1:1
    const end=(sign===-1?'左':'右')+(kind==='short'?'手':'脚')
    const start=world(end)
    player.action={id:1,side,kind,phase:'active',elapsed:.11,duration:.26,hit:false}
    const source=structuredClone(state)
    actors.update(state)
    expect(world(end).x*sign).toBeGreaterThan(.76)
    expect(state).toEqual(source)
    player.action=null
    actors.update(state)
    expect(world(end).distanceTo(start)).toBeLessThan(1e-6)
  }
  actors.dispose()
})

it('事故分离、脚步与路程一致，重新上车时人车对齐',()=>{
  const {actors,state,player,world,find}=fixture()
  const start={s:0,d:0,yaw:0,h:0,speed:0}
  player.recovery={start,phase:'run',elapsed:.4,duration:1,person:{...start,s:1.31},bike:{...start,s:8}}
  actors.update(state)
  expect(world('机车').z).toBeCloseTo(-8)
  const planted=world('右脚').z
  player.recovery.person.s+=.11
  actors.update(state)
  expect(world('右脚').z).toBeCloseTo(planted)
  Object.assign(player.recovery,{phase:'mount',elapsed:1})
  actors.update(state)
  expect(world('骑手').distanceTo(world('机车'))).toBeLessThan(1e-6)
  expect(find('压弯').rotation.z).toBeCloseTo(0)
  actors.dispose()
})

it('对手远景、车流回收和重复销毁不残留网格',()=>{
  const {actors,state,scene}=fixture()
  state.riders[1].s=57
  state.traffic=[{id:50,kind:'pickup',color:0x245591,s:10,d:.1,yaw:0,h:0,speed:-2,width:1.8,height:1.7,length:4.6}]
  actors.update(state)
  expect(scene.getObjectByName('车手-1')!.getObjectByName('远景')!.visible).toBe(true)
  const body=scene.getObjectByName('社会车-50')!.getObjectByName('车身') as Mesh
  let released=0
  body.geometry.addEventListener('dispose',()=>released++)
  state.traffic=[]
  actors.update(state)
  expect(scene.getObjectByName('社会车-50')).toBeUndefined()
  actors.dispose();actors.dispose();actors.update(state)
  expect(released).toBe(1)
  expect(scene.children).toHaveLength(0)
})
