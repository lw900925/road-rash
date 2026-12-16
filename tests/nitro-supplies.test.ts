import { expect, it } from 'vitest'
import { BIKE, configFor, initialRace, rider } from '../src/config/race'
import { createSupplies } from '../src/core/actions'
import { drive, steeringForCurve } from '../src/core/physics'
import { createRoad } from '../src/core/road'
import { createTraffic } from '../src/core/traffic'
import { type Difficulty, type Emit, type NitroSupply, type RaceEvent, type TrafficState } from '../src/core/types'

const road=createRoad()

function scene(rivals=0,difficulty:Difficulty='standard',seed=42) {
  const s=initialRace(1,{...configFor(seed,difficulty),rivals})
  s.phase='racing'
  const collect=createSupplies(road), events:RaceEvent[]=[]
  const emit:Emit=(type,source,data)=>events.push({type,source,raceId:1,step:s.step,seq:events.length,at:0,...data})
  for(const r of s.riders) Object.assign(r,{s:100,d:0,speed:51})
  function move(advance=1) {
    s.step++
    const bikes=[...s.riders,...s.police], before=bikes.map(r=>({...r}))
    for(const r of bikes) r.s+=advance
    return collect(s,before,emit)
  }
  return {s,p:s.riders[0],move,events,collect,emit}
}

function traverse(difficulty:Difficulty,seed:number,centerOnly:boolean) {
  const {s,p,collect,emit,events}=scene(0,difficulty,seed)
  const tick=createTraffic(road)
  const seen=new Map<number,NitroSupply[]>()
  let unsafe=0
  p.s=p.speed=0
  while(p.s<road.length && s.step<12000){
    tick(s)
    const before={...p}
    const next=s.nitroSupplies.find(drop=>drop.s>p.s)
    const target=centerOnly ? 0 : next?.d??0
    const steer=steeringForCurve(p.speed,road.sample(p.s+7).curvature)+(target-p.d)*.29-p.speed*Math.sin(p.yaw)*.042
    drive(p,{step:++s.step,steer,throttle:1,brake:0,nitro:false,actions:[]},road)
    for(const task of collect(s,[before],emit)) task.run()
    for(const bottle of s.nitroSupplies){
      if(!seen.has(bottle.id)) seen.set(bottle.id,s.nitroSupplies.filter(other=>other.id===bottle.id))
      if(s.supplies.some(item=>Math.abs(item.s-bottle.s)<65)) unsafe++
      if(Math.abs(p.s-bottle.s)<1 && s.traffic.some(car=>Math.abs(car.s-bottle.s)<car.length/2+2 &&
        Math.abs(car.d-bottle.d)<(car.width+BIKE.width)/2+.9)) unsafe++
    }
  }
  expect(p.s).toBeGreaterThanOrEqual(road.length)
  expect(unsafe).toBe(0)
  expect(s.nitroSupplies).toHaveLength(0)
  return {groups:[...seen.values()],pickups:events.filter(e=>e.type==='nitroPickup')}
}

it.each([['casual',12],['standard',10],['challenge',9]] as const)('%s 在安全可见路面分布 %i 组，变换选线可逐组领取', (difficulty,count)=>{
  const {groups,pickups}=traverse(difficulty,4219,false)
  expect(groups).toHaveLength(count)
  expect(groups[0][0].s).toBe(450)
  expect(groups.at(-1)![0].s).toBe(7200)
  expect(groups.some(group=>group.length===2)).toBe(true)
  expect(pickups.map(e=>e.target)).toEqual(groups.map(g=>g[0].id))
  expect(pickups.map(e=>e.value).slice(0,3)).toEqual([40,10,0])
  for(const [i,group] of groups.entries()){
    if(i) {
      const distance=group[0].s-groups[i-1][0].s
      expect(distance).toBeGreaterThanOrEqual(300)
      expect(distance).toBeLessThan(900)
    }
    for(const bottle of group){
      expect(bottle.claimed).toEqual([0])
      for(let n=-100;n<=40;n+=10) expect(road.sample(bottle.s+n).safe).toBe(true)
    }
  }
  const center=traverse(difficulty,42,true)
  expect(center.pickups).toHaveLength(3)
  expect(center.groups[1][0].d).toBe(-groups[1][0].d)
})

it('参赛车手能各自领取同组任意一瓶，跨线与重复调度不重复入账，警摩不参与',()=>{
  const {s,p,move,events}=scene(2)
  const [a,b]=s.riders.slice(1)
  const police={...rider(100),s:100,d:1.8,duty:'pursuit' as const}
  s.police.push(police)
  Object.assign(p,{d:-1.8,item:'chain',uses:3})
  Object.assign(a,{d:-1.8,item:'bat',uses:5,nitro:92})
  Object.assign(b,{d:1.8,nitro:100})
  s.nitroSupplies=[-1.8,1.8].map(d=>({id:30_111,s:100.25,d,claimed:[]}))
  const tasks=move()
  expect(tasks).toHaveLength(3)
  expect(p.nitro).toBe(50)
  for(const task of tasks){ task.run(); task.run() }
  expect(p).toMatchObject({nitro:90,item:'chain',uses:3})
  expect(a).toMatchObject({nitro:100,item:'bat',uses:5})
  expect(b.nitro).toBe(100)
  expect(police.nitro).toBe(50)
  expect(events).toMatchObject([40,8,0].map((value,source)=>({type:'nitroPickup',target:30_111,at:.25,source,value})))
  for(const bottle of s.nitroSupplies.slice(0,2)) expect(bottle.claimed).toEqual([0,1,2])
  Object.assign(p,{s:100,d:1.8,nitro:20})
  for(const task of move())task.run()
  expect(p.nitro).toBe(20)
  expect(events).toHaveLength(3)
})

it('同一次通过可领取氮气但装备仍由最先通过的车手独占',()=>{
  const {s,p,move,events}=scene(1)
  s.nitroSupplies=[{id:30_010,s:100.5,d:0,claimed:[]}]
  s.supplies=[{id:20_010,s:100.75,d:0,item:'bat'}]
  s.riders[1].s+=.1
  for(const task of move().sort((a,b)=>a.at-b.at)) task.run()
  expect(events.map(e=>[e.type,e.source])).toEqual([['nitroPickup',1],['nitroPickup',0],['pickup',1]])
  expect(p).toMatchObject({item:null,uses:0,nitro:90})
  expect(s.riders[1]).toMatchObject({item:'bat',uses:5,nitro:90})
})

it('按实际穿过时的横向及高度拾取，若更早发生事故、退赛或冲线则取消',()=>{
  for(const patch of [{stun:.1},{protection:1},{finishTime:1},{retired:'broken'},{stamina:0},{durability:0}]){
    const {s,p,move,events}=scene()
    s.nitroSupplies.push({id:30_005,s:100.5,d:0,claimed:[]})
    const [task]=move()
    Object.assign(p,patch)
    task.run()
    expect(events).toHaveLength(0)
    expect(p.nitro).toBe(50)
  }
  for(const [d,h,gain] of [[1.8,.9,40],[1.81,0,0],[0,.91,0]]){
    const {s,p,collect,events,emit}=scene()
    s.nitroSupplies.push({id:30_005,s:100.5,d:0,claimed:[]})
    const before={...p}
    Object.assign(p,{s:101,d,h})
    for(const task of collect(s,[before],emit))task.run()
    expect(p.nitro).toBe(50+gain)
    expect(events).toHaveLength(gain ? 1 : 0)
  }
})

it('中线被占用时顺延整组，确认净距后才生成，不挪用其他随机序列',()=>{
  const {s,p,move}=scene()
  const random={...s.random}
  const car:TrafficState={id:1000,kind:'truck',width:2.46,length:8.4,height:3.35,s:450,d:0,speed:16,h:0,yaw:0,color:0}
  s.traffic.push(car)
  move()
  expect(s.nitroSupplies).toHaveLength(0)
  car.s=460-(460-p.s-1)*car.speed/p.speed
  move()
  expect(s.nitroSupplies).toHaveLength(0)
  s.traffic=[]
  move()
  expect(s.nitroSupplies).toMatchObject([{s:470,d:0,claimed:[]}])
  expect(s.random).toEqual(random)
})
