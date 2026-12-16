import { expect, it } from 'vitest'
import { configFor, initialRace, neutral, rider } from '../src/config/race'
import { createSupplies, creditKnockdown, prepareActions, resolveActions } from '../src/core/actions'
import { FIRST_BEND_END, createRoad } from '../src/core/road'
import { InputTimeline } from '../src/input/timeline'
import { DT, motorcycle, type ActionIntent, type Emit, type Item, type PoliceState, type RaceEvent, type Scheduled } from '../src/core/types'

const road=createRoad()
const tap:ActionIntent={id:1,kind:'short',side:'right',timeMs:0}
const items:Item[]=['bat','baton','chain']

function scene(transferChance=.5,seed=42) {
  const s=initialRace(1,{...configFor(seed),rivals:1,transferChance})
  s.phase='racing'
  const [p,r]=s.riders
  Object.assign(p,{s:100,d:0,speed:45})
  Object.assign(r,{s:100,d:1.4,speed:45,activeRival:true,style:'aggressive'})
  const log:RaceEvent[]=[]
  const emit:Emit=(type,source,data={})=>{
    log.push({type,source,raceId:s.raceId,step:s.step,seq:log.length,at:0,...data})
    if(type==='crash') creditKnockdown(s,motorcycle(s,source)!,data.at??0,emit)
  }
  const collect=createSupplies(road)
  function step(actions:ActionIntent[]=[],move?:()=>void,extra:Scheduled[]=[],reply:ActionIntent[]=[]) {
    s.step++
    const before=[...s.riders,...s.police].map(v=>({...v}))
    prepareActions(s,[{...neutral(),actions},{...neutral(),actions:reply}],road,emit)
    move?.()
    resolveActions(s,before,road,emit,[...extra,...collect(s,before,emit)])
    s.time+=DT
  }
  const wait=(steps:number)=>{for(let i=0;i<steps;i++) step()}
  const events=(type:RaceEvent['type'])=>log.filter(e=>e.type===type)
  function pickup(item:Item) {
    s.supplies.push({id:30000+s.step,item,s:p.s+.5,d:p.d})
    step([],()=>{p.s++})
  }
  return {s,p,r,step,wait,events,emit,pickup}
}

it('赛08 补给按通过时刻、车手编号唯一分配，候选执行前重新检查驾驶状态',()=>{
  for(const [advance,stun,winner] of [[1,false,0],[2,false,1],[2,true,0]] as const) {
    const {s,p,r,step,events}=scene()
    r.d=.6
    s.supplies.push({id:34000,item:'chain',s:100.5,d:.3})
    step([],()=>{p.s++;r.s+=advance},stun?[{at:.25,priority:10,run:()=>{r.stun=.5}}]:[])
    expect(events('pickup')).toMatchObject([{source:winner,target:34000,item:'chain',value:5,at:winner ? .25 : .5}])
    expect(s.riders[winner].uses).toBe(5)
    expect(s.riders[1-winner].item).toBeNull()
    expect(s.supplies).toHaveLength(0)
  }
})

it('同种补满、异种替换，进行中的动作和落空事件保留原道具',()=>{
  const {p,r,events,step,wait,pickup}=scene()
  r.d=4
  pickup('bat')
  step([tap])
  expect(p.uses).toBe(4)
  pickup('bat')
  expect(p.uses).toBe(5)
  pickup('baton')
  expect(p).toMatchObject({item:'baton',uses:5,action:{item:'bat'}})
  wait(26)
  expect(events('miss')).toMatchObject([{item:'bat'}])
  step([tap])
  expect(p).toMatchObject({item:'baton',uses:4,action:{item:'baton'}})
})

it.each(items)('键盘和触屏真实拾取 %s 后，短按才消耗，取消和三秒九脚不消耗',item=>{
  for(const side of ['left','right'] as const) for(const source of ['KeyJ','pointer7']){
    const {p,r,pickup,step,events}=scene()
    r.d=5
    pickup(item)
    const input=new InputTimeline()
    input.push({type:'down',time:0,source,control:side})
    input.push({type:'up',time:95,source})
    input.push({type:'down',time:145,source,control:side})
    input.push({type:'cancel',time:210,source})
    input.push({type:'down',time:500,source,control:side})
    input.push({type:'up',time:3500,source})
    for(let i=1;i<=240;i++) step(input.read(i,i*1000/60).actions)
    const actions=events('action')
    expect(actions).toHaveLength(10)
    expect(actions[0]).toMatchObject({side,kind:'short',item})
    expect(actions.slice(1).every(e=>e.kind==='long' && e.side===side && !e.item)).toBe(true)
    expect(p).toMatchObject({item,uses:4})
  }
})

it('最后一次启动后空手，忙碌时忽略的意图不扣次数，收招缓存只在启动时扣一次',()=>{
  const {p,r,pickup,step,wait,events}=scene()
  r.d=-4
  pickup('chain')
  for(let i=0;i<3;i++) {
    step([{...tap,id:i+1}])
    step([{...tap,id:99}])
    wait(20)
  }
  expect(p.uses).toBe(2)
  step([{...tap,id:4}])
  wait(14)
  step([{...tap,id:5}])
  expect(p.uses).toBe(1)
  expect(p.queued?.id).toBe(5)
  wait(5)
  expect(p).toMatchObject({uses:0,item:null,action:{id:5,item:'chain'}})
  wait(24)
  step([{...tap,id:6}])
  expect(events('action').map(e=>e.item)).toEqual([...Array(5).fill('chain'),null])
  expect(events('miss')).toHaveLength(5)
  expect(p.uses).toBe(0)
})

it('铁链提示与实际范围相符，长按仍按原侧踢范围，命中位置取步内插值',()=>{
  for(const kind of ['short','long'] as const){
    const {p,r,step,wait,events}=scene()
    Object.assign(p,{item:'chain',uses:1})
    r.d=2.6
    step()
    expect(p.targets.right).toBe(r.id)
    step([{...tap,kind}])
    expect(p.targets.right).toBe(kind==='short'?r.id:null)
    wait(3)
    step([],()=>{p.s++;r.s++})
    wait(20)
    if(kind==='short') {
      const [hit]=events('hit')
      expect(hit.item).toBe('chain')
      expect(hit.point?.s).toBeCloseTo(100.8)
      expect(hit.point?.d).toBeCloseTo(2.37)
      expect(p.nitro).toBe(50)
    } else expect(events('hit')).toHaveLength(0)
  }
})

it('反击仅在预警或准备期间判定一次，转移保留余量，随机序列独立',()=>{
  function run(chance:number,seed=42){
    const {s,p,r,step,wait,events}=scene(chance,seed)
    Object.assign(p,{item:'baton',uses:2,warning:'right'})
    Object.assign(r,{item:'bat',uses:3,telegraph:'left',attackTarget:p.id})
    const random={...s.random}
    step([tap]);wait(28)
    const counters=events('counter')
    expect(counters).toHaveLength(1)
    expect(counters[0]).toMatchObject({item:'bat',side:'right',source:0,target:r.id,value:3})
    expect(events('pickup')).toHaveLength(0)
    expect(r).toMatchObject({telegraph:null,attackTarget:null})
    expect(s.random.transfer).not.toBe(random.transfer)
    expect({...s.random,transfer:random.transfer}).toEqual(random)
    if(counters[0].success) {
      expect(p).toMatchObject({item:'bat',uses:3})
      expect(r).toMatchObject({item:null,uses:0})
    } else {
      expect(p).toMatchObject({item:'baton',uses:1})
      expect(r).toMatchObject({item:'bat',uses:3})
    }
    return counters[0].success
  }
  expect(run(0)).toBe(false)
  expect(run(1)).toBe(true)
  expect(run(.5)).toBe(run(.5))
  expect(new Set([42,4219,12345,90210].map(seed=>run(.5,seed)))).toEqual(new Set([true,false]))
})

it('反击的有效边界按步内时刻判定，已耗尽的持有者不可转移',()=>{
  for(const [item,uses,interrupted,transferred] of [
    ['bat',3,true,true],['baton',3,false,false],['bat',1,true,false]
  ] as const){
    const {r,p,step,wait,events}=scene(1)
    Object.assign(r,{telegraph:'left',attackTarget:p.id,item,uses})
    step([tap],undefined,[],[{...tap,id:3,side:'left'}])
    wait(9)
    expect(events('counter')).toHaveLength(interrupted?1:0)
    if(interrupted) {
      const remaining=transferred ? {item,uses:uses-1} : {item:null,uses:0}
      expect(events('counter')[0]).toMatchObject({item:remaining.item,success:transferred,value:remaining.uses})
      expect(p).toMatchObject(remaining)
      expect(r.action).toBeNull()
      expect(events('hit')).toHaveLength(1)
    }
  }
})

it('无预警、反向预警、退赛或保护时不判反击，腾空、越线、失控者不拾取',()=>{
  for(const patch of [{telegraph:null},{telegraph:'right'},{retired:'broken'},{protection:2}]) {
    const {r,step,wait,events}=scene(1)
    Object.assign(r,{item:'baton',uses:3,telegraph:'left'},patch)
    step([tap]);wait(18)
    expect(events('counter')).toHaveLength(0)
  }
  for(const patch of [{h:1},{finishTime:1},{retired:'broken'},{stun:.6},{protection:2}]){
    const {p,pickup,events}=scene()
    Object.assign(p,patch)
    pickup('chain')
    expect(events('pickup')).toHaveLength(0)
  }
})

it('警摩可被选为目标但不拾取，触发一次击倒后不重复计入',()=>{
  const {s,r,p,step,wait,events,emit}=scene()
  r.d=-5
  const police:PoliceState={...rider(105),s:100,d:1.5,style:'police',duty:'pursuit',stamina:1}
  s.police.push(police)
  s.supplies.push({id:20100,s:100.5,d:1.5,item:'chain'})
  step([tap],()=>{police.s++})
  expect(p.targets.right).toBe(105)
  wait(6)
  expect(events('pickup')).toHaveLength(0)
  expect(events('crash')).toHaveLength(1)
  creditKnockdown(s,police,0,emit)
  expect(events('knockdown')).toMatchObject([{source:0,target:105,actionId:tap.id}])
  expect(p.knockdowns).toBe(1)
  expect(p.policeKnockdowns).toBe(1)
})

it('击倒只归给两秒内最后一次失稳来源，事故超时或重新稳定后不计',()=>{
  for(const [age,count] of [[2,1],[2.001,0]]){
    const {s,p,r,emit}=scene()
    r.lastHit={source:0,time:0,actionId:10}
    s.time=age
    creditKnockdown(s,r,0,emit)
    creditKnockdown(s,r,0,emit)
    expect(p.knockdowns).toBe(count)
  }
  const {s,p,r,wait,emit}=scene()
  r.lastHit={source:0,time:0,actionId:10}
  wait(1)
  creditKnockdown(s,r,0,emit)
  expect(p.knockdowns).toBe(0)
})

it('固定种子生成可复现，远处进入视野，盲弯、坡顶、密集车流和恢复区不放补给',()=>{
  function run(seed:number){
    const {s,p,r,step}=scene(.5,seed)
    const seen=new Map<number,number[]>()
    for(let n=0;n<780;n++){
      step([],()=>{p.s+=10;r.s+=10})
      for(const drop of s.supplies) {
        if(seen.has(drop.id)) continue
        expect(drop.s-p.s).toBeGreaterThanOrEqual(500)
        expect(drop.s).toBeGreaterThan(FIRST_BEND_END)
        for(let i=-100;i<=40;i+=10) expect(road.sample(drop.s+i).safe).toBe(true)
        seen.set(drop.id,[drop.s,drop.d,items.indexOf(drop.item)])
      }
    }
    expect(seen.size).toBeGreaterThan(24)
    return Array.from(seen.values())
  }
  expect(run(42)).toEqual(run(42))
  expect(run(42)).not.toEqual(run(4219))
  const {s,p,step}=scene()
  p.s=260
  s.traffic.push({id:1000,s:780,d:0,h:0,kind:'truck',width:2.5,height:3,length:8,speed:20,yaw:0,color:0})
  step()
  expect(s.supplies).toHaveLength(0)
})

it('有余量的对手只顺路拾取，轮迹贴近仍能补满或替换，最后一次会主动争抢',()=>{
  for(const [uses,d,item,winner] of [[5,.45,'chain',0],[3,.1,'bat',1],[5,.1,'chain',1],[1,.45,'chain',1]] as const){
    const {s,p,r,events,step}=scene()
    Object.assign(r,{uses,d,item:'bat'})
    s.supplies.push({id:20200,item,s:100.5,d:0})
    step([],()=>{r.s+=2;p.s++})
    expect(events('pickup')).toMatchObject([{source:winner,item,value:5}])
    expect(s.riders[winner]).toMatchObject({item,uses:5})
  }
})
