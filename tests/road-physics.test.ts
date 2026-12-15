import { expect, it } from 'vitest'
import { neutral, rider } from '../src/config/race'
import { createRoad } from '../src/core/road'
import { contacts, drive, steeringForCurve } from '../src/core/physics'
import type { RiderState, TrafficState } from '../src/core/types'
import { DT } from '../src/core/types'
import { straight } from './fixtures/race'

const road = createRoad()
function start(s=0, speed=45, d=0) {
  return Object.assign(rider(0), {s,speed,d})
}
function bike(fields:Partial<RiderState>) {
  return Object.assign(start(), fields)
}
const full = {...neutral(),throttle:1}
function trace(mode:'coast'|'turn'|'brake') {
  const p = start(300, 49)
  const track = []
  for (let frame=0; p.s<640 && frame<1000; frame++) {
    const brake = mode==='brake' && p.s < 340
    const bend = road.sample(p.s + p.speed*.125)
    const steer = mode==='coast' ? 0 : steeringForCurve(p.speed,bend.curvature)
    drive(p,{...full, steer, brake:brake ? 1 : 0},road)
    if (frame%30===0) track.push({s:p.s,d:p.d,speed:p.speed})
  }
  return track
}

it('相同初速入首弯，未转向逐渐外偏，转向及提前制动可通过',()=>{
  const coast=trace('coast'), turn=trace('turn'), brake=trace('brake')
  const offset=(track:typeof coast) => Math.max(...track.map(p=>Math.abs(p.d)))
  if (process.env.ROAD_TRACE) console.info('首弯轨迹（每半秒），不转向、转向、先制动', [coast,turn,brake].map(t=>
    t.map(p=>[p.s,p.d,p.speed].map(n=>Math.round(n*100)/100))))
  expect(coast.at(-1)!.d).toBeLessThan(-road.sample(500).width/4)
  expect(offset(turn)).toBeLessThan(1)
  expect(offset(brake)).toBeLessThan(1)
  expect(brake[2].speed).toBeLessThan(turn[2].speed-10)
})

it('油门、制动与氮气有确定优先级，刹停后不倒退，重启可起步',()=>{
  const p=start()
  for(let i=0;i<240;i++) drive(p,{...full,brake:1,nitro:true},straight)
  expect(p.speed).toBe(0)
  expect(p.nitro).toBe(50)
  expect(p.throttle).toBe(0)
  expect(p.boosting).toBe(false)
  drive(p,full,straight)
  expect(p.speed).toBeGreaterThan(0)
})

it('满槽四秒，耗尽后平缓回落。路肩增阻、转向平滑、护栏可脱离',()=>{
  const p = start(0,51), shoulder=start(0,51,6.5), center=start(0,51)
  p.nitro=100
  for(let i=0;i<240;i++) {
    drive(p,{...full,nitro:true},straight)
    drive(shoulder,full,straight)
    drive(center,full,straight)
  }
  expect(p.nitro).toBe(0)
  expect(p.boosting).toBe(false)
  expect(p.speed*3.6).toBeGreaterThan(220)
  expect(p.speed*3.6).toBeLessThanOrEqual(260)
  const peak=p.speed
  drive(p,{...full,nitro:true},straight)
  expect(p.boosting).toBe(false)
  expect(p.speed).toBeLessThan(peak)
  expect(shoulder.speed).toBeLessThan(center.speed-6)
  for(let i=0;i<120;i++)drive(shoulder,{...full,steer:1},straight)
  const edge=shoulder.d
  expect(edge).toBeCloseTo(6.62)
  for(let i=0;i<60;i++)drive(shoulder,{...full,steer:-1},straight)
  expect(shoulder.d).toBeLessThan(6)
  const tilt=shoulder.lean
  drive(shoulder,full,straight)
  expect(tilt).toBeLessThan(0)
  expect(shoulder.lean).toBeLessThan(0)
})

it('按曲率转向可驶完全程，坡顶有一次腾空并落回地面',()=>{
  const p=start(0,0)
  let jumps=0, landings=0, maxHeight=0, maxOffset=0, frames=0
  for(;p.s<road.length && frames<60*300;frames++){
    const from=p.h, lane=road.sample(p.s+p.speed*.13)
    const steer=steeringForCurve(p.speed,lane.curvature)-p.d*.24
    drive(p,{...full,steer},road)
    if(from===0 && p.h>0) jumps++
    if(from>0 && p.h===0) landings++
    maxHeight=Math.max(maxHeight,p.h)
    maxOffset=Math.max(maxOffset,Math.abs(p.d))
  }
  if (process.env.ROAD_TRACE) console.info('全程秒数、最高离地、最大偏移、起跳、落地',frames*DT,maxHeight,maxOffset,jumps,landings)
  expect(p.s).toBeGreaterThanOrEqual(8000)
  expect(maxHeight).toBeGreaterThan(.25)
  expect(maxOffset).toBeLessThan(2)
  expect(jumps).toBe(1)
  expect(landings).toBe(jumps)
  expect(p.h).toBe(0)
})

it('对向、交叉、擦边及高低错层通过以扫掠区间判断',()=>{
  const a=start(100,71), endA=start(101.2,71)
  const traffic:TrafficState={id:22,kind:'sedan',s:105,d:0,h:0,yaw:Math.PI,
    speed:-50,width:1.8,length:4,height:1.6,color:0}
  const oncoming=contacts([traffic,a],[endA,{...traffic,s:104.16}],straight)
  expect(oncoming).toHaveLength(1)
  expect(oncoming[0]).toMatchObject({a:0,b:22,type:'traffic'})
  expect(oncoming[0].at).toBeCloseTo((5-3.06)/2.04)
  expect(oncoming[0].relativeSpeed).toBeCloseTo(122.4)
  const b=bike({id:1,s:100,d:-2}), endB={...b,d:2,s:101.2}
  const crossed=contacts([a,b],[endA,endB],straight)
  expect(crossed).toHaveLength(1)
  expect(crossed[0].at).toBeCloseTo((2-.76)/4)
  expect(crossed[0].side).toBe('left')
  expect(contacts([a,{...b,h:3}],[endA,{...endB,h:3}],straight)).toEqual([])
  expect(contacts([a,{...b,d:.77}],[endA,{...endB,d:.77}],straight)).toEqual([])
  expect(contacts([a,b],[endA,{...endB,s:130}],straight)).toEqual([])
})

it('护栏、冲线以步内时刻排序，腾空过线有效，已完赛和分离车辆不冲线',()=>{
  const p = start(7999,70,6)
  const end={...p,s:8001,d:8}
  const events=contacts([p],[end],straight)
  expect(events.map(e=>e.type)).toEqual(['rail','finish'])
  expect(events[0].at).toBeCloseTo(.31)
  expect(events[1].at).toBeCloseTo(.5)
  expect(contacts([{...p,h:2}],[{...end,h:2}],straight).at(-1)?.type).toBe('finish')
  expect(contacts([{...p,finishTime:1}],[end],straight)).toEqual([])
  const pose={s:p.s,speed:0,d:0,h:0,yaw:0}
  p.recovery={phase:'run',elapsed:1,duration:3,start:pose,person:pose,bike:pose}
  expect(contacts([p],[end],straight)).toEqual([])
})

it('同一步先撞栏或先冲线，保留驾驶步骤截断前的投影可区分两种顺序', () => {
  for (const [s,d,first] of [[7999.3,6.60,'rail'],[7999.98,6.52,'finish']] as const) {
    const before = bike({s,d,yaw:.18,speed:60})
    const after = {...before}
    const projected = drive(after, full, straight)
    expect(after.d).toBeCloseTo(6.62)
    expect(projected).toBeGreaterThan(after.d)
    const events = contacts([before],[after],straight,new Map([[after.id,projected]]))
    expect(events).toHaveLength(2)
    expect(events[0].type).toBe(first)
    expect(events.find(e=>e.type==='rail')?.at).toBeCloseTo((6.62-d)/(projected-d))
    expect(events.find(e=>e.type==='finish')?.at).toBeCloseTo((8000-s)/(after.s-s))
  }
})
