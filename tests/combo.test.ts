import { expect, it } from 'vitest'
import { BIKE, configFor, initialRace, neutral, rider } from '../src/config/race'
import { applyContact, creditKnockdown, prepareActions, resolveActions } from '../src/core/actions'
import { assistDuel } from '../src/core/duel'
import { contacts, drive } from '../src/core/physics'
import { DT, motorcycle, type Difficulty, type Emit, type InputFrame, type PoliceState, type RaceEvent, type Road, type Side } from '../src/core/types'
import { InputTimeline } from '../src/input/timeline'
import { straight } from './fixtures/race'

function scene(difficulty:Difficulty='standard',options:{road?:Road;automatic?:boolean;rails?:boolean}={}) {
  const {road=straight,automatic=false,rails=false}=options
  const s=initialRace(1,{...configFor(4219,difficulty),rivals:2,transferChance:1})
  s.phase='racing'
  const [p,a,b]=s.riders
  s.riders.forEach((r,i)=>Object.assign(r,{s:300,d:[0,1.5,-4][i],speed:50}))
  const log:RaceEvent[]=[]
  const emit:Emit=(type,source,extra={})=>{
    log.push({raceId:s.raceId,step:s.step,seq:log.length,type,source,at:0,...extra})
    if(type==='crash') creditKnockdown(s,motorcycle(s,source)!,extra.at??0,emit)
  }
  function police(d:number) {
    const c:PoliceState={...rider(100+s.police.length),duty:'pursuit',s:300,d,speed:50,item:'baton',uses:5}
    s.police.push(c)
    return c
  }
  function step(actions:Record<number,InputFrame['actions']>={}) {
    s.step++
    const all=[...s.riders,...s.police]
    const before=all.map(r=>({...r}))
    const inputs:InputFrame[]=[]
    for(const r of all) inputs[r.id]={...neutral(s.step),throttle:1,actions:actions[r.id]??[]}
    if(automatic) inputs[0]=assistDuel(s,{...inputs[0],automatic:true})
    prepareActions(s,inputs,road,emit)
    const projectedD=new Map(all.map(r=>[r.id,drive(r,inputs[r.id],road)]))
    const scheduled=rails ? contacts(before,all,road,projectedD).filter(c=>c.type==='rail')
      .map(c=>({at:c.at,priority:10,run:()=>applyContact(s,c,road,emit)})) : []
    resolveActions(s,before,road,emit,scheduled)
    s.time+=DT
  }
  function wait(steps:number) {for(let i=0;i<steps;i++) step()}
  function tap(side:Side,id=0) {
    return [{side,kind:'short' as const,id:1000*s.step+id,timeMs:s.time*1000}]
  }
  const events=(type:RaceEvent['type'])=>log.filter(e=>e.type===type)
  return {s,p,a,b,police,step,wait,tap,events}
}

it.each(['right','left'] as const)('真实全油门并排时，按住 %s 依次命中三脚，前两脚留在范围，第三脚明显击退',side=>{
  const {s,p,a,b,step,events}=scene()
  const sign=side==='right'?1:-1
  a.d=1.5*sign
  b.d=-4*sign
  const timeline=new InputTimeline()
  timeline.push({type:'down',time:0,control:side,source:'pointer1'})
  timeline.push({type:'up',time:1050,source:'pointer1'})
  const responses:{lag:number;skid:number;recoil:number;gap:number;speedLoss:number}[]=[]
  const random={...s.random}
  for(let i=1;i<=90;i++) {
    const hits=p.hits
    step({0:timeline.read(i,i*1000/60,true).actions})
    if(p.hits>hits) responses.push({lag:p.s-a.s,skid:a.skid*sign,recoil:-p.skid*sign,gap:Math.abs(a.d-p.d),speedLoss:p.speed-a.speed})
  }
  expect(events('hit').map(e=>[e.step,e.combo,e.target])).toEqual([[22,1,a.id],[42,2,a.id],[62,3,a.id]])
  expect(responses[0].speedLoss).toBeLessThan(.35)
  expect(responses[1].speedLoss).toBeLessThan(1)
  expect(responses[2].speedLoss).toBeGreaterThan(4)
  expect(responses[2].lag).toBeLessThan(.6)
  expect(responses[0].skid).toBeLessThan(responses[1].skid)
  expect(responses[1].skid).toBeLessThan(responses[2].skid)
  expect(responses[0].recoil).toBeGreaterThan(0)
  expect(responses[0].recoil).toBeLessThan(responses[1].recoil)
  expect(responses[1].recoil).toBeLessThan(responses[2].recoil)
  expect(responses.every(({recoil,skid})=>recoil<skid)).toBe(true)
  expect(responses[2].gap).toBeLessThan(2.15)
  expect(p.d*sign).toBeLessThan(-.35)
  expect(a.d*sign).toBeGreaterThan(2.5)
  expect(Math.abs(a.d-p.d)).toBeGreaterThan(2.65)
  expect(p).toMatchObject({bestCombo:3,comboCount:3,comboTarget:a.id,nitro:50})
  expect(s.random).toEqual(random)
})

it.each(['player','rival','police'] as const)('%s 侧踢把反向速度叠加到双方，沿用原有命中归因与道具',role=>{
  const {s,p,a,b,police,step,wait,events}=scene()
  const source=role==='player' ? p : role==='rival' ? a : police(0)
  const target=role==='player' ? a : p
  Object.assign(source,{d:0,item:'bat',uses:4})
  Object.assign(target,{d:1.5})
  b.d=-4
  if(role==='police') a.d=-4.5
  step({[source.id]:[{id:11,kind:'long',side:'right',timeMs:0}]})
  wait(3)
  source.skid=-.4
  target.skid=-.2
  const previousHit={source:b.id,time:s.time,actionId:2}
  source.lastHit=previousHit
  step()
  const decay=Math.exp(-DT*3.8)
  expect(source.skid).toBeCloseTo(-.4*decay-4.8*.11*.36)
  expect(target.skid).toBeCloseTo(-.2*decay+4.8*.11)
  expect(source).toMatchObject({item:'bat',uses:4,lastHit:previousHit,hits:1,bestCombo:1,knockdowns:0})
  expect(target.lastHit).toMatchObject({source:source.id,actionId:11})
  expect(events('hit')).toMatchObject([{source:source.id,target:target.id,actionId:11,combo:1}])
  const from=[source.d,target.d]
  step()
  expect(source.d).toBeLessThan(from[0])
  expect(target.d).toBeGreaterThan(from[1])
  expect(events('hit')).toHaveLength(1)
})

it('已有高速横滑时只添加剩余反冲额度，踢空和出拳均不给出脚方反冲',()=>{
  for(const kind of ['long','short'] as const){
    for(const reachable of [false,true]){
      const {p,a,step,wait,events}=scene()
      a.d=reachable ? 1.5 : 3
      step({0:[{side:'right',kind,id:19,timeMs:0}]})
      wait(kind==='long'?3:2)
      p.skid=-5.78
      a.skid=5.95
      step()
      const decay=Math.exp(-DT*3.8)
      expect(p.skid).toBeCloseTo(-5.78*decay-(kind==='long'&&reachable ? 4.8*.11*.36 : 0))
      if(reachable) expect(a.skid).toBeCloseTo(kind==='long'?6:1.9*.11)
      wait(12)
      expect(events(reachable?'hit':'miss')).toHaveLength(1)
    }
  }
})

it('触控自动给油在前两脚仍能跟速，第三脚后随横向间距分离',()=>{
  const {s,p,a,step,events}=scene('standard',{automatic:true})
  const input=new InputTimeline()
  input.push({type:'down',time:0,control:'right',source:'pointer1'})
  input.push({type:'up',time:1050,source:'pointer1'})
  for(let i=1;i<=90;i++){
    step({0:input.read(i,i*1000/60,true).actions})
    if(i===22||i===42||i===62) expect(s.duel.target).toBe(a.id)
  }
  expect(events('hit').map(e=>e.combo)).toEqual([1,2,3])
  expect(a.d-p.d).toBeGreaterThan(2.65)
  expect(s.duel.target).toBeNull()
  expect(p.throttle).toBe(1)
})

it.each(['right','left'] as const)('冰面靠近 %s 侧护栏时，反冲进入真实碰撞检测且保留驾驶',rail=>{
  const road:Road={...straight,sample:s=>({...straight.sample(s),surface:'ice',grip:.43})}
  const {p,a,b,step,wait,events}=scene('standard',{road,rails:true})
  const sign=rail==='right'?1:-1
  const lane=road.sample(p.s), limit=lane.width/2+lane.shoulder-BIKE.width/2
  p.d=sign*(limit-.002)
  a.d=p.d-sign*1.5
  b.d=0
  step({0:[{id:17,side:sign===1?'left':'right',kind:'long',timeMs:0}]})
  wait(5)
  expect(events('hit')).toMatchObject([{source:p.id,target:a.id,actionId:17,step:5}])
  expect(events('contact')).toMatchObject([{source:p.id,object:'rail',severity:'light',side:rail,step:6}])
  expect(a.d*sign).toBeLessThan(limit-1.509)
  expect(p.d*sign).toBeCloseTo(limit)
  expect(p.stamina).toBe(100)
  expect(p.lastHit).toBeNull()
  expect(p.recovery).toBeNull()
  wait(5)
  expect(p.d*sign).toBeLessThan(limit)
  expect(events('knockdown')).toHaveLength(0)
})

it('切换目标或超时重算连击，保留本场最长纪录',()=>{
  const {p,b,tap,step,wait,events}=scene()
  b.d=-1.5
  step({0:tap('right')});wait(20)
  step({0:tap('right')});wait(20)
  step({0:tap('left')});wait(54)
  expect(p).toMatchObject({bestCombo:2,comboCount:0,comboTarget:null})
  step({0:tap('left')});wait(5)
  expect(events('hit').map(e=>e.combo)).toEqual([1,2,1,1])
  expect(p.bestCombo).toBe(2)
})

it('多名预警时只打断指向玩家的受击方，警摩可以被反击并转移现有次数',()=>{
  const {p,a,b,police,step,tap,wait,events}=scene()
  a.d=-1.4
  Object.assign(a,{telegraph:'right',attackTarget:p.id,item:'chain',uses:4})
  const c=police(1.4)
  Object.assign(c,{telegraph:'left',attackTarget:p.id,uses:3})
  step({0:tap('right')});wait(4)
  expect(events('counter')).toMatchObject([{source:0,target:c.id,item:'baton',success:true,value:3}])
  expect(c).toMatchObject({telegraph:null,attackTarget:null,item:null,uses:0,vendetta:{target:p.id}})
  expect(c.vendetta!.until-c.lastHit!.time).toBeCloseTo(15)
  expect(p).toMatchObject({item:'baton',uses:3})
  expect(a).toMatchObject({telegraph:'right',attackTarget:p.id,item:'chain',uses:4})
  a.attackTarget=b.id
  wait(19)
  step({0:tap('left')});wait(5)
  expect(events('hit')).toHaveLength(2)
  expect(events('counter')).toHaveLength(1)
  expect(a).toMatchObject({telegraph:'right',attackTarget:b.id,item:'chain',uses:4})
})

it('打断空手预警不消耗转移随机数，原有装备按真实启动消耗',()=>{
  const {s,p,a,tap,step,wait,events}=scene()
  const random={...s.random}
  Object.assign(p,{item:'chain',uses:3})
  Object.assign(a,{activeRival:false,item:null,telegraph:'left',attackTarget:0})
  step({0:tap('right')});wait(6)
  expect(events('counter')).toMatchObject([{source:0,target:a.id,success:false,item:null}])
  expect(a).toMatchObject({telegraph:null,attackTarget:null})
  expect(p).toMatchObject({item:'chain',uses:2})
  expect(s.random).toEqual(random)
})

it('警摩不会误中更近的另一辆警摩，动作和目标提示共用限制',()=>{
  const {p,a,b,police,step,tap,wait,events}=scene()
  a.d=-3
  b.d=-5
  p.d=2.1
  const c=police(0), other=police(1.05)
  step({[c.id]:tap('right',c.id)})
  expect(c.targets.right).toBe(p.id)
  wait(9)
  expect(events('hit')).toMatchObject([{source:c.id,target:p.id,item:'baton'}])
  expect(other.stamina).toBe(100)
  expect(c.uses).toBe(4)
})

it('同一时刻两侧攻击共用受击保护，每档难度保持同一判定时序',()=>{
  const damage:number[]=[]
  for(const level of ['casual','standard','challenge'] as const) {
    const {p,a,b,step,wait,tap,events}=scene(level)
    b.d=-1.5
    step({1:tap('left',a.id),2:tap('right',b.id)});wait(19)
    expect(events('hit')).toMatchObject([{source:a.id,target:0,step:4}])
    expect(p.hitCooldown).toBeGreaterThan(0)
    damage.push(100-p.stamina)
    step({2:tap('right',b.id)});wait(4)
    expect(events('hit')).toHaveLength(2)
  }
  expect(damage[0]).toBeLessThan(damage[1])
  expect(damage[1]).toBeLessThan(damage[2])
})

it('对手能与其他车手互斗，直接受击者记住来源，来源退赛即放弃追击',()=>{
  const {p,a,b,step,tap,wait,events}=scene()
  p.d=-4
  a.d=0
  b.d=1.5
  step({1:tap('right',a.id)});wait(5)
  expect(events('hit')).toMatchObject([{source:a.id,target:b.id}])
  expect(b.vendetta?.target).toBe(a.id)
  expect(b.stamina).toBeGreaterThan(90)
  a.retired='broken'
  step()
  expect(b.vendetta).toBeNull()
})

it.each([['champion',6,10,15],['grudge',10,15,25]] as const)('性格 %s 区分首击与连击，击倒从重新上车起算且到期清理', (personality,first,combo,after)=>{
  const {s,p,a,step,tap,wait,events}=scene()
  a.personality=personality
  step({0:tap('right')});wait(4)
  expect(a.vendetta!.until-a.lastHit!.time).toBeCloseTo(first)
  wait(16)
  step({0:tap('right')});wait(4)
  expect(a.vendetta!.until-a.lastHit!.time).toBeCloseTo(combo)
  wait(16)
  a.stamina=1
  step({0:tap('right')});wait(4)
  expect(events('knockdown')).toMatchObject([{source:p.id,target:a.id}])
  expect(a.vendetta).toEqual({target:p.id,until:0,afterRecovery:after})
  for(let i=0;i<240 && a.recovery;i++) step()
  expect(a.recovery).toBeNull()
  expect(a.vendetta!.until-(s.time-DT)).toBeCloseTo(after)
  expect(a.vendetta!.afterRecovery).toBeUndefined()
  s.time=a.vendetta!.until
  step()
  expect(a.vendetta).toBeNull()
})
