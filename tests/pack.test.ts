import { expect, it } from 'vitest'
import { initialRace, configFor, neutral } from '../src/config/race'
import { createRoad, FIRST_BEND_END } from '../src/core/road'
import { createPack } from '../src/core/rivals'
import { drive, steeringForCurve, contacts } from '../src/core/physics'
import { DT, type RaceState } from '../src/core/types'

const road=createRoad()
function scenario(seed:number, origin=0) {
  const race=initialRace(1,configFor(seed))
  race.phase='racing'
  if(origin) for(const r of race.riders) {r.s+=origin;r.speed=45}
  return race
}

it('固定种子复现领先、掉队与拥挤三种局面；控制器不移动选手或修改名次',()=>{
  const simulate=(delta:number,chase=true)=>{
    const race=scenario(42,1100), pack=createPack(road,chase)
    race.riders[0].s+=delta
    for(const r of race.riders) r.speed=49.8
    const before=race.riders.map(({s,d,rank})=>[s,d,rank])
    for(let step=0;step<120;step++) pack.decide(race,()=>{})
    const frames=pack.decide(race,()=>{})
    expect(race.riders.map(({s,d,rank})=>[s,d,rank])).toEqual(before)
    expect(frames.map(f=>f.step)).toHaveLength(8)
    for(const f of frames) {
      expect(Math.abs(f.steer)).toBeLessThanOrEqual(1)
      expect(f.throttle).toBeGreaterThanOrEqual(0)
      expect(f.throttle).toBeLessThanOrEqual(1)
    }
    return frames
  }
  const snapshots=[150,-150,0].map(d=>simulate(d))
  expect([150,-150,0].map(d=>simulate(d))).toEqual(snapshots)
  expect(simulate(150,false)[4].throttle).toBe(simulate(-150,false)[4].throttle)
  expect(snapshots[0][4].throttle).toBeGreaterThan(snapshots[1][4].throttle)
})

it('两名主动型均先预警再出招，首弯前、急弯、保护、恢复、提速与障碍清空预警',()=>{
  function exercise(mutate:(s:RaceState)=>void, id=4, side=1) {
    const s=scenario(42,1150), pack=createPack(road)
    const p=s.riders[0], attacker=s.riders[id]
    attacker.s=p.s
    attacker.d=p.d+side*1.4
    const warnings:number[]=[], actions:number[]=[]
    for(let i=0;i<120;i++){
      s.step=i+1;s.time=i*DT
      if(i===18) mutate(s)
      const frames=pack.decide(s,(kind,source)=>{
        if(kind==='warning') {
          expect(source).toBe(id)
          warnings.push(i)
        }
      })
      if(i<18) expect(p.warning).toBe(side<0?'left':'right')
      for(const f of frames) for(const a of f.actions){
        expect(a.side).toBe(side<0?'right':'left')
        actions.push(i)
      }
    }
    return {warnings,actions}
  }
  for (const id of [4,6]) {
    const result=exercise(()=>{},id,id===4?1:-1)
    expect(result.warnings).toEqual([0])
    expect(result.actions).toEqual([33])
  }
  for (const mutation of [
    (s:RaceState)=>s.riders.forEach(r=>r.s=FIRST_BEND_END-50),
    (s:RaceState)=>s.riders.forEach(r=>r.s=3400),
    (s:RaceState)=>s.riders[0].protection=1,
    (s:RaceState)=>s.riders[0].boosting=true,
    (s:RaceState)=>s.riders[0].recovery={phase:'rise',elapsed:0,duration:1,start:{...s.riders[0]},bike:{...s.riders[0]},person:{...s.riders[0]}},
    (s:RaceState)=>s.traffic.push({id:1001,kind:'sedan',s:1200,d:4,h:0,width:2,height:1.5,length:4,speed:20,color:0,yaw:0})
  ]) expect(exercise(mutation).actions).toEqual([])
})

it('同一车流种子复现双向车及其位置；仅在远处生成，避开盲区和恢复位置',()=>{
  const run=(seed:number)=>{
    const s=scenario(seed), pack=createPack(road), p=s.riders[0]
    const log:number[][]=[]
    const seen=new Set<number>()
    p.speed=45
    p.protection=1
    pack.traffic(s)
    expect(s.traffic).toHaveLength(0)
    p.protection=0
    let minMiddle=Infinity, lastGap=Infinity, maxCount=0
    while(p.s<8000){
      p.s+=p.speed*DT
      s.time+=DT
      pack.traffic(s)
      maxCount=Math.max(maxCount,s.traffic.length)
      for(const c of s.traffic){
        minMiddle=Math.min(minMiddle,Math.abs(c.d)-c.width/2)
        if (!seen.has(c.id)) {
          seen.add(c.id)
          expect(c.id).toBeGreaterThanOrEqual(1000)
          expect(road.sample(c.s).safe).toBe(true)
          lastGap=Math.min(lastGap,c.s-p.s)
          log.push([c.id,c.speed,c.s,c.color])
        }
      }
    }
    expect(minMiddle).toBeGreaterThan(3)
    expect(maxCount).toBeLessThanOrEqual(8)
    expect(lastGap).toBeGreaterThan(480)
    expect(log.some(c=>c[1]>0)).toBe(true)
    expect(log.some(c=>c[1]<0)).toBe(true)
    return log
  }
  expect(run(77)).toEqual(run(77))
  expect(run(77)).not.toEqual(run(93))
})

function replay(speed:number,seed=621) {
  const race=scenario(seed), pack=createPack(road), p=race.riders[0]
  const sections=Array.from({length:3},()=>({steps:0,near:0,along:0,passes:0,quiet:0,maxGap:0,dv:0,openings:0,alerts:0,intents:0}))
  let near=0, hits=0, cars=0, rails=0, longest=0
  const active=new Set<number>()
  const run=new Map<number,number>()
  while(p.s<8000 && race.time<300) {
    const stat=sections[p.s<2400?0:p.s<5600?1:2]
    race.step++
    const frames=pack.decide(race,k=>{if(k==='warning')stat.alerts++})
    const start=[...race.riders,...race.traffic].map(v=>({...v}))
    pack.traffic(race)
    const steer=steeringForCurve(p.speed,road.sample(p.s+p.speed*.13).curvature)+(1.55-p.d)*.24
    frames[0]={...neutral(race.step),steer,throttle:Math.max(0,Math.min(1,.72+(speed-p.speed)*.5))}
    for(const r of race.riders){
      stat.intents+=frames[r.id].actions.length
      drive(r,frames[r.id],road)
      if (r.s>=8000) r.finishTime ??=race.time
    }
    for(const c of contacts(start,[...race.riders,...race.traffic],road)){
      if(c.type==='rider') hits++
      if(c.type==='traffic') cars++
      if(c.type==='rail') rails++
    }
    stat.steps++; let nearby=0
    for(const r of race.riders.slice(1)) {
      if(r.finishTime!==null) continue
      const offset=r.s-p.s
      const was=start[r.id].s-start[0].s
      if(was*offset<0) stat.passes++
      if(Math.abs(offset)<45) nearby++
      const dd=Math.abs(r.d-p.d)
      if(Math.abs(offset)<=1.5 && dd>=.55 && dd<=2.15 && Math.abs(p.h-r.h)<=.85) {
        if(!active.has(r.id)){
          stat.openings++
          active.add(r.id)
        }
        const next=(run.get(r.id)??0)+1
        longest=Math.max(longest,next)
        run.set(r.id,next)
        stat.along++;stat.dv+=Math.abs(r.speed-p.speed)
      } else { active.delete(r.id);run.delete(r.id) }
    }
    stat.near+=nearby
    if(!nearby){stat.quiet++;stat.maxGap=Math.max(stat.maxGap,stat.quiet)}
    else stat.quiet=0
    near=Math.max(near,nearby)
    race.time+=DT
  }
  return {
    seconds:race.time, near, hits,cars,rails,longest:longest*DT,
    spread:race.riders.map(r=>Math.round(r.s-p.s)),
    sections:sections.map(s=>({duration:s.steps*DT,near:s.near/s.steps,along:s.along*DT,passes:s.passes,maxGap:s.maxGap*DT,dv:s.dv/Math.max(1,s.along),openings:s.openings,alerts:s.alerts,intents:s.intents}))
  }
}

it('固定输入验证 8 公里车队密度与相对速度',()=>{
  for(const speed of [41,45,48,51]){
    const result=replay(speed)
    if(process.env.PACK_REPORT) console.log(speed,JSON.stringify(result))
    expect(result.seconds).toBeLessThan(300)
    expect(result.rails+result.cars+result.hits).toBe(0)
    for (const phase of result.sections) {
      expect(phase.near).toBeGreaterThan(1)
      expect(phase.maxGap).toBeLessThan(12)
      expect(phase.openings).toBeGreaterThanOrEqual(2)
      expect(phase.passes).toBeGreaterThanOrEqual(2)
    }
    if (speed===48) expect(result.sections.some(p=>p.intents>0)).toBe(true)
  }
},20000)

it('玩家推迟三秒起步，后排车手提前减速或绕行，起步后继续跟车',()=>{
  const race=scenario(32),pack=createPack(road)
  for(let i=0;i<420;i++){
    race.step++
    const frames=pack.decide(race,()=>{})
    const start=race.riders.map(r=>({...r}))
    if(i>=180) frames[0].throttle=1
    for(const r of race.riders) drive(r,frames[r.id],road)
    const collisions=contacts(start,race.riders,road)
    expect(collisions.filter(c=>c.a===0 || c.b===0)).toEqual([])
    race.time+=DT
  }
  expect(race.riders.slice(1).every(r=>r.s>0)).toBe(true)
})
