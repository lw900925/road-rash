import { expect, it } from 'vitest'
import { configFor, initialRace, rider } from '../src/config/race'
import { drive } from '../src/core/physics'
import { createPolice } from '../src/core/police'
import { createPack } from '../src/core/rivals'
import { readRoad } from '../src/core/rivals/roadcraft'
import { createTraffic } from '../src/core/traffic'
import { DT, type Course, type Road, type RoadSample } from '../src/core/types'
import { straight } from './fixtures/race'

const ignore=()=>{}
function course(sample:(s:number)=>Partial<RoadSample>,length=8000):Road {
  return {length,sample:s=>({...straight.sample(s),...sample(s)})}
}
function race(count=1,course:Course='quick') {
  const config=configFor(42,'standard',true,{track:course==='long'?'snow':'neon',course,bike:'flame'})
  const s=initialRace(1,{...config,rivals:count})
  s.phase='racing'
  s.step=5 // 编号 1 的对手将在本步重新选线。
  Object.assign(s.riders[0],{s:1200,d:0,speed:48})
  if(count)Object.assign(s.riders[1],{s:1000,d:0,speed:48,bike:'flame'})
  return s
}

it('弯前仍在干地时，车队和警摩已经按前方冰面的抓地预留刹车距离',()=>{
  const ice=course(s=>s>=1020 ? {curvature:.0065,grip:.54} : {})
  const s=race(), r=s.riders[1]
  const cap=()=>readRoad(ice,r,ice.sample(1006),ice.sample(1060)).cap
  const limit=cap()
  expect(limit).toBeLessThan(r.speed)
  expect(createPack(straight).decide(s,ignore)[1].brake).toBe(0)
  expect(createPack(ice).decide(s,ignore)[1].brake).toBeGreaterThan(0)
  r.bike='aurora'
  expect(cap()).toBeGreaterThan(limit)
  s.riders.pop()
  s.pursuit.stars=1
  s.riders[0].s=1030
  s.police.push({...rider(100),duty:'pursuit',s:1000,speed:48})
  const patrol=createPolice(ice).decide(s,ignore).get(100)!
  expect(patrol.brake).toBeGreaterThan(0)
  expect(patrol.nitro).toBe(false)
})

it('宽路和终点前主动争位，窄路收回主动靠近，进入落地区仍完成已预警的真实交手',()=>{
  const s=race(), [p,r]=s.riders
  r.personality='brawler'
  r.s=p.s-15
  const steer=(road:Road)=>createPack(road).decide(s,ignore)[1].steer
  expect(steer(straight)).toBeLessThan(0)
  expect(steer(course(()=>({pressure:1.2})))).toBeGreaterThan(0)
  p.s=7600
  r.s=p.s-15
  expect(steer(straight)).toBeGreaterThan(0)
  expect(steer(course(()=>({width:9.5})))).toBeLessThan(0)
  const pack=createPack(course(s=>s>=7610?{landing:true,pressure:0}:{}))
  r.s=p.s
  p.d=1.45
  pack.decide(s,ignore)
  expect(r.telegraph).toBe('right')
  p.s=r.s=7615
  s.step+=18
  s.time+=18*DT
  expect(pack.decide(s,ignore)[1].actions).toHaveLength(1)
})

it.each([
  ['express',300,250],['quick',600,500],['long',1450,1300]
] as const)('%s 的领跑者按冲刺区长度使用氮气，落地前不会抢冲', (distance,before,after)=>{
  const s=race(1,distance),r=s.riders[1]
  const road=course(()=>({}),s.config.length)
  const pack=createPack(road,false)
  r.speed=35
  r.s=road.length-before
  expect(pack.decide(s,ignore)[1].nitro).toBe(false)
  r.s=road.length-after
  expect(pack.decide(s,ignore)[1].nitro).toBe(true)
  const landing=course(()=>({landing:true}),road.length)
  expect(createPack(landing,false).decide(s,ignore)[1].nitro).toBe(false)
})

it('低耐久车手提前驶入可达的维修侧线，已领过、满耐久或前车已占用时不抢线',()=>{
  const s=race(), r=s.riders[1]
  const point={id:1,s:1090,d:3,claimed:[] as number[]}
  s.repairs.push(point)
  const steer=()=>createPack(straight).decide(s,ignore)[1].steer
  expect(steer()).toBeLessThan(0)
  r.durability=50
  point.claimed.push(r.id)
  expect(steer()).toBeLessThan(0)
  point.claimed.length=0
  s.riders.push({...rider(2),s:r.s+4,d:point.d,speed:r.speed})
  expect(steer()).toBeLessThan(0)
  s.riders.pop()
  const pack=createPack(straight)
  for(let i=0;i<150 && r.s<point.s;i++){
    drive(r,pack.decide(s,ignore)[1],straight)
    s.step++
    s.time+=DT
  }
  expect(r.s).toBeGreaterThanOrEqual(point.s)
  expect(Math.abs(r.d-point.d)).toBeLessThan(.9)
})

it('警摩在本路线首弯后入场，前方为低视距落点时继续延后',()=>{
  const s=race(0)
  s.pursuit.stars=2
  const road=course(s=>s>=1500 && s<=1560 ? {sight:100,pressure:0} : {})
  road.firstBendEnd=1300
  const patrol=createPolice(road)
  for(const distance of [1200,1480,1550]){
    s.riders[0].s=distance
    patrol.decide(s,ignore)
    expect(s.police).toHaveLength(0)
  }
  s.riders[0].s=1680
  patrol.decide(s,ignore)
  expect(s.police).toHaveLength(1)
})

it('车流按预计会车地点检查盲弯、窄路和维修侧线，已在场车辆减速通过后恢复巡航',()=>{
  for(const hazard of [{sight:95},{width:9},{landing:true},{pressure:0},{grip:.54}]){
    const s=race(0)
    createTraffic(course(x=>x>=1860 ? hazard : {}))(s)
    expect(s.traffic).toHaveLength(0)
  }
  const s=race(0)
  let ice=false
  const traffic=createTraffic(course(()=>ice?{grip:.54,pressure:0,curvature:.008}:{}))
  traffic(s)
  expect(s.traffic).toHaveLength(1)
  const car=s.traffic[0], start=car.s, speed=car.speed
  const p=s.riders[0]
  const meetAt=p.s+(start-p.s)*p.speed/(p.speed-speed)
  for(const position of [start,meetAt]) {
    const blocked=race(0)
    blocked.repairs.push({id:1,s:position,d:3,claimed:[]})
    createTraffic(straight)(blocked)
    expect(blocked.traffic).toHaveLength(0)
  }
  ice=true
  for(let i=0;i<60;i++)traffic(s)
  expect(car.speed).toBeLessThan(speed)
  expect(car.s).toBeGreaterThan(start)
  ice=false
  for(let i=0;i<150;i++)traffic(s)
  expect(car.speed).toBeCloseTo(speed)
})

it('霓虹都市以同向车流为主，连续车次保留对向车',()=>{
  const s=race(0), traffic=createTraffic(straight)
  for(let i=0;i<1200 && s.traffic.length<3;i++){
    traffic(s)
    s.riders[0].s+=s.riders[0].speed*DT
  }
  expect(s.traffic.map(car=>Math.sign(car.speed))).toEqual([1,1,-1])
})
