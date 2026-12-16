import { expect, it } from 'vitest'
import { configFor, initialRace, rider } from '../src/config/race'
import { resolveActions } from '../src/core/actions'
import { abandonRace, arrestPlayer, rankAndFinish } from '../src/core/modes/race'
import { advanceRecovery, applyContact } from '../src/core/recovery'
import { DT, type Contact, type Difficulty, type Emit, type RaceEvent, type Scheduled } from '../src/core/types'
import { straight } from './fixtures/race'

function race(difficulty:Difficulty='standard') {
  const s=initialRace(13,{...configFor(4219,difficulty),rivals:3})
  s.phase='racing'
  s.time=157
  for (const [i,r] of s.riders.entries()) Object.assign(r,{s:4500-i*20,d:1,speed:39})
  const events:RaceEvent[]=[]
  const emit:Emit=(type,source,extra)=>events.push({type,source,raceId:s.raceId,step:s.step,seq:events.length,at:0,...extra})
  return {s,p:s.riders[0],events,emit}
}

function contact(a:number,normalSpeed:number,at=.25):Contact {
  return {type:'traffic',a,b:1002,side:'left',normalSpeed,relativeSpeed:normalSpeed,at}
}

function crossing(a:number,at:number):Contact {
  return {...contact(a,0,at),type:'finish',b:-1}
}

it('同一碰撞按方向、对象和失稳程度分级，三档只改变耐久代价',()=>{
  for (const [difficulty,medium,severe] of [
    ['casual',6,19], ['standard',8,25], ['challenge',10,30]
  ] as const) {
    for (const [level,normalSpeed,loss] of [
      ['light',.2,0], ['medium',7,medium], ['severe',20,severe]
    ] as const) {
      const {s,p,events,emit}=race(difficulty)
      applyContact(s,{...contact(0,normalSpeed),relativeSpeed:64},straight,emit)
      expect(events[0]).toMatchObject({type:'contact',object:'traffic',target:1002,severity:level})
      expect(p.durability).toBe(100-loss)
      expect(s.result).toBeNull()
    }
  }
  const {s,p,events,emit}=race()
  applyContact(s,contact(0,5),straight,emit)
  applyContact(s,{...contact(0,5),type:'rail',b:-1},straight,emit)
  expect(p.stun).toBeGreaterThan(0)
  applyContact(s,contact(0,5),straight,emit)
  expect(events.filter(e=>e.type==='contact').map(e=>e.severity)).toEqual(['light','medium','medium'])
})

it('严重碰撞和体力耗尽都能跑回车旁，恢复和保护期不回填耐久',()=>{
  for (const [speed,cost] of [[25,25],[7,8]]) {
    const {s,p,emit}=race()
    p.stamina=1
    applyContact(s,contact(0,speed),straight,emit)
    expect(p.recovery?.phase).toBe('roll')
    expect(p.stamina).toBe(0)
    for(let i=0;i<240 && p.recovery;i++) advanceRecovery(s,p,straight,emit)
    expect(p).toMatchObject({recovery:null,stamina:60,protection:2,durability:100-cost,retired:null})
    applyContact(s,contact(0,40),straight,emit)
    expect(p.durability).toBe(100-cost)
    expect(s.result).toBeNull()
  }
})

it('体力和耐久同时耗尽只结算损坏，不启动摔车或二次结算',()=>{
  const {s,p,emit,events}=race()
  Object.assign(p,{durability:8,stamina:1,s:4501,hits:7,nearMisses:2,knockdowns:3})
  s.pursuit.maxStars=2
  applyContact(s,contact(0,7),straight,emit,4500)
  const result=s.result
  expect(result).toMatchObject({reason:'broken',rank:null,time:157+DT*.25,distance:4500.25,
    hits:7,nearMisses:2,knockdowns:3,maxStars:2,retirements:[{id:0,reason:'broken'}]})
  expect(p).toMatchObject({rank:0,durability:0,stamina:0,recovery:null,retired:'broken'})
  advanceRecovery(s,p,straight,emit)
  rankAndFinish(s,[crossing(0,.7)],emit)
  applyContact(s,contact(0,30),straight,emit)
  s.pursuit.arrest=1
  arrestPlayer(s,.9,emit)
  abandonRace(s,emit)
  expect(s.result).toBe(result)
  expect(events.map(e=>e.type)).toEqual(['contact','broken'])
})

it('退赛车手单列，已冲线名次锁定，之后的碰撞和新冲线均无效',()=>{
  const {s,p,emit,events}=race()
  const leader=s.riders[1], broken=s.riders[3]
  leader.s=8001
  broken.s=7100
  broken.durability=25
  rankAndFinish(s,[crossing(1,.1)],emit)
  applyContact(s,contact(1,40),straight,emit)
  applyContact(s,contact(3,22),straight,emit)
  expect(leader).toMatchObject({finishTime:157+DT*.1,rank:1,durability:100})
  expect(s.time).toBe(157)
  expect(s.result).toBeNull()
  expect(p.rank).toBe(2)
  expect(broken).toMatchObject({rank:0,retired:'broken',recovery:null})
  applyContact(s,contact(3,8),straight,emit)
  rankAndFinish(s,[crossing(3,.3),crossing(0,.7)],emit)
  expect(s.result).toMatchObject({rank:2,reason:'finish',retirements:[{id:3,reason:'broken'}]})
  expect(events.map(e=>[e.type,e.source])).toEqual([['finish',1],['contact',3],['broken',3],['finish',0]])
  expect(Object.isFrozen(s.result)).toBe(true)
  expect(Object.isFrozen(s.result!.retirements)).toBe(true)
  expect(Object.isFrozen(s.result!.retirements[0])).toBe(true)
})

it('同一碰撞双方都损坏，正式结果同时列出两名退赛车手',()=>{
  const {s,p,emit}=race()
  p.durability=s.riders[2].durability=8
  applyContact(s,{...contact(0,7),type:'rider',b:2},straight,emit)
  expect(s.result?.retirements).toEqual([{id:0,reason:'broken'},{id:2,reason:'broken'}])
  expect(s.riders.map(r=>r.rank)).toEqual([0,1,0,2])
})

it('警摩可碰撞、摔车和恢复，不参与排名和退赛',()=>{
  const {s,p,emit}=race()
  s.police.push({...rider(100),s:p.s,d:p.d+1,speed:41,duty:'pursuit',style:'police',durability:1})
  const police=s.police[0]
  applyContact(s,{...contact(0,30),type:'rider',b:100},straight,emit)
  expect(p.recovery).toBeTruthy()
  expect(police.recovery).toBeTruthy()
  for (let i=0;i<240;i++) {
    advanceRecovery(s,p,straight,emit)
    advanceRecovery(s,police,straight,emit)
  }
  expect(police).toMatchObject({retired:null,recovery:null,protection:2})
  rankAndFinish(s,[crossing(100,.1),crossing(0,.3)],emit)
  expect(s.result).toMatchObject({rank:1,retirements:[]})
})

it('进度未满、保护和失稳会取消被捕候选，进度达标后只结算一次',()=>{
  const {s,p,emit,events}=race()
  p.speed=2
  s.pursuit.arrest=1
  arrestPlayer(s,0,emit)
  expect(s.result).toBeNull()
  s.police.push({...rider(100),s:p.s,d:p.d+1,duty:'leaving',style:'police'})
  arrestPlayer(s,.1,emit)
  expect(s.result).toBeNull()
  s.police[0].duty='pursuit'
  for (const [progress,protection,stun] of [[.999,0,0],[1,.3,0],[1,0,.1]]) {
    s.pursuit.arrest=progress
    p.protection=protection
    p.stun=stun
    arrestPlayer(s,.1,emit)
    expect(s.result).toBeNull()
  }
  p.stun=0
  arrestPlayer(s,.6,emit,p.s-.05)
  arrestPlayer(s,.9,emit)
  expect(events.map(e=>e.type)).toEqual(['arrested'])
  expect(s.result).toMatchObject({reason:'arrested',rank:null,time:157+DT*.6,distance:4499.98})
})

it('按步内时刻决定唯一终局，完全同刻按损坏、被捕、有效冲线依次判定',()=>{
  // 使用真实动作调度入口；同刻候选顺序与主模拟相同。
  for (const [damage,arrest,finish,expected] of [
    [.1,.5,.8,'broken'], [.5,.1,.8,'arrested'], [.8,.5,.1,'finish'],
    [.3,.3,.3,'broken'], [.8,.3,.3,'arrested'], [.3,.8,.3,'broken']
  ] as const) {
    const {s,p,emit,events}=race()
    p.s=8000.01
    p.speed=2
    p.durability=8
    s.police.push({...rider(100),s:p.s,d:p.d+1,duty:'pursuit',style:'police'})
    s.pursuit.arrest=1
    const queue:Scheduled[]=[
      {at:damage,priority:10,run:()=>applyContact(s,contact(0,7,damage),straight,emit,7999.99)},
      {at:arrest,priority:30,run:()=>arrestPlayer(s,arrest,emit,7999.99)},
      {at:finish,priority:40,run:()=>rankAndFinish(s,[crossing(0,finish)],emit)}
    ]
    resolveActions(s,structuredClone([...s.riders,...s.police]),straight,emit,queue)
    expect(s.result?.reason).toBe(expected)
    expect(s.result?.time).toBeCloseTo(157+DT*Math.min(damage,arrest,finish),10)
    expect(events.filter(e=>['broken','arrested','finish'].includes(e.type)).map(e=>e.type)).toEqual([expected])
  }
})

it('同刻严重事故使分离车辆失去冲线与被捕资格',()=>{
  const {s,p,emit}=race()
  p.s=8000.1
  s.pursuit.arrest=1
  applyContact(s,contact(0,40,.5),straight,emit)
  arrestPlayer(s,.5,emit)
  rankAndFinish(s,[crossing(0,.5)],emit)
  expect(p.recovery?.phase).toBe('roll')
  expect(s.result).toBeNull()
})
