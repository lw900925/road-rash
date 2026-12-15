import { expect, it } from 'vitest'
import { Session } from '../src/app/session'
import { configFor, initialRace, neutral } from '../src/config/race'
import { applyContact, prepareActions, resolveActions } from '../src/core/actions'
import { Engine } from '../src/core/engine'
import { createRoad } from '../src/core/road'
import { InputTimeline } from '../src/input/timeline'
import { DT, type ActionIntent, type Contact, type Emit, type RaceEvent, type RiderState } from '../src/core/types'

const road=createRoad()
const tap:ActionIntent={id:1,kind:'short',side:'right',timeMs:100}
const hold:ActionIntent={id:2,kind:'long',side:'left',timeMs:200}
const impact:Contact={a:0,b:1000,type:'traffic',at:.1,side:'right',normalSpeed:50,relativeSpeed:50}

function sample() {
  const s=initialRace(1,{...configFor(42),rivals:2})
  s.phase='racing'
  const [p,a,b]=s.riders
  for (const [i,r] of s.riders.entries()) Object.assign(r,{s:300,d:[0,1.3,-1.3][i],speed:40})
  const events:RaceEvent[]=[]
  const emit:Emit=(type,source,extra)=>events.push({raceId:1,step:s.step,seq:events.length,type,source,at:0,...extra})
  function step(intents:ActionIntent[]=[],move?:()=>void,scheduled:Parameters<typeof resolveActions>[4]=[]) {
    s.step++
    const before=structuredClone(s.riders)
    prepareActions(s,[{...neutral(s.step),actions:intents}],road,emit)
    move?.()
    resolveActions(s,before,road,emit,scheduled)
    s.time+=DT
  }
  function wait(n:number) {for (let i=0;i<n;i++) step()}
  const ofType=(type:RaceEvent['type'])=>events.filter(e=>e.type===type)
  return {s,p,a,b,events,emit,step,wait,ofType}
}

it('左右提示与实际命中一致，一次只命中一个对象，奖励不溢出',()=>{
  const {p,a,b,step,wait,ofType}=sample()
  p.nitro=99
  step()
  expect(p.targets).toEqual({left:b.id,right:a.id})
  step([tap])
  expect(p.action?.phase).toBe('windup')
  wait(3)
  expect(p.action?.phase).toBe('active')
  expect(ofType('hit')[0].at).toBeCloseTo(.6)
  expect(p.targets.right).toBeNull()
  wait(12)
  expect(ofType('hit').map(e=>e.target)).toEqual([a.id])
  expect(a.stamina).toBeLessThan(100)
  expect(b.stamina).toBe(100)
  expect(p.nitro).toBe(100)
  step([hold])
  wait(28)
  expect(ofType('hit').map(e=>e.target)).toEqual([a.id,b.id])
  expect(ofType('miss')).toHaveLength(0)
  expect(p.hits).toBe(2)
  expect(b.skid).toBeLessThan(0)
})

it('提前按住，第一脚落空，第二脚对手进入范围可命中，松开不追踢',()=>{
  const {a,step,ofType}=sample()
  const t=new InputTimeline()
  t.push({type:'down',time:0,source:'p2',control:'right'})
  t.push({type:'up',time:900,source:'p2'})
  a.s=307.5
  for(let n=1;n<=100;n++){
    step(t.read(n,n*1000/60).actions,()=>{a.s-=10*DT})
  }
  expect(ofType('action').map(e=>[e.step,e.actionId,e.kind])).toEqual([[18,1,'long'],[38,2,'long']])
  expect(ofType('miss').map(e=>e.actionId)).toEqual([1])
  expect(ofType('hit').map(e=>[e.actionId,e.target])).toEqual([[2,a.id]])
})

it('另一侧正在收招时，后续自动侧踢不进入缓存',()=>{
  const {step,wait,ofType,p}=sample()
  step([tap]);wait(9)
  step([{...hold,repeat:true}])
  expect(p.queued).toBeNull()
  wait(36)
  expect(ofType('action')).toHaveLength(1)
})

it('持续按住三秒完整执行九次，玩家缩短收腿但对手仍用原时长',()=>{
  const {s,p,a,b,step,ofType,emit}=sample()
  a.d=4
  b.d=-4
  const t=new InputTimeline()
  t.push({type:'down',time:0,source:'KeyJ',control:'left'})
  t.push({type:'up',time:3000,source:'KeyJ'})
  for(let n=1;n<=220;n++){
    step(t.read(n,n*1000/60).actions)
    if(n===18)expect(p.action?.duration).toBe(.30)
  }
  expect(ofType('action').map(e=>e.step)).toEqual([18,38,58,78,98,118,138,158,178])
  expect(ofType('miss').map(e=>e.actionId)).toEqual([1,2,3,4,5,6,7,8,9])
  expect(p.action).toBeNull()
  prepareActions(s,[neutral(),{...neutral(),actions:[hold]}],road,emit)
  expect(a.action?.duration).toBe(.38)
})

it('同侧多目标先比较距离，再比较编号',()=>{
  for (const [d,target] of [[1,2],[1.3,1],[1.6,1]]) {
    const {p,b,step,wait,ofType}=sample()
    b.d=d
    step([tap])
    expect(p.targets.right).toBe(target)
    wait(18)
    expect(ofType('hit').map(e=>e.target)).toEqual([target])
  }
})

it('高度、侧向、纵向、方向、保护与完赛状态均限制提示和命中',()=>{
  for (const invalid of [{h:.851},{d:2.151},{d:.54},{s:301.501},{d:-1.2},{protection:2},{finishTime:1}]) {
    const {p,a,step,wait,ofType}=sample()
    Object.assign(a,invalid)
    step([tap])
    expect(p.targets.right).toBeNull()
    wait(18)
    expect(ofType('miss')).toHaveLength(1)
    expect(ofType('hit')).toHaveLength(0)
    expect(a.stamina).toBe(100)
  }
})

it('动作有效段按相邻位置扫掠，越过准备阶段前的接触不会补判',()=>{
  const {a,step,wait,ofType}=sample()
  a.s=297
  step([tap]);wait(3)
  step([],()=>{a.s=303})
  expect(ofType('hit')).toHaveLength(1)
  expect(ofType('hit')[0].at).toBeCloseTo(.25)
  const early=sample()
  early.a.s=298
  early.step([tap]);early.wait(2)
  early.step([],()=>{early.a.s=305})
  early.wait(12)
  expect(early.ofType('miss')).toHaveLength(1)
})

it('激烈连按只缓存收招最后 100 毫秒内最早的意图',()=>{
  const {p,step,wait,ofType}=sample()
  step([hold,tap])
  expect(p.action?.id).toBe(tap.id)
  step([hold]);wait(8)
  expect(p.queued).toBeNull()
  step([{...tap,id:3,timeMs:201},hold])
  expect(p.queued?.id).toBe(hold.id)
  step([{...tap,id:4,timeMs:250}])
  wait(45)
  expect(ofType('action').map(e=>e.actionId)).toEqual([tap.id,hold.id])
  expect(p.queued).toBeNull()
  expect(p.action).toBeNull()
})

it('在同一模拟步内先发生的事故取消命中，命中早于事故时保留已结算结果',()=>{
  for (const [at,hits] of [[.2,0],[.6,1],[.9,1]]) {
    const {s,p,step,wait,emit}=sample()
    step([tap]);wait(2)
    step([],undefined,[{at,run:()=>applyContact(s,{...impact,at},road,emit)}])
    expect(p.hits).toBe(hits)
    expect(p.recovery?.phase).toBe('roll')
    expect(p.action).toBeNull()
  }
})

it('更早冲线时停止后续互动和事故，较早的对手终点会令候选失效',()=>{
  const game=sample()
  game.step([tap]);game.wait(2)
  game.step([],undefined,[
    {at:.9,run:()=>applyContact(game.s,impact,road,game.emit)},
    {at:.3,run:()=>{game.p.finishTime=.1}}
  ])
  expect(game.p.hits).toBe(0)
  expect(game.p.recovery).toBeNull()
  const second=sample()
  second.b.d=1.7
  second.step([tap]);second.wait(2)
  second.step([],undefined,[{at:.1,run:()=>{second.a.finishTime=.1}}])
  expect(second.ofType('hit')[0].target).toBe(second.b.id)
})

it('擦边保留控制，中度侧滑扣减体力并在一秒内恢复，体力耗尽分离人车',()=>{
  const {s,p,a,step,wait,emit}=sample()
  applyContact(s,{...impact,type:'rail',b:-1,normalSpeed:1.1},road,emit)
  expect(p.stun).toBe(0)
  expect(p.speed).toBeGreaterThan(38)
  expect(p.skid).toBeLessThan(0)
  applyContact(s,{...impact,type:'rider',b:1,normalSpeed:7,relativeSpeed:9},road,emit)
  expect(p.stun).toBeGreaterThan(.5)
  expect(a.skid).toBeGreaterThan(0)
  expect(p.stamina).toBeLessThan(100)
  expect(p.durability).toBeLessThan(100)
  wait(60)
  expect(p.stun).toBe(0)
  a.stamina=1
  step([tap]);wait(5)
  expect(a.recovery?.phase).toBe('roll')
})

function verifyReturn(start:Partial<RiderState>,blocked=false) {
  const {s,p,events,step,wait,emit}=sample()
  Object.assign(p,start)
  if (blocked) {
    s.traffic.push({kind:'pickup',color:0,id:1001,s:p.s+4,d:0,h:0,yaw:0,speed:0,length:50,width:30,height:2})
  }
  const from=p.s
  applyContact(s,impact,road,emit)
  expect(p.recovery?.phase).toBe('roll')
  let maxGap=0
  while (p.recovery && s.step<240) {
    const {person,bike}=p.recovery
    maxGap=Math.max(maxGap, Math.abs(person.s-bike.s))
    for (const pos of [person,bike]) {
      const sample=road.sample(pos.s)
      expect(Math.abs(pos.d)).toBeLessThanOrEqual(sample.width/2+sample.shoulder)
      expect(pos.s).toBeLessThan(road.length)
    }
    step([tap])
  }
  expect(s.time).toBeGreaterThanOrEqual(2.5)
  expect(s.time).toBeLessThanOrEqual(4)
  expect(p.recovery).toBeNull()
  expect(p.stamina).toBeGreaterThanOrEqual(60)
  expect(p.protection).toBe(2)
  expect(p.finishTime).toBeNull()
  expect(events.map(e=>e.type)).toEqual(['contact','crash','rise','run','mount','recover'])
  if (blocked || from>7990 || !road.sample(from).safe) expect(p.s).toBeLessThanOrEqual(from)
  else expect(maxGap).toBeGreaterThan(6)
  applyContact(s,impact,road,emit)
  wait(120)
  expect(p.protection).toBe(0)
  expect(p.crashes).toBe(1)
  expect(p.action).toBeNull()
}

it('直路、连续弯、护栏、坡顶、终点前与道路完全被堵时仍可在时限内上车',()=>{
  verifyReturn({s:300})
  verifyReturn({s:3150,d:-3})
  verifyReturn({s:1499,d:8.1})
  verifyReturn({s:5080,h:.8})
  verifyReturn({s:8000.3})
  verifyReturn({s:3050},true)
})

it('跑回途中暂停 30 秒，恢复后继续同一阶段，事件不重放',()=>{
  const session=new Session(new Engine(configFor(1),(s,input,emit)=>{
    s.phase='racing'
    prepareActions(s,[input],road,emit)
    if (s.step===1) applyContact(s,impact,road,emit)
  }))
  for (let frame=0;frame<=90;frame++) session.frame(frame*1000/60,neutral)
  const before=session.current.riders[0].recovery!
  expect(before.phase).toBe('run')
  session.freeze()
  expect(session.frame(31500,neutral)).toEqual([])
  session.resume()
  session.frame(31501,neutral)
  expect(session.current.riders[0].recovery).toEqual(before)
  expect(session.frame(31518,neutral)).toEqual([])
  expect(session.current.riders[0].recovery?.elapsed).toBeCloseTo(before.elapsed+DT)
})

it('跑回路线临时出现车辆时做局部绕行，封路时归位不能增加里程',()=>{
  const {s,p,wait,emit}=sample()
  const from=p.s
  applyContact(s,impact,road,emit)
  wait(66)
  const trip=p.recovery!
  expect(trip.phase).toBe('run')
  const truck={kind:'pickup' as const,color:0,id:1001,s:trip.person.s+4,d:0,h:0,yaw:0,speed:0,length:4,width:1.8,height:2}
  s.traffic.push(truck)
  wait(18)
  expect(Math.abs(trip.person.d)).toBeGreaterThan(1)
  truck.width=30
  truck.length=50
  wait(156)
  expect(p.recovery).toBeNull()
  expect(p.s).toBeLessThanOrEqual(from)
})

it('体力归零可恢复，保护中不允许主动累积互动奖励',()=>{
  const {p,step,wait,ofType}=sample()
  p.stamina=0
  step([tap])
  expect(p.recovery?.phase).toBe('roll')
  wait(230)
  expect(p.stamina).toBe(60)
  step([tap])
  expect(ofType('action')).toHaveLength(0)
  expect(p.hits).toBe(0)
})
