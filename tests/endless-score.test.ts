import { expect, it, vi } from 'vitest'
import { configFor, endlessConfig, initialRace, rider } from '../src/config/race'
import { creditKnockdown } from '../src/core/actions'
import { createScoring } from '../src/core/modes/endless'
import { abandonRace, arrestPlayer, breakBike } from '../src/core/modes/race'
import { advanceRecovery, crash } from '../src/core/recovery'
import { DT, PLAYER, type Emit, type RaceEvent } from '../src/core/types'
import { straight } from './fixtures/race'

type Event = Pick<RaceEvent,'type'> & Partial<RaceEvent>

function run(id=1, score=createScoring()) {
  const s=initialRace(id,endlessConfig(4219)), p=s.riders[PLAYER]
  s.phase='racing'
  s.police.push({...rider(100),duty:'pursuit'})
  const progress=s.endless!
  function step(meters:number, inputs:Event[]=[], start=s.time) {
    const before=p.s
    s.step++
    s.time=start+DT
    p.s=meters
    const events=inputs.map((e,seq)=>({raceId:id,step:s.step,seq,at:0,source:PLAYER,...e}))
    score(s,events,before,!!p.recovery,start)
    return events
  }
  return {s,p,progress,step,score}
}

it('300 米、惊险超车和 3 秒内击倒车手，按 30 + 20 + 62 得 112 分',()=>{
  const {s,p,step,progress}=run()
  p.comboCount=p.bestCombo=9
  step(300)
  expect(progress.last).toMatchObject({kind:'distance',points:30})
  expect(progress.combo).toBe(0)
  step(304,[{type:'nearMiss',target:1000}],1)
  expect(progress.last).toEqual({kind:'nearMiss',points:20,at:1})
  step(375,[{type:'knockdown',target:1}],4)
  expect(progress.last).toEqual({kind:'rider',points:62,at:4})
  expect(s.score).toBe(112)
  expect(progress).toMatchObject({combo:2,bestCombo:2,multiplier:1.25,until:9,distance:375})
  expect(p.bestCombo).toBe(9)
})

it('按步内时刻判定 5 秒边界，里程、普通命中与星级都不续连击',()=>{
  for(const [delta,combo,points] of [[0,2,25],[.01,1,20]]){
    const {s,step,progress}=run()
    step(0,[{type:'nearMiss',at:.25}])
    step(150,[{type:'hit',target:1,combo:3},{type:'stars',value:3}],4)
    expect(progress.until).toBe(5+.25*DT)
    step(151,[{type:'nearMiss',at:.25+delta}],5)
    expect(progress.combo).toBe(combo)
    expect(s.score).toBe(30+points)
    step(152,[],10+DT)
    expect(progress).toMatchObject({combo:0,multiplier:1,until:0,bestCombo:combo})
  }
})

it('暂停时现实时间不影响连击，恢复后的下一步沿用剩余有效时间',()=>{
  vi.useFakeTimers()
  try {
    const {s,step,progress}=run()
    step(0,[{type:'nearMiss'}])
    vi.advanceTimersByTime(60_000)
    step(0,[{type:'knockdown',target:100}])
    expect(progress).toMatchObject({combo:2,last:{kind:'police',points:100,at:DT}})
    expect(s.score).toBe(120)
  } finally {
    vi.useRealTimers()
  }
})

it('同一步可连续得分，达到两倍后继续累计次数，只有玩家造成的有效击倒计分',()=>{
  const {s,step,progress}=run()
  step(0,[{type:'hit',target:1},{type:'knockdown',source:2,target:1},{type:'crash',source:3},
    {type:'knockdown',target:0},{type:'knockdown',target:999},{type:'knockdown',target:1},
    {type:'knockdown',target:100},{type:'nearMiss'},{type:'knockdown',target:2},
    {type:'nearMiss'},{type:'knockdown',target:100}])
  expect(s.score).toBe(50+100+30+87+40+160)
  expect(progress).toMatchObject({combo:6,multiplier:2,bestCombo:6,last:{points:160,kind:'police'}})
})

it('对手和警摩由实际击倒归因消费一次，玩家统计不会被计分器重复增加',()=>{
  const {s,p,score}=run()
  const events:RaceEvent[]=[]
  s.step++
  const emit:Emit=(type,source,data)=>events.push({type,source,at:0,raceId:s.raceId,step:s.step,seq:events.length,...data})
  for(const target of [s.riders[1],s.police[0]]){
    target.lastHit={source:PLAYER,time:0,actionId:target.id}
    creditKnockdown(s,target,.5,emit)
    creditKnockdown(s,target,.5,emit)
  }
  s.time+=DT
  score(s,events,0,false,0)
  expect(s.score).toBe(150)
  expect(p).toMatchObject({knockdowns:2,policeKnockdowns:1})
  expect(events).toHaveLength(2)
})

it('忽略同一事件、整步重放与跨局旧事件，再开一局从零算起',()=>{
  const {s,step,score}=run()
  const events=step(301,[{type:'nearMiss'},{type:'nearMiss',seq:0}])
  score(s,events,0,false,0)
  step(301,events)
  expect(s.score).toBe(50)
  const next=run(2,score)
  next.step(1,events)
  expect(next.s.score).toBe(0)
  expect(next.progress).toMatchObject({combo:0,bestCombo:0,last:null,distance:1})
  next.step(101,[{type:'nearMiss'}])
  expect(next.s.score).toBe(30)
})

it('后退和原路返回不会刷里程，跨档与动作同一步按实际发生顺序展示最后一笔',()=>{
  const {s,step,progress}=run()
  step(99)
  step(101,[{type:'nearMiss',at:.75}])
  expect(progress.last?.kind).toBe('nearMiss')
  step(10)
  step(101)
  expect(progress.distance).toBe(101)
  expect(s.score).toBe(30)
  step(199)
  const t=s.time
  step(201,[{type:'nearMiss',at:.25}])
  expect(progress.last).toMatchObject({kind:'distance',points:10})
  expect(progress.last?.at).toBeCloseTo(t+.5*DT,10)
  expect(s.score).toBe(65)
})

it('事故当步只计到摔车时刻，跑回、前移归位和回退重走均不增加里程分',()=>{
  const {s,p,progress,step,score}=run()
  step(99,[{type:'nearMiss'},{type:'knockdown',target:1}])
  p.s=101
  p.speed=45
  crash(s,p,straight,()=>{},.25)
  s.step++
  s.time+=DT
  score(s,[{type:'crash',source:0,raceId:1,step:s.step,seq:0,at:.25}],99,false,DT)
  expect(progress).toMatchObject({combo:0,bestCombo:2,distance:99.5})
  for(let i=0;i<240 && p.recovery;i++){
    const before=p.s, time=s.time
    advanceRecovery(s,p,straight,()=>{})
    s.step++
    s.time+=DT
    score(s,[],before,true,time)
  }
  expect(p.recovery).toBeNull()
  expect(p.s).toBeGreaterThan(101)
  const landing=p.s
  step(landing-5)
  step(landing)
  expect(progress.distance).toBe(99.5)
  expect(s.score).toBe(82)
  step(landing+.5,[{type:'nearMiss'}])
  expect(progress.distance).toBe(100)
  expect(progress.combo).toBe(1)
  expect(s.score).toBe(112)
})

it('损坏和被捕截断终局步，只接收终局前的得分，不改写已冻结的比赛结果',()=>{
  for(const reason of ['broken','arrested'] as const){
    const {s,p,step,score,progress}=run()
    step(99)
    const start=s.time
    s.step++
    p.s=101
    const events:RaceEvent[]=[]
    const emit:Emit=(type,source,data)=>events.push({raceId:s.raceId,step:s.step,seq:events.length,at:0,type,source,...data})
    emit('nearMiss',PLAYER,{at:.1})
    if(reason==='broken'){
      p.durability=0
      breakBike(s,p,.25,emit,99)
    }else{
      s.pursuit.arrest=1
      arrestPlayer(s,.25,emit,99)
    }
    emit('knockdown',PLAYER,{target:100,at:.25})
    emit('nearMiss',PLAYER,{at:.8})
    const result=s.result
    score(s,events,99,false,start)
    expect(s.result).toBe(result)
    expect(result?.reason).toBe(reason)
    expect(progress.distance).toBe(99.5)
    expect(s.score).toBe(20)
  }
})

it('倒计时、主动放弃和经典竞速都不产生无尽奖励',()=>{
  const {s,step}=run()
  s.phase='countdown'
  step(100,[{type:'nearMiss'}])
  abandonRace(s,()=>{})
  step(200,[{type:'nearMiss'}])
  expect(s.score).toBe(0)
  const race=initialRace(2,configFor(42))
  race.phase='racing'
  race.riders[0].s=500
  createScoring()(race,[{type:'nearMiss',source:0,at:0,step:0,raceId:2,seq:0}],0,false,0)
  expect(race.score).toBe(0)
  expect(race.endless).toBeUndefined()
})
