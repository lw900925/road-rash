import { expect, it } from 'vitest'
import { type Mesh, Scene } from 'three'
import { endlessConfig, initialRace } from '../src/config/race'
import { resolveActions } from '../src/core/actions'
import { createSupplies, syncRepairs } from '../src/core/actions/supplies'
import type { Difficulty, Emit, RaceEvent, Road } from '../src/core/types'
import { createRepairMarkers } from '../src/render/actors/repair'
import { straight } from './fixtures/race'

function run(difficulty:Difficulty='standard',rivals=0){
  const state=initialRace(7,{...endlessConfig(4219,difficulty),rivals})
  const p=state.riders[0], events:RaceEvent[]=[]
  state.phase='racing'
  p.speed=45
  const road:Road={...straight,endless:true,length:Infinity}
  const supplies=createSupplies(road)
  const emit:Emit=(type,source,data)=>events.push({type,source,at:0,step:state.step,raceId:7,seq:events.length,...data})
  function advance(meters:number){
    // 每步重建坐标对象，检验领取记录依靠稳定编号而非对象引用。
    const n=Math.max(1,Math.ceil((meters-650)/8000))
    road.repairs=n*8000<=meters+2100 ? [{id:40000+n,s:n*8000,d:n%2?3:-3}] : []
    syncRepairs(state,road)
  }
  function move(...positions:number[]){
    advance(p.s)
    const before=state.riders.map(r=>({...r}))
    positions.forEach((m,i)=>state.riders[i].s=m)
    state.step++
    resolveActions(state,before,road,emit,supplies(state,before,emit))
  }
  return {p,road,state,events,move,advance}
}

it.each([['casual',12],['standard',10],['challenge',9]] as const)(
  '无尽 %s 每 8 公里约 %i 组闪电瓶，96 公里后仍在补给并回收滞留对象',(difficulty,perEight)=>{
    const {p,state,move}=run(difficulty,2)
    const fuel=new Map<number,number>(),gear=new Map<number,number>()
    let peak=0, unsafe=false
    for(let m=0;m<=96_000;m+=5){
      // 一辆始终停在起点，一辆已离开前方活动区，都不应影响玩家附近的补给。
      move(m,0,m+5000)
      peak=Math.max(peak,state.supplies.length+state.nitroSupplies.length)
      for(const items of [state.supplies,state.nitroSupplies]){
        const seen=items===state.supplies?gear:fuel
        for(const {id,s} of items){
          const gap=s-Math.round(s/8000)*8000
          if(!Number.isFinite(s)||s<m-650||s>m+600||(gap>=-135&&gap<=65))unsafe=true
          if(seen.has(id)&&seen.get(id)!==s)unsafe=true
          seen.set(id,s)
        }
      }
      for(const bottle of state.nitroSupplies){
        if(state.supplies.some(item=>Math.abs(item.s-bottle.s)<65))unsafe=true
      }
    }
    expect(unsafe).toBe(false)
    expect(peak).toBeLessThanOrEqual(25)
    expect([...fuel.values()][0]).toBe(450)
    expect(Math.abs([...fuel.values()].filter(s=>s<=p.s).length-perEight*12)).toBeLessThanOrEqual(1)
    expect([...fuel.values()].at(-1)).toBeGreaterThan(95_000)
    expect([...gear.values()].at(-1)).toBeGreaterThan(95_000)
    expect(new Set([...fuel.keys(),...gear.keys()]).size).toBe(fuel.size+gear.size)
  })

it('长时间停车不继续投放，极远里程不会排队补发已错过的闪电瓶',()=>{
  const {state,p,move}=run('standard',1)
  p.s=80_000_000
  for(let i=0;i<30;i++)move(p.s,p.s+840)
  const waiting=structuredClone([state.supplies,state.nitroSupplies])
  for(let i=0;i<1800;i++)move(p.s,p.s+3000+i)
  expect([state.supplies,state.nitroSupplies]).toEqual(waiting)
  for(let i=0;i<350;i++)move(p.s+5,p.s+5000)
  expect(state.nitroSupplies.length).toBeGreaterThan(0)
  expect(state.nitroSupplies.every(b=>b.s>80_000_000 && Number.isFinite(b.s))).toBe(true)
  expect(state.supplies.every(item=>item.s>80_000_000 && Number.isFinite(item.s))).toBe(true)
})

it('同一扳手按通过先后争抢，下一步补回，窗口更新不重复领，新一处仍需主动拾取',()=>{
  const {state,p,move,events,road,advance}=run('standard',1)
  const rival=state.riders[1]
  Object.assign(p,{s:7999,d:3,durability:42,item:'chain',uses:4})
  Object.assign(rival,{s:7999.8,d:3,durability:92})
  move(8000,8000.8)
  expect([p.durability,rival.durability]).toEqual([42,100])
  expect(state.repairs[0].claimed).toEqual([1])
  p.s=7999.8
  move(8000.5,8001.5)
  expect(state.repairs[0].claimed).toEqual([1,0])
  expect(p).toMatchObject({durability:67,item:'chain',uses:4})
  p.s=7999.8
  move(8000.4)
  expect(p.durability).toBe(67)
  expect(road.repairs![0]).not.toHaveProperty('claimed')
  advance(8700)
  expect(state.repairs).toHaveLength(0)
  p.s=15999.8
  move(16000.4)
  expect(state.repairs[0].claimed).toEqual([])
  expect(p.durability).toBe(67)
  p.s=23999.8
  move(24000.4)
  expect(p.durability).toBe(92)
  expect(events.filter(e=>e.type==='repairPickup').map(e=>[e.target,e.source,e.value]))
    .toEqual([[40001,1,8],[40001,0,25],[40003,0,25]])
})

it('无尽维修站靠近才创建，越过后释放指引，远距离地面箭头保持局部精度',()=>{
  const {state,p,advance,road}=run()
  const scene=new Scene(), markers=createRepairMarkers(scene,road)
  function show(meters:number){
    p.s=meters
    advance(meters)
    markers.update(state)
  }
  let released=0, badges=0
  for(const meters of [8000,16_000,80_000_000]){
    show(meters-600)
    expect(scene.getObjectByName('维修侧线')).toBeUndefined()
    show(meters-400)
    const paint=scene.getObjectByName('维修侧线') as Mesh
    const icon=scene.getObjectByName('维修扳手') as Mesh
    const sign=scene.getObjectByName('维修预告牌') as Mesh
    expect(icon.position.x).toBe(state.repairs[0].d)
    expect(sign.position.z-icon.position.z).toBe(120)
    expect(paint.position.z).toBe(-meters)
    paint.geometry.computeBoundingBox()
    expect(paint.geometry.boundingBox!.max.z).toBe(22)
    expect(paint.geometry.boundingBox!.min.z).toBe(-4)
    for(const node of [paint,sign])node.geometry.addEventListener('dispose',()=>released++)
    if(meters===8000)icon.geometry.addEventListener('dispose',()=>badges++)
    state.repairs[0].claimed.push(0)
    show(meters)
    expect(icon.visible).toBe(false)
    show(meters+30)
    expect(scene.getObjectByName('维修扳手')).toBeUndefined()
  }
  expect(released).toBe(6)
  expect(badges).toBe(0)
  markers.dispose()
  markers.dispose()
  expect(scene.children).toHaveLength(0)
  expect(badges).toBe(1)
})
