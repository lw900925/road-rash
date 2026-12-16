import { expect, it } from 'vitest'
import { configFor, initialRace } from '../src/config/race'
import { createRoad } from '../src/core/road'
import { raceUpdate } from '../src/core/simulate'
import { Metrics } from '../src/app/metrics'
import type { Difficulty, EventKind } from '../src/core/types'
import { driver, type Strategy } from './fixtures/drive'

const road=createRoad()
const seeds=[469352875,4219,621,12345,42,98431,77221,90210]

function run(seed:number,strategy:Strategy,difficulty:Difficulty='standard',chase=true) {
  const state=initialRace(1,configFor(seed,difficulty,chase))
  const advance=raceUpdate(road), stats=new Metrics(), read=driver(strategy)
  const p=state.riders[0]
  const counts:Partial<Record<EventKind,number>>={}
  const carried=new Set<string>()
  let peakPolice=0, peakTraffic=0, bestRank=Infinity, maxLead=-Infinity, maxDeficit=0
  let reach=0, maxStreak=0
  while(!state.result && state.step<60*360) {
    const input=read(state)
    state.step++
    advance(state,input,(event,source,data)=>{
      if(source!==0 && data?.target!==0)return
      counts[event]=(counts[event]??0)+1
      if(event==='pickup' && data?.item)carried.add(data.item)
    })
    stats.observe(state)
    peakPolice=Math.max(peakPolice,state.police.length)
    peakTraffic=Math.max(peakTraffic,state.traffic.length)
    if(p.rank)bestRank=Math.min(bestRank,p.rank)
    let lead=Infinity
    for(const r of state.riders)if(r.id && !r.retired){
      const progress=Math.min(state.config.length,r.recovery?.start.s??r.s)
      lead=Math.min(lead,Math.min(state.config.length,p.recovery?.start.s??p.s)-progress)
    }
    maxLead=Math.max(maxLead,lead)
    maxDeficit=Math.max(maxDeficit,-lead)
    reach=p.targets.left!==null||p.targets.right!==null ? reach+1:0
    maxStreak=Math.max(maxStreak,reach)
  }
  const result=state.result
  if(!result)throw new Error('未结算 '+JSON.stringify({seed,strategy,difficulty,chase,s:p.s}))
  const firstFinish=state.riders.reduce((best,r)=>Math.min(best,r.finishTime??Infinity),Infinity)
  const behindWinner=result.reason==='finish'?result.time-firstFinish:null
  return {seed,difficulty,strategy,chase,result,bestRank,maxLead,maxDeficit,behindWinner,peakPolice,peakTraffic,
    counts,items:[...carried],longestTarget:maxStreak/60,sections:stats.report().sections}
}

function report(r:ReturnType<typeof run>){
  if(process.env.PACK_REPORT)console.log('race-data '+JSON.stringify(r,(_k,v)=>typeof v==='number'?+v.toFixed(4):v))
}

it('真实道路、车队与事故恢复下，固定种子复测后段争位',()=>{
  for(const strategy of ['recover','duel'] as const){
    const group=strategy==='recover'?seeds:seeds.slice(0,4)
    const results=group.map(seed=>run(seed,strategy))
    results.forEach(report)
    const mean=(fn:(r:typeof results[number])=>number)=>results.reduce((n,r)=>n+fn(r),0)/results.length
    expect(results.every(r=>r.result.reason==='finish')).toBe(true)
    if(strategy==='recover')expect(results.filter(r=>r.result.crashes>0).length).toBeGreaterThanOrEqual(6)
    // 对两组独立约束，统计有效驾驶总时长除以新机会总数。允许个别种子出现空档。
    for(const part of [1,2]){
      const nearby=mean(r=>r.sections[part].meanNearby)
      const interval=mean(r=>r.sections[part].seconds)/mean(r=>r.sections[part].windows)
      expect(nearby).toBeGreaterThanOrEqual(2)
      expect(nearby).toBeLessThanOrEqual(5)
      expect(interval).toBeGreaterThanOrEqual(5)
      expect(interval).toBeLessThanOrEqual(10)
      expect(mean(r=>r.sections[part].longestAlone)).toBeLessThan(10)
    }
    expect(results.every(r=>r.items.length>=2)).toBe(true)
    expect(new Set(results.flatMap(r=>r.items)).size).toBe(3)
  }
},90_000)

it('从默认发车以正常输入复现完赛、被捕和损坏，不改写比赛状态',()=>{
  const sprint=run(4219,'sprint'), stop=run(4219,'stop'), damage=run(4219,'damage')
  ;[sprint,stop,damage].forEach(report)
  expect(sprint.result.reason).toBe('finish')
  expect(sprint.result.maxStars).toBe(3)
  expect(sprint.peakPolice).toBe(3)
  expect(stop.result.reason).toBe('arrested')
  expect(stop.counts.arrested).toBe(1)
  expect(damage.result.reason).toBe('broken')
  expect(damage.counts.broken).toBe(1)
},30_000)

it('真实道路上主动从车侧通过，奖励次数与结算一致',()=>{
  const race=run(4219,'pass')
  report(race)
  expect(race.result.reason).toBe('finish')
  expect(race.result.nearMisses).toBeGreaterThan(0)
  expect(race.counts.nearMiss).toBe(race.result.nearMisses)
},15_000)

it.runIf(process.env.PRESSURE_REPORT)('三档难度、追赶开关、四种驾驶方式的整局对照',()=>{
  for(const difficulty of ['casual','standard','challenge'] as const){
    for(const chase of [true,false])for(const strategy of ['cruise','duel','sprint','recover'] as const){
      for(const seed of seeds.slice(0,2)){
        const r=run(seed,strategy,difficulty,chase)
        report(r)
        expect(r.result.reason).toBe('finish')
        expect(r.peakPolice).toBeLessThanOrEqual(3)
        expect(r.sections.every(x=>x.seconds>0)).toBe(true)
      }
    }
  }
},300_000)
