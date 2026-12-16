import { expect, it, vi } from 'vitest'
import { configFor, initialRace, neutral, rider } from '../src/config/race'
import { PerspectiveCamera, Vector3 } from 'three'
import { createCameraRig } from '../src/render/camera'
import { prepareActions, resolveActions } from '../src/core/actions'
import { createPolice } from '../src/core/police'
import { createRoad, FIRST_BEND_END } from '../src/core/road'
import { drive, steeringForCurve } from '../src/core/physics'
import { DT, type Difficulty, type Emit, type PoliceState, type RaceEvent, type RaceState, type Scheduled } from '../src/core/types'
import { Engine } from '../src/core/engine'
import { Session } from '../src/app/session'

const road=createRoad()
function patrol(s:RaceState, offset=-2, d=-1.55) {
  const c:PoliceState={...rider(100+s.police.length),style:'police',duty:'pursuit',
    rank:0,s:s.riders[0].s+offset,d}
  s.police.push(c)
  return c
}
function previous(s:RaceState){return [...s.riders,...s.police].map(r=>({...r}))}
function execute(list:Scheduled[]){
  for(const event of list.sort((a,b)=>a.at-b.at || (a.priority??0)-(b.priority??0)))event.run()
}
function scenario(difficulty:Difficulty='standard'){
  const s=initialRace(1,{...configFor(4219,difficulty),rivals:0})
  const p=s.riders[0], logic=createPolice(road)
  s.phase='racing'
  p.s=1220
  p.d=0
  const events:RaceEvent[]=[]
  const emit:Emit=(type,source,data)=>events.push({raceId:1,step:s.step,seq:events.length,type,source,at:0,...data})
  const arrest=vi.fn((_at:number)=>{})
  function advance(n=1){
    for(let i=0;i<n;i++){
      s.step++
      execute(logic.schedule(s,previous(s),emit,arrest))
      s.time+=DT
    }
  }
  function heat(amount:number){logic.addHeat(s,amount,0,emit)}
  return {p,s,logic,advance,heat,events,emit,arrest}
}

it('持续超速每满五秒加热，阈值不含 180，中断清零且同一步较早的失控能取消后续加热',()=>{
  const {p,s,logic,advance,events,emit,arrest}=scenario()
  p.speed=50
  advance(360)
  expect(s.heat).toBe(0)
  p.speed=51
  advance(299)
  p.speed=49.9
  advance()
  p.speed=51
  advance(299)
  expect(s.heat).toBe(0)
  advance(301)
  expect(s.heat).toBe(10)
  expect(events.filter(e=>e.type==='heat').map(e=>e.value)).toEqual([5,10])
  s.pursuit.speeding=5-DT*.75
  const queue=logic.schedule(s,previous(s),emit,arrest)
  queue.push({at:.5,priority:10,run:()=>{p.speed=25}})
  execute(queue)
  expect(s.heat).toBe(10)
  expect(s.pursuit.speeding).toBe(0)
  const before=previous(s)
  before[0].speed=49
  p.speed=51
  execute(logic.schedule(s,before,emit,arrest))
  expect(s.pursuit.speeding).toBeCloseTo(DT/2)
})

it('连续升星和降星保留五点差值，脱离持续五秒才衰减，新事件会打断衰减',()=>{
  const {p,s,logic,heat,advance,events,emit}=scenario()
  heat(24)
  expect(s.pursuit.stars).toBe(0)
  heat(1)
  expect(s.pursuit.stars).toBe(1)
  heat(25)
  expect(s.pursuit.stars).toBe(2)
  heat(30)
  expect(s.pursuit.stars).toBe(3)
  heat(40)
  expect(s.heat).toBe(100)
  const c=patrol(s)
  advance(120)
  expect(s.pursuit.direction).toBe('left')
  c.d=1.6
  advance()
  expect(s.pursuit.direction).toBe('right')
  p.s+=110
  advance(300)
  expect(s.heat).toBe(100)
  expect(c.duty).toBe('leaving')
  expect(s.pursuit.direction).toBeNull()
  advance(300)
  expect(s.heat).toBeCloseTo(75)
  expect(s.pursuit.stars).toBe(3)
  advance()
  expect(s.pursuit.stars).toBe(2)
  heat(10)
  expect(s.pursuit.stars).toBe(3)
  expect(s.pursuit.unseen).toBe(0)
  const resumed=logic.decide(s,emit)
  expect(resumed.size).toBe(1)
  expect(s.police[0].duty).toBe('pursuit')
  p.s+=120
  advance(300+479)
  expect(s.heat).toBeCloseTo(45)
  expect(s.pursuit.stars).toBe(2)
  advance(300)
  expect(s.heat).toBeCloseTo(20)
  expect(s.pursuit.stars).toBe(1)
  advance(260)
  expect(s.heat).toBe(0)
  expect(s.pursuit.maxStars).toBe(3)
  expect(events.filter(e=>e.type==='stars').map(e=>e.value)).toEqual([1,2,3,2,3,2,1,0])
  expect(events.filter(e=>e.type==='escape')).toHaveLength(1)
  logic.decide(s,emit)
  expect(s.police).toHaveLength(0)
})

it('从后方依次驶入，不修改参赛排名，危险路段和保护期暂缓增援',()=>{
  const {s,p,logic,emit,heat,events}=scenario()
  heat(80)
  p.s=FIRST_BEND_END-10
  expect(logic.decide(s,emit).size).toBe(0)
  p.s=5090
  expect(logic.decide(s,emit).size).toBe(0)
  p.s=1400
  p.protection=.1
  expect(logic.decide(s,emit).size).toBe(0)
  p.protection=0
  for(let i=0;i<4;i++){
    p.s+=42
    s.time+=2
    expect(logic.decide(s,emit).size).toBe(Math.min(i+1,3))
    if(i<3)expect(s.police[i].s).toBeLessThan(p.s-44)
  }
  expect(s.police.map(c=>c.id)).toEqual([100,101,102])
  expect(s.riders).toHaveLength(1)
  expect(events.filter(e=>e.type==='chase').map(e=>e.target)).toEqual([0,0,0])
})

it('单独停车、恢复或警摩离开都不累计，多辆警摩持续贴近三秒也只被捕一次',()=>{
  const {s,p,heat,advance,arrest}=scenario()
  heat(80)
  advance(240)
  expect(s.pursuit.arrest).toBe(0)
  const c=patrol(s)
  const pose={s:p.s,d:p.d,h:0,speed:0,yaw:0}
  const trip={phase:'run' as const,elapsed:0,duration:3,start:pose,person:pose,bike:pose}
  for(const [r,patch] of [
    [p,{speed:15/3.6}],[p,{protection:.8}],[p,{stun:.2}],[p,{stamina:0}],[p,{recovery:trip}],
    [c,{stamina:0}],[c,{s:p.s+8}],[c,{d:4}],[c,{h:1}],[c,{recovery:trip}],[c,{duty:'leaving'}]
  ] as const){
    advance(60)
    expect(s.pursuit.arrest).toBeCloseTo(1/3)
    const initial={...r}
    Object.assign(r,patch)
    advance(2)
    expect(s.pursuit.arrest).toBe(0)
    Object.assign(r,initial)
  }
  patrol(s,-1,1.5)
  advance(179)
  expect(arrest).not.toHaveBeenCalled()
  expect(s.pursuit.arrest).toBeCloseTo(179/180)
  advance(5)
  expect(arrest).toHaveBeenCalledTimes(1)
  expect(arrest.mock.calls[0][0]).toBeCloseTo(1)
  expect(s.pursuit.arrest).toBe(1)
})

it('步内近距到达只累加实际时间，损坏与警摩失稳可取消原被捕候选',()=>{
  const {s,logic,p,heat,emit,arrest}=scenario()
  heat(25)
  const c=patrol(s,-4.9)
  const before=previous(s)
  before[1].s=p.s-5.1
  execute(logic.schedule(s,before,emit,arrest))
  expect(s.pursuit.arrest).toBeCloseTo(.5/180)
  for(const change of [()=>{c.stun=.3},()=>{p.retired='broken'}]){
    c.stun=0
    s.pursuit.arrest=1-.4/180
    const queue=logic.schedule(s,previous(s),emit,arrest)
    expect(queue.find(e=>e.priority===30)?.at).toBeCloseTo(.4)
    queue.push({at:.25,priority:10,run:change})
    execute(queue)
    expect(s.pursuit.arrest).toBe(0)
    expect(arrest).not.toHaveBeenCalled()
  }
})

it('暂停和恢复不补算追捕时间',()=>{
  const logic=createPolice(road),arrest=vi.fn()
  const session=new Session(new Engine(configFor(222),(s,_,emit)=>{
    if(s.step===1){
      s.phase='racing'
      s.riders[0].s=1200
      s.riders[0].d=0
      logic.addHeat(s,25,0,emit)
      patrol(s)
    }
    execute(logic.schedule(s,previous(s),emit,arrest))
    s.time+=DT
  }))
  for(let i=0;i<=120;i++)session.frame(i*1000/60,neutral)
  session.freeze()
  session.frame(32000,neutral)
  session.resume()
  session.frame(32020,neutral)
  expect(session.current.pursuit.arrest).toBeCloseTo(2/3)
  expect(arrest).not.toHaveBeenCalled()
  for(let i=1;i<=60;i++)session.frame(32020+i*1000/60,neutral)
  expect(arrest).toHaveBeenCalledTimes(1)
})

function driveScenario(strategy:'brake'|'boost'|'straight',trigger=4){
  const {s,p,logic,heat,emit,events,arrest}=scenario()
  p.speed=47
  p.nitro=100
  heat(25)
  let closeAt=-1, minGap=Infinity, maxGap=0
  while(s.time<30 && !arrest.mock.calls.length && s.pursuit.stars>0){
    s.step++
    const frames=logic.decide(s,emit)
    const before=previous(s)
    const f=neutral(s.step)
    const stop=closeAt>=0 && strategy==='brake'
    const boost=closeAt>=0 && strategy==='boost'
    const lane=road.sample(p.s+p.speed*.13)
    f.throttle=stop?0:strategy==='straight'?1:Number(p.speed<47.5)
    f.brake=stop?1:0
    f.nitro=boost
    f.steer=steeringForCurve(p.speed,lane.curvature)-p.d*.3-p.yaw*2
    drive(p,f,road)
    for(const c of s.police){
      drive(c,frames.get(c.id)!,road)
      const dist=Math.hypot(p.s-c.s,p.d-c.d)
      minGap=Math.min(minGap,dist)
      if(dist<trigger && closeAt<0)closeAt=s.time
      if(closeAt>=0)maxGap=Math.max(maxGap,dist)
    }
    execute(logic.schedule(s,before,emit,arrest))
    s.time+=DT
  }
  return {seconds:s.time,closeAt,minGap,maxGap,stars:s.pursuit.stars,heat:s.heat,
    count:s.police.length,arrest:arrest.mock.calls.length,events:events.map(e=>[e.type,e.step,e.value])}
}
it('真实驾驶控制下，警摩能追到停车玩家，满氮气冲刺后减速能脱离',()=>{
  const brake=driveScenario('brake'), early=driveScenario('brake',15)
  const boost=driveScenario('boost'), straight=driveScenario('straight')
  if(process.env.POLICE_REPORT)console.log(JSON.stringify({brake,early,boost,straight}))
  expect(brake.closeAt).toBeGreaterThan(0)
  expect(brake.arrest).toBe(1)
  expect(brake.seconds).toBeLessThan(14)
  expect(early.arrest).toBe(1)
  expect(boost.closeAt).toBeGreaterThan(0)
  expect(boost.maxGap).toBeGreaterThan(42)
  expect(boost.stars).toBe(0)
  expect(boost.arrest).toBe(0)
  expect(straight.closeAt).toBeGreaterThan(0)
  expect(straight.minGap).toBeLessThan(2.2)
  expect(straight.stars).toBeGreaterThanOrEqual(2)
})

it('刚好提速到 15 公里时速时解除压制，步内先达到三秒时仍被捕',()=>{
  for(const stepFraction of [1,.5]){
    const {s,p,logic,heat,emit,arrest}=scenario()
    heat(25)
    patrol(s)
    p.speed=4
    s.pursuit.arrest=1-stepFraction/180
    const before=previous(s)
    p.speed=15/3.6
    execute(logic.schedule(s,before,emit,arrest))
    if(stepFraction===1){
      expect(s.pursuit.arrest).toBe(0)
      expect(arrest).not.toHaveBeenCalled()
    }else{
      expect(arrest.mock.calls[0][0]).toBeCloseTo(.5)
    }
  }
})

it('事故后玩家一直按住刹车，警摩能补近距离，错开过远的警摩正常离开并有后车接替',()=>{
  for(const lateral of [0,-7.77]){
    const {s,p,logic,heat,emit,arrest}=scenario()
    heat(25)
    p.d=lateral
    p.brake=1
    logic.decide(s,emit)
    const c=s.police[0]
    Object.assign(c,{s:p.s-(lateral?3:5.8),d:-1.6,speed:0})
    for(let i=0;i<900 && !arrest.mock.calls.length;i++){
      s.step++
      const inputs=logic.decide(s,emit)
      const before=previous(s)
      for(const bike of s.police)drive(bike,inputs.get(bike.id)!,road)
      execute(logic.schedule(s,before,emit,arrest))
      s.time+=DT
    }
    expect(arrest).toHaveBeenCalledTimes(1)
    expect(c.duty).toBe(lateral?'leaving':'pursuit')
    if(lateral)expect(s.police.some(bike=>bike.id!==c.id && bike.duty==='pursuit')).toBe(true)
  }
})

it('狭窄路面和来车不取消独立预警，警摩按实际方向出招并消耗一次道具',()=>{
  const {s,p,heat,logic,emit,events}=scenario()
  heat(50)
  logic.decide(s,emit)
  p.s=4025
  p.speed=46
  p.boosting=true
  const left=s.police[0], right=patrol(s,0,1.5)
  Object.assign(left,{s:p.s,speed:p.speed,d:-1.5})
  right.speed=p.speed
  expect(road.sample(p.s).safe).toBe(false)
  expect(left).toMatchObject({item:'baton',uses:5})
  s.traffic.push({id:1001,kind:'truck',d:-1.5,s:p.s+24,speed:-21,h:0,yaw:0,
    width:2.46,height:3.35,length:8.4,color:0})
  for(let i=0;i<45;i++){
    s.step++
    const frames=logic.decide(s,emit), inputs=[neutral(s.step)]
    if(!i){
      expect(left).toMatchObject({attackTarget:0,telegraph:'right'})
      expect(right).toMatchObject({attackTarget:0,telegraph:'left'})
    }
    if(i===10){
      p.boosting=false
      p.brake=1
    }
    const before=previous(s)
    for(const [id,input] of frames)inputs[id]=input
    prepareActions(s,inputs,road,emit)
    resolveActions(s,before,road,emit)
    s.time+=DT
  }
  expect(events.filter(e=>e.type==='warning').map(e=>[e.source,e.target,e.side]))
    .toEqual([[left.id,0,'left'],[right.id,0,'right']])
  expect(events.filter(e=>e.type==='action')).toHaveLength(2)
  expect(events.find(e=>e.type==='hit')).toMatchObject({source:left.id,target:0,item:'baton',side:'right'})
  expect(left.uses).toBe(4)
  expect(p.stamina).toBeLessThan(100)
})

it('预备被反击后取消本次出招，丢失道具后不会补发，保护期和退出追捕时不发起攻击',()=>{
  const {s,p,heat,logic,emit}=scenario()
  heat(25)
  logic.decide(s,emit)
  const c=s.police[0]
  Object.assign(c,{s:p.s,d:-1.5,speed:45})
  p.speed=45
  logic.decide(s,emit)
  expect(c.telegraph).toBe('right')
  Object.assign(c,{telegraph:null,attackTarget:null,item:null,uses:0})
  for(let i=0;i<60;i++){
    s.time+=DT
    const frame=logic.decide(s,emit).get(c.id)!
    expect(frame.actions).toHaveLength(0)
    expect(c.telegraph).toBeNull()
  }
  p.protection=1
  s.time+=2
  logic.decide(s,emit)
  expect(c.telegraph).toBeNull()
  p.protection=0
  logic.decide(s,emit)
  expect(c).toMatchObject({telegraph:'right',attackTarget:0,item:null,uses:0})
  c.duty='leaving'
  s.time+=.6
  expect(logic.decide(s,emit).get(c.id)!.actions).toHaveLength(0)
  expect(c.telegraph).toBeNull()
})

it('警摩只反击直接干扰的车手，不会把其他警摩列为目标',()=>{
  const {s,p,heat,logic,emit,events}=scenario()
  heat(50)
  p.d=-4
  const c=patrol(s,0,0), other=patrol(s,0,-1.2)
  p.speed=c.speed=other.speed=45
  const rival={...rider(1),s:p.s,d:1.5,speed:45}
  s.riders.push(rival)
  logic.decide(s,emit)
  expect(c.attackTarget).toBeNull()
  c.vendetta={target:other.id,until:10}
  logic.decide(s,emit)
  expect(c.attackTarget).toBeNull()
  c.vendetta={target:rival.id,until:10}
  logic.decide(s,emit)
  expect(c).toMatchObject({attackTarget:rival.id,telegraph:'right'})
  expect(events.filter(e=>e.type==='warning').map(e=>e.target)).toEqual([rival.id])
})

it('同样的贴身机会下，难度越高预警越短、每辆警摩的下次进攻越早',()=>{
  const trials=(['casual','standard','challenge'] as const).map(difficulty=>{
    const {s,p,heat,logic,emit}=scenario(difficulty)
    heat(25)
    const c=patrol(s,0,-1.5)
    c.speed=p.speed=45
    const steps:number[]=[]
    for(let i=0;i<60*25;i++){
      s.step++
      if(logic.decide(s,emit).get(c.id)!.actions.length)steps.push(s.step)
      s.time+=DT
    }
    return [steps[0],steps[1]-steps[0],steps.length]
  })
  expect(trials[0][0]).toBeGreaterThan(trials[1][0])
  expect(trials[1][0]).toBeGreaterThan(trials[2][0])
  expect(trials[0][1]).toBeGreaterThan(trials[1][1])
  expect(trials[1][1]).toBeGreaterThan(trials[2][1])
  expect(trials[0][2]).toBeLessThan(trials[1][2])
  expect(trials[1][2]).toBeLessThan(trials[2][2])
})

it('倒地且已落出后方镜头的警摩及时腾位，冲刺结束 1.5 秒内没有新增援',()=>{
  const {s,p,heat,logic,emit}=scenario()
  heat(80)
  for(let i=0;i<3;i++){
    logic.decide(s,emit)
    const c=s.police[i]
    expect(c.s).toBe(p.s-48)
    Object.assign(c,{s:p.s+(i-1)*3,d:1.5})
    s.time+=2
  }
  const c=s.police[0], pose={s:c.s,d:c.d,h:0,yaw:0,speed:0}
  c.recovery={phase:'roll',start:pose,bike:pose,person:pose,duration:.7,elapsed:0}
  logic.decide(s,emit)
  expect(s.police).toContain(c)
  c.s=p.s-17
  p.boosting=true
  logic.decide(s,emit)
  expect(s.police.map(x=>x.id)).toEqual([101,102])
  p.boosting=false
  s.time+=1.49
  logic.decide(s,emit)
  expect(s.police).toHaveLength(2)
  s.time+=.02
  logic.decide(s,emit)
  expect(s.police.map(x=>x.id)).toEqual([101,102,103])
  expect(s.police[2]).toMatchObject({s:p.s-48,duty:'pursuit',rank:0})
})

it('三星警摩用真实驾驶轮换前方位置，全油门时至少两辆能同时进入手机横屏镜头',()=>{
  const {s,p,heat,logic,emit,arrest}=scenario()
  heat(80)
  p.speed=51
  const camera=new PerspectiveCamera(58,844/390,.06,650), point=new Vector3()
  const rig=createCameraRig(camera,road)
  const front=new Set<number>(), attacks=new Set<number>()
  let samples=0, one=0, two=0, three=0, peak=0
  for(let step=0;step<60*36;step++){
    s.step++
    const frames=logic.decide(s,emit), before=previous(s)
    const f=neutral(s.step)
    f.throttle=1
    f.steer=steeringForCurve(p.speed,road.sample(p.s+p.speed*.13).curvature)-p.d*.3-p.yaw*2
    drive(p,f,road)
    for(const c of s.police){
      const input=frames.get(c.id)!
      if(input.actions.length)attacks.add(c.id)
      drive(c,input,road)
    }
    execute(logic.schedule(s,before,emit,arrest))
    s.time+=DT
    rig.update(s,DT)
    peak=Math.max(peak,s.police.length)
    if(s.time<10)continue
    samples++
    camera.updateMatrixWorld(true)
    let visible=0
    for(const c of s.police){
      if(c.duty!=='pursuit'||c.recovery)continue
      if(c.s-p.s>3.5 && Math.abs(c.d-p.d)<1.2)front.add(c.id)
      const a=road.sample(c.s)
      point.set(a.center.x+a.right.x*c.d,a.center.y+c.h+1,a.center.z+a.right.z*c.d).project(camera)
      if(Math.max(Math.abs(point.x),Math.abs(point.y),Math.abs(point.z))<1)visible++
    }
    if(visible>=1)one++
    if(visible>=2)two++
    if(visible>=3)three++
  }
  rig.dispose()
  if(process.env.POLICE_REPORT)console.log({samples,one,two,three,front,attacks})
  expect(peak).toBe(3)
  expect(one/samples).toBeGreaterThan(.85)
  expect(two/samples).toBeGreaterThan(.6)
  expect(three).toBeGreaterThan(0)
  expect(front.size).toBeGreaterThanOrEqual(2)
  expect(attacks.size).toBeGreaterThanOrEqual(2)
  expect(arrest).not.toHaveBeenCalled()
})

it('两次真实冲刺能甩开近身警摩，回落巡航降星后再超速可触发新一轮追捕',()=>{
  const {s,p,logic,heat,emit,events,arrest}=scenario()
  p.speed=51
  p.nitro=100
  heat(25)
  let began=-1, escaped=-1, presses=0, longest=0
  while(s.step<60*50 && events.filter(e=>e.type==='chase').length<2){
    const f=neutral(++s.step)
    const inputs=logic.decide(s,emit), before=previous(s)
    const c=s.police[0]
    if(began<0 && c && Math.abs(c.s-p.s)<1.5)began=s.step
    const elapsed=s.step-began
    f.nitro=began>=0 && p.nitro>0 && (elapsed<108 || elapsed>=120)
    if(f.nitro && !p.boosting)presses++
    f.throttle=Number(p.nitro>0 || p.speed<47.5 || escaped>=0)
    f.steer=steeringForCurve(p.speed,road.sample(p.s+p.speed*.13).curvature)-p.d*.3-p.yaw*2
    drive(p,f,road)
    for(const officer of s.police)drive(officer,inputs.get(officer.id)!,road)
    if(began>=0 && c && c.id===100)longest=Math.max(longest,p.s-c.s)
    execute(logic.schedule(s,before,emit,arrest))
    s.time+=DT
    if(s.pursuit.stars===0 && escaped<0)escaped=s.step
  }
  expect(presses).toBe(2)
  expect(p.nitro).toBe(0)
  expect(longest).toBeGreaterThan(42)
  expect(escaped).toBeGreaterThan(began+5*60)
  expect(events.filter(e=>e.type==='escape')).toHaveLength(1)
  expect(events.filter(e=>e.type==='chase').map(e=>e.source)).toEqual([100,101])
  expect(s.pursuit.unseen).toBe(0)
  expect(arrest).not.toHaveBeenCalled()
})

it('超速记热与离开视野并行，持续超速不会每五秒重置逃脱计时',()=>{
  const {p,s,advance,heat,events}=scenario()
  p.speed=51
  heat(50)
  const c=patrol(s)
  advance(60)
  c.s=p.s-70
  advance(300)
  expect(s.pursuit.unseen).toBeCloseTo(5)
  expect(s.heat).toBeCloseTo(55)
  expect(c.duty).toBe('leaving')
  advance(300)
  expect(s.heat).toBeCloseTo(35)
  expect(s.pursuit.stars).toBe(1)
  expect(events.filter(e=>e.type==='heat')).toHaveLength(3)
  heat(8)
  expect(s.pursuit.unseen).toBe(0)
})
