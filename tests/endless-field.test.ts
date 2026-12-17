import { expect, it } from 'vitest'
import { configFor, endlessConfig, initialRace, neutral } from '../src/config/race'
import { drive } from '../src/core/physics'
import { createPolice } from '../src/core/police'
import { createPack } from '../src/core/rivals'
import { intensity, refreshField } from '../src/core/rivals/endless'
import { createTraffic } from '../src/core/traffic'
import { DT, type Difficulty, type Road, type RaceState } from '../src/core/types'
import { straight } from './fixtures/race'

const road:Road={...straight,endless:true,length:Infinity}
const ignore=()=>{}
function race(count=28,difficulty:Difficulty='standard'){
  const s=initialRace(1,{...endlessConfig(42,difficulty),rivals:count})
  s.phase='racing'
  return s
}

it('按有效里程每两公里增加压力，八公里封顶，普通比赛维持原规则',()=>{
  const s=race(), p=s.riders[0]
  p.s=100_000
  const schedule=[0,1999.99,2000,4000,6000,7999.99,8000,40_000].map(m=>{
    s.endless!.distance=m
    return intensity(s)
  })
  expect(schedule).toEqual([.6,.6,.7,.8,.9,.9,1,1])
  const classic=initialRace(1,configFor(42)),copy=structuredClone(classic)
  refreshField(classic,road)
  expect(classic).toEqual(copy)
  expect(intensity(classic)).toBe(1)
})

it('无尽对手没有终点冲刺，接近距离随压力增加，启动后仍按所选难度预警',()=>{
  function decide(distance:number){
    const s=race(1), [p,r]=s.riders
    s.endless!.distance=distance
    s.step=5
    Object.assign(p,{speed:45,s:2000,d:0})
    Object.assign(r,{speed:45,s:1990,d:0,personality:'brawler'})
    const pack=createPack(road,false)
    const first=pack.decide(s,ignore)[1]
    const warnings:number[]=[], fired:number[]=[]
    r.s=p.s;r.d=1.45
    for(let i=0;i<=20;i++){
      s.step++;s.time+=DT
      const frame=pack.decide(s,k=>{if(k==='warning')warnings.push(i)})[1]
      if(frame.actions.length)fired.push(i)
    }
    expect({warnings,fired}).toEqual({warnings:[0],fired:[18]})
    expect(first.nitro).toBe(false)
    return first.steer
  }
  expect(decide(0)).toBeLessThan(0)
  expect(decide(8000)).toBeGreaterThan(0)
})

it('重用离场编号时保留外观，清理旧动作和追击关联，镜头内及危险路段不补车',()=>{
  const s=race(2), [p,r,a]=s.riders
  Object.assign(p,{s:2000,speed:48})
  Object.assign(r,{s:p.s-240,stamina:0,durability:0,retired:'broken',item:'chain',uses:3})
  Object.assign(a,{s:p.s+200,vendetta:{target:1,until:99},comboTarget:1,comboCount:3,attackTarget:1,telegraph:'left'})
  s.step=14
  refreshField(s,{...road,sample:m=>({...road.sample(m),landing:true})})
  expect(s.riders[1]).toBe(r)
  refreshField(s,road)
  const fresh=s.riders[1]
  expect(fresh).not.toBe(r)
  expect(fresh).toMatchObject({id:1,name:r.name,bike:r.bike,color:r.color,item:null,uses:0,
    retired:null,stamina:100,durability:100,telegraph:null})
  expect(fresh.s-p.s).toBeGreaterThan(470)
  expect(a).toMatchObject({vendetta:null,comboTarget:null,comboCount:0,attackTarget:null,telegraph:null})
  for(let i=0;i<15;i++) {s.step++;refreshField(s,road)}
  expect(s.riders[2]).toBe(a)
})

it('连续冰路无安全入场点时，离场和损坏对手均留在回收窗口，路况好转后再补车',()=>{
  const s=race(),p=s.riders[0],pack=createPack(road)
  const ice:Road={...road,sample:m=>({...road.sample(m),grip:.54,pressure:.3})}
  p.s=2000
  p.speed=50
  s.riders[1].retired='broken'
  for(let i=0;i<180;i++){
    s.step++
    p.s+=p.speed*DT
    refreshField(s,ice)
    const distances=s.riders.slice(1).map(r=>Math.round(p.s-r.s))
    expect(new Set(distances).size).toBe(28)
    expect(Math.min(...distances)).toBeGreaterThan(420)
    expect(Math.max(...distances)).toBeLessThan(650)
  }
  expect(pack.decide(s,ignore).slice(1).every(f=>f.brake===1 && f.actions.length===0)).toBe(true)
  expect(s.riders.filter(r=>r.retired)).toHaveLength(1)
  s.step=194
  refreshField(s,road)
  expect(s.riders[1].retired).toBeNull()
  expect(s.riders[1].s-p.s).toBeGreaterThan(470)
})

it('警摩只响应实际热度，初段增援更慢，长时间轮换不会占用社会车编号',()=>{
  function police(distance:number) {
    const s=race(0), patrol=createPolice(road)
    s.endless!.distance=distance
    Object.assign(s.riders[0],{s:10_000,speed:45})
    patrol.decide(s,ignore)
    expect(s.police).toHaveLength(0)
    patrol.addHeat(s,55,0,ignore)
    for(const time of [0,1.21]){s.time=time;patrol.decide(s,ignore)}
    return {s,patrol}
  }
  expect(police(0).s.police).toHaveLength(1)
  const {s,patrol}=police(8000)
  expect(s.police).toHaveLength(2)
  const seen=new Set<number>()
  for(let i=0;i<920;i++){
    s.police.length=0
    s.time+=2
    if(i===898)s.riders[0].comboTarget=100
    patrol.decide(s,ignore)
    if(i===898)expect(s.riders[0].comboTarget).toBeNull()
    seen.add(s.police[0].id)
  }
  expect([...seen].every(id=>id>=100 && id<1000)).toBe(true)
  expect(seen.size).toBe(900)
})

it('车流随压力加密，仍需有可达通道；停车时前方车辆驶出窗口后回收',()=>{
  function sample(distance:number){
    const s=race(0),traffic=createTraffic(road), p=s.riders[0]
    s.endless!.distance=distance
    Object.assign(p,{s:1500,speed:48,d:0})
    const seen=new Set<number>()
    let peak=0
    for(let i=0;i<12000;i++){
      traffic(s)
      peak=Math.max(peak,s.traffic.length)
      for(const c of s.traffic)seen.add(c.id)
      p.s+=p.speed*DT
    }
    p.speed=0
    for(let i=0;i<4800;i++)traffic(s)
    expect(s.traffic).toHaveLength(0)
    return {count:seen.size,peak}
  }
  const start=sample(0),late=sample(10_000)
  expect(late.count).toBeGreaterThan(start.count)
  expect(start.peak).toBeLessThanOrEqual(5)
  expect(late.peak).toBeLessThanOrEqual(8)
  const s=race(0,'challenge')
  s.endless!.distance=10_000
  s.riders[0].s=10_000
  createTraffic({...road,sample:m=>({...road.sample(m),width:8})})(s)
  expect(s.traffic).toEqual([])
})

/** 用真实油门和转向沿直路跑过多个回收区，检查窗口和接近机会。 */
function driveField(s:RaceState,seconds:number,cruise:number){
  const pack=createPack(road), p=s.riders[0]
  let far=0,rear=0,quiet=0,longest=0,entries=0,lastPass=0
  for(let i=0;i<seconds/DT;i++){
    s.step++
    const previous=s.riders.slice()
    refreshField(s,road)
    const inputs=pack.decide(s,ignore)
    inputs[0]={...neutral(s.step),throttle:cruise ? Math.min(1,Math.max(0,.8+(cruise-p.speed)*.4)):0}
    pack.traffic(s)
    let near=false
    const start=p.s
    for(const r of s.riders){
      const gap=r.s-start
      if(previous[r.id]!==r){
        if(gap>=-44 && gap<470)throw Error('车手出现在镜头内')
        entries++
      }
      drive(r,inputs[r.id],road)
      if(!r.id)continue
      if(gap*(r.s-p.s)<0)lastPass=s.time
      if(Math.abs(r.s-p.s)<45)near=true
      far=Math.max(far,r.s-p.s)
      rear=Math.max(rear,p.s-r.s)
    }
    quiet=near ? 0:quiet+DT
    longest=Math.max(longest,quiet)
    s.time+=DT
    s.endless!.distance=p.s
  }
  if(process.env.PACK_REPORT)console.log({cruise,far,rear,entries,lastPass,longest,distance:p.s})
  return {far,rear,entries,lastPass,longest}
}

it('停车三分钟车队不会持续驶出采样区，长距离追逐仍能遇到对手',()=>{
  const idle=race()
  expect(driveField(idle,180,0).far).toBeLessThan(1100)
  expect(idle.riders[0].s).toBe(0)
  const s=race()
  const running=driveField(s,440,50)
  expect(s.riders).toHaveLength(29)
  expect(s.riders.every((r,i)=>r.id===i && Number.isFinite(r.s))).toBe(true)
  expect(running.far).toBeLessThan(1100)
  expect(running.rear).toBeLessThan(650)
  expect(running.entries).toBeGreaterThan(28)
  expect(running.longest).toBeLessThan(15)
  expect(running.lastPass).toBeGreaterThan(360)
  expect(s.riders[0].s).toBeGreaterThan(20_000)
},30000)
