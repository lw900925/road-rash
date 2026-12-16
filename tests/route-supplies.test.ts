import { expect, it } from 'vitest'
import { Mesh, Scene } from 'three'
import { configFor, initialRace, rider } from '../src/config/race'
import { applyContact, createSupplies, resolveActions } from '../src/core/actions'
import { sprintDistance } from '../src/core/modes/race'
import type { Course, Difficulty, Emit, RaceEvent, Road, RoadSample } from '../src/core/types'
import { createRepairMarkers } from '../src/render/actors/repair'
import { straight } from './fixtures/race'

const stops=[{id:40000,s:7340,d:3},{id:40001,s:14660,d:-3}]
const route:Road={...straight,track:'neon',course:'long',length:22000,firstBendEnd:710,repairs:stops,
  sample:s=>({...straight.sample(s),surface:'wet',grip:.78,sight:225})}

function race(road=route, rivals=0, difficulty:Difficulty='standard'){
  const config=configFor(4219,difficulty,true,{track:'neon',course:road.course!,bike:'flame'})
  const state=initialRace(1,{...config,rivals})
  state.phase='racing'
  const events:RaceEvent[]=[]
  const emit:Emit=(type,source,data)=>events.push({type,source,at:0,step:state.step,raceId:1,seq:events.length,...data})
  const collect=createSupplies(road)
  function cross(s:number){
    const bikes=[...state.riders,...state.police]
    const before=bikes.map(r=>({...r}))
    for(const r of bikes)r.s=s
    state.step++
    return {before,tasks:collect(state,before,emit)}
  }
  return {state,p:state.riders[0],events,emit,cross}
}

function observe(road:Road,difficulty:Difficulty){
  const {p,state,cross}=race(road,0,difficulty)
  p.speed=50
  const bottles=new Map<number,number>(), gear=new Set<number>()
  for(let s=0;s<road.length;s+=5){
    cross(s)
    for(const drop of state.nitroSupplies)bottles.set(drop.id,drop.s)
    for(const item of state.supplies)gear.add(item.s)
  }
  return {fuel:[...bottles.values()],equipment:[...gear],repairs:state.repairs}
}

it.each([
  ['express',4000,'casual',6],['express',4000,'standard',5],['quick',8000,'challenge',9],
  ['long',22000,'standard',28],['long',22000,'challenge',25],['long',22000,'casual',33]
] as const)('湿路 %s %i 米 %s 按里程分组，末组靠近冲刺起点', (course:Course,length,difficulty,count)=>{
  const {fuel,equipment,repairs}=observe({...route,course,length},difficulty)
  expect(fuel).toHaveLength(count)
  expect(fuel[0]).toBe(450)
  expect(fuel.at(-1)).toBe(length-sprintDistance(length))
  expect(equipment[0]).toBe(850)
  expect(equipment.at(-1)).toBeGreaterThan(length-800)
  expect(repairs).toHaveLength(course==='long'?2:0)
  for(const stop of repairs)expect([...fuel,...equipment].every(s=>s<stop.s-135||s>stop.s+65)).toBe(true)
})

it.each<Partial<RoadSample>>([
  {surface:'ice'}, {surface:'gravel'}, {safe:false}, {pressure:0}, {landing:true},
  {sight:95}, {grip:.53}, {curvature:.004}, {width:9}
])('危险路段 %o 同时避开装备和闪电瓶',change=>{
  const road:Road={...route,sample:s=>s>=400&&s<=980 ? {...route.sample(s),...change} : route.sample(s)}
  const {fuel,equipment}=observe(road,'standard')
  expect(fuel[0]).toBeGreaterThan(1080)
  expect(equipment[0]).toBeGreaterThan(1080)
})

it('同一维修点逐步补回扳手，每车每处仅一次，满耐久不溢出，警摩不参与',()=>{
  const {state,p,events,cross}=race(route,2)
  const officer={...rider(state.riders.length),s:7339.75,d:3,durability:10,duty:'pursuit' as const}
  state.police.push(officer)
  state.heat=88
  for(const r of state.riders)Object.assign(r,{d:3,s:7339.75,durability:[37,90,100][r.id],stamina:45,item:'chain',uses:3})
  for(let lap=0;lap<4;lap++){
    const {tasks}=cross(7340.75)
    for(const task of tasks){task.run();task.run()}
    expect(events).toHaveLength(Math.min(3,lap+1))
    for(const r of state.riders)r.s=7339.75
  }
  expect(events).toMatchObject([25,10,0].map((value,source)=>({type:'repairPickup',source,value,at:.25,target:40000})))
  expect(state.riders.map(r=>r.durability)).toEqual([62,100,100])
  expect(p).toMatchObject({stamina:45,nitro:50,item:'chain',uses:3})
  expect(state.heat).toBe(88)
  expect(officer.durability).toBe(10)
  Object.assign(p,{s:14659.5,d:-3})
  for(const task of cross(14660.5).tasks)task.run()
  expect(p.durability).toBe(87)
  expect(state.repairs.map(stop=>stop.claimed)).toEqual([[0,1,2],[0]])
  const gap=race()
  gap.cross(1)
  expect(gap.state.repairs.map(stop=>stop.claimed)).toEqual([[],[]])
  expect(stops[0]).not.toHaveProperty('claimed')
})

it('同一步并排抢扳手只奖先到者，下一步后车可立即拾取，落选者站在标线上不会补领',()=>{
  const {state,p,events,emit}=race(route,2)
  const collect=createSupplies(route)
  const [_,lead,last]=state.riders
  for(const r of state.riders)Object.assign(r,{d:3,durability:35,s:7339})
  lead.s=7339.75
  function pass(positions:number[]){
    const before=state.riders.map(r=>({...r}))
    for(const r of state.riders)r.s=positions[r.id]
    state.step++
    resolveActions(state,before,route,emit,collect(state,before,emit))
  }
  pass([7340,7340.75,7339.5])
  expect([p.durability,lead.durability,last.durability]).toEqual([35,60,35])
  pass([7340.3,7341.5,7340.5])
  expect(events.map(e=>[e.step,e.source,e.value])).toEqual([[1,1,25],[2,2,25]])
  expect(state.repairs[0].claimed).toEqual([1,2])
  Object.assign(p,{s:14659.75,d:-3})
  pass([14660.5,14661,14660])
  expect(p.durability).toBe(60)
})

it('维修仅看驶过标记时的横向位置和接地状态，不自动修复路中、腾空或失去控制的机车',()=>{
  for(const [d,h,protection,gain] of [[4.6,0,0,25],[5,0,0,0],[3,.1,0,0],[3,0,1,0]]){
    const {state,p,cross,emit}=race()
    Object.assign(p,{s:7339.5,d:3,durability:10,protection})
    const before=state.riders.map(r=>({...r}))
    Object.assign(p,{d,h,s:7340.5})
    for(const task of createSupplies(route)(state,before,emit))task.run()
    expect(p.durability).toBe(10+gain)
    Object.assign(p,{s:14659.5,d:0,h:0,protection:0})
    for(const task of cross(14660.5).tasks)task.run()
    expect(p.durability).toBe(10+gain)
  }
})

it('接触与维修同刻先判损坏，只有更早实际通过标记的车手可以保住耐久',()=>{
  for(const at of [.49,.5,.51]){
    const {state,p,events,cross,emit}=race()
    Object.assign(p,{s:7339.5,d:3,durability:25})
    const {before,tasks}=cross(7340.5)
    tasks.push({at,priority:10,run:()=>applyContact(state,{
      a:0,b:1000,type:'traffic',normalSpeed:30,relativeSpeed:40,at,side:'left'
    },route,emit,before[0].s)})
    resolveActions(state,before,route,emit,tasks)
    expect(p.durability).toBe(at>.5?25:0)
    expect(state.result?.reason).toBe(at>.5?undefined:'broken')
    expect(events.some(e=>e.type==='repairPickup')).toBe(at>.5)
  }
})

it('维修扳手和侧线对齐，预告牌距标记 120 米，跨局重新显示且重复销毁只释放一次',()=>{
  const scene=new Scene(), markers=createRepairMarkers(scene,route)
  const {state,p,cross}=race()
  cross(7300)
  markers.update(state)
  const stop=scene.getObjectByName('维修站 40000')!
  const sign=stop.getObjectByName('维修预告牌')!, icon=stop.getObjectByName('维修扳手') as Mesh
  const paint=stop.getObjectByName('维修侧线') as Mesh
  expect(stop.visible).toBe(true)
  expect(icon.position.x).toBe(3)
  expect(icon.position.z).toBe(-7340)
  expect(sign.position.z-icon.position.z).toBe(120)
  expect(sign.position.x).toBeGreaterThan(7)
  paint.geometry.computeBoundingBox()
  expect(paint.geometry.boundingBox!.min.x).toBeLessThan(2.1)
  expect(paint.geometry.boundingBox!.max.x).toBeGreaterThan(3.9)
  state.repairs[0].claimed.push(1)
  markers.update(state)
  expect(icon.visible).toBe(true)
  state.repairs[0].claimed.push(0)
  markers.update(state)
  expect(icon.visible).toBe(false)
  p.s=7600
  markers.update(state)
  expect(stop.visible).toBe(false)
  const fresh=race()
  fresh.cross(7300)
  markers.update(fresh.state)
  expect(icon.visible).toBe(true)
  let releases=0
  icon.geometry.addEventListener('dispose',()=>releases++)
  markers.dispose()
  markers.dispose()
  expect(scene.children).toHaveLength(0)
  expect(releases).toBe(1)
})
