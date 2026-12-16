import { expect, it } from 'vitest'
import { initialRace, configFor, neutral, rider } from '../src/config/race'
import { createRoad, FIRST_BEND_END } from '../src/core/road'
import { createPack } from '../src/core/rivals'
import { drive, steeringForCurve, contacts } from '../src/core/physics'
import { DT, type RaceState, type Difficulty } from '../src/core/types'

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
    expect(frames.map(f=>f.step)).toHaveLength(29)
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

it('任何性格都能近身出招，弯道、低体力、刹车、加速、警摩和来车不取消预警',()=>{
  function exercise(mutate:(s:RaceState)=>void, id=4, side=1) {
    const s=scenario(42,1150), pack=createPack(road)
    const p=s.riders[0], attacker=s.riders[id]
    for(const r of s.riders)if(r!==p && r!==attacker)r.retired='broken'
    Object.assign(attacker,{s:p.s,d:p.d+side*1.4})
    const warnings:number[]=[], actions:number[]=[]
    for(let i=0;i<30;i++){
      s.step=i+1;s.time=i*DT
      if(i===12) mutate(s)
      const frames=pack.decide(s,(kind,source,data)=>{
        if(kind==='warning') {
          expect(source).toBe(id)
          expect(data).toMatchObject({target:0,side:side<0?'left':'right'})
          warnings.push(i)
        }
      })
      if(i<12) {
        expect(attacker.telegraph).toBe(side<0?'right':'left')
        expect(attacker.attackTarget).toBe(0)
      }
      for(const f of frames)for(const a of f.actions){
        expect(a.side).toBe(side<0?'right':'left')
        actions.push(i)
      }
    }
    return {warnings,actions}
  }
  for (let id=1;id<=28;id++) {
    expect(exercise(()=>{},id,id%2?1:-1)).toEqual({warnings:[0],actions:[18]})
  }
  const hazards=[
    (s:RaceState)=>s.riders.forEach(r=>r.s=FIRST_BEND_END-50),
    (s:RaceState)=>s.riders.forEach(r=>r.s=3400),
    (s:RaceState)=>s.riders[0].boosting=true,
    (s:RaceState)=>s.riders[0].brake=1,
    (s:RaceState)=>s.riders[4].stamina=1,
    (s:RaceState)=>s.police.push({...rider(100),duty:'pursuit',s:s.riders[0].s}),
    (s:RaceState)=>s.traffic.push({id:1001,kind:'truck',s:1154,d:-1,h:0,width:2,height:3,length:8,speed:-20,color:0,yaw:0})
  ]
  for(const mutate of hazards)expect(exercise(mutate).actions).toEqual([18])
  for (const mutate of [
    (s:RaceState)=>s.riders[0].protection=1,
    (s:RaceState)=>s.riders[4].retired='broken',
    (s:RaceState)=>s.riders[4].hitCooldown=.32,
    (s:RaceState)=>s.riders[4].telegraph=null,
    (s:RaceState)=>s.riders[0].s+=6,
    (s:RaceState)=>s.riders[0].recovery={phase:'rise',elapsed:0,duration:1,start:{...s.riders[0]},bike:{...s.riders[0]},person:{...s.riders[0]}}
  ]) expect(exercise(mutate).actions).toEqual([])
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
    // 贴身争抢允许发生擦碰，在不执行事故流程的纯驾驶回放里每步接触会重复计数。
    expect(result.rails).toBe(0)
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

it('每档固定 28 名对手，独立编号、名字、配色和发车位，性格不改驾驶路线',()=>{
  const initial=scenario(621).riders
  expect(new Set(initial.map(r=>r.name)).size).toBe(29)
  expect(new Set(initial.map(r=>r.color)).size).toBe(29)
  expect(initial.map(r=>r.id)).toEqual(Array.from({length:29},(_,i)=>i))
  expect(initial.slice().sort((a,b)=>b.s-a.s).map(r=>r.rank)).toEqual(Array.from({length:29},(_,i)=>i+1))
  expect(initial[0]).toMatchObject({s:0,rank:19,style:'player'})
  for(const [difficulty,counts] of [
    ['casual',[9,5,4,1,6,3]],
    ['standard',[6,7,4,3,5,3]],
    ['challenge',[4,8,5,4,4,3]]
  ] as const){
    const {riders}=initialRace(1,configFor(42,difficulty))
    expect(riders.map(r=>r.style)).toEqual(initial.map(r=>r.style))
    const names=['ordinary','brawler','grudge','reckless','technical','champion']
    expect(names.map(name=>riders.slice(1).filter(r=>r.personality===name).length)).toEqual(counts)
    expect(riders.filter(r=>r.activeRival)).toHaveLength(counts[1]+counts[2]+counts[3])
  }
  expect(rider(100)).toMatchObject({style:'police',rank:0})
})

function duel(difficulty:Difficulty='standard',chase=true) {
  const s=scenario(42,990)
  s.config=configFor(42,difficulty,chase)
  const p=s.riders[0], r=s.riders[12]
  for(const other of s.riders) if(other!==p && other!==r) other.retired='broken'
  p.speed=r.speed=47.6
  p.d=0
  r.s=p.s
  r.d=1.45
  r.gear=p.gear=5
  const pack=createPack(road), warnings:number[]=[]
  function next() {
    s.time=s.step*DT
    s.step++
    return pack.decide(s,(type,id,extra)=>{
      if(type!=='warning') return
      expect(extra?.target).toBe(0)
      expect(extra?.side).toBe(s.riders[id].d<p.d?'left':'right')
      warnings.push(id)
    })
  }
  return {s,p,r,warnings,next}
}

it('主动型从前后接近并跟速，关闭动态追赶时保留自然速度',()=>{
  function measure(delta:number,chase:boolean) {
    const {p,r,next,warnings}=duel('standard',chase)
    r.s=p.s-delta
    r.speed+=Math.sign(delta)*2.25
    r.d=3.6
    // 前后相距近 8 米，给接近、跟速和自然分离留足时间。
    let along=0, streak=0, shots=0
    for(let i=0;i<7/DT;i++) {
      const input=next()[r.id]
      shots+=input.actions.length
      // 只有既能出招又把速度差缩到 1 米/秒以内的连续时间才算贴身跟速。
      const close=Math.abs(r.s-p.s)<=1.5 && r.d>=.55 && r.d<=2.15
      streak=close && Math.abs(r.speed-p.speed)<1 ? streak+DT : 0
      along=Math.max(along,streak)
      drive(r,input,road)
      p.s+=p.speed*DT
    }
    return {along,shots,warnings}
  }
  for(const delta of [7.8,-7.8]){
    const together=measure(delta,true)
    if(process.env.PACK_REPORT)console.log(delta,together,measure(delta,false))
    expect(together.shots).toBe(1)
    expect(together.warnings).toContain(12)
    expect(together.along).toBeGreaterThanOrEqual(1)
    expect(together.along).toBeLessThanOrEqual(3)
    expect(measure(delta,false).along).toBeLessThan(together.along)
  }
})

it('三档预警时长分别可辨，两侧可以同时出招，冷却分别计时',()=>{
  for(const difficulty of ['casual','standard','challenge'] as const){
    const {s,r,warnings,next}=duel(difficulty)
    const other=s.riders[6]
    Object.assign(other,{retired:null,s:r.s,d:-1.55,speed:r.speed,item:'chain',uses:3})
    const fired:{id:number; step:number; kind:string; actionId:number}[]=[]
    for(let i=0;i<120;i++) {
      const inputs=next()
      if(!i)expect(s.riders.filter(b=>b.telegraph && b.attackTarget===0)).toHaveLength(2)
      inputs.forEach((input,id)=>input.actions.forEach(a=>fired.push({id,step:i,kind:a.kind,actionId:a.id})))
    }
    expect(warnings).toEqual([6,12])
    const step={casual:26,standard:18,challenge:14}[difficulty]
    expect(fired).toHaveLength(2)
    expect(fired[0]).toMatchObject({id:6,step,kind:'short'})
    expect(fired[1]).toMatchObject({id:12,step})
    expect(fired[0].actionId).not.toBe(fired[1].actionId)
  }
})

it('反击后预警被取消，受击保护结束后也不会立即补发；使用氮气可以拉开距离',()=>{
  const {p,r,warnings,next}=duel()
  next()
  r.telegraph=p.warning=null
  r.hitCooldown=.32
  for(let i=1;i<100;i++){
    r.hitCooldown=Math.max(0,r.hitCooldown-DT)
    const input=next()[r.id]
    expect(input.actions).toHaveLength(0)
    expect(r.telegraph).toBeNull()
    expect(p.warning).toBeNull()
  }
  expect(warnings).toEqual([12])
  for(let i=0;i<120;i++) {
    const input=next()[r.id]
    drive(p,{...neutral(),throttle:1,nitro:true},road)
    drive(r,input,road)
    expect(input.nitro).toBe(false)
  }
  expect(p.s-r.s).toBeGreaterThan(15)
})

it('有来车和警摩时仍照常朝玩家出招并保持实际出招目标，反击只打断一人',()=>{
  const {s,p,r,next}=duel()
  const other=s.riders[16]
  Object.assign(other,{retired:null,s:r.s,d:-1.5,speed:r.speed})
  s.traffic.push({id:1002,kind:'truck',width:2.45,length:8,height:3.2,d:1.5,s:r.s+8,speed:-24,h:0,yaw:0,color:0})
  s.police.push({...rider(100),duty:'pursuit',d:1.4,s:r.s+1,speed:r.speed})
  next()
  expect(r.attackTarget).toBe(p.id)
  expect(other.attackTarget).toBe(p.id)
  other.telegraph=other.attackTarget=null
  for(let i=1;i<18;i++)next()
  const frames=next()
  expect(frames[other.id].actions).toHaveLength(0)
  const intent=frames[r.id].actions[0]
  expect(intent.side).toBe('left')
  expect(r.telegraph).toBeNull()
  expect(r.attackTarget).toBe(p.id)
  r.action={...intent,elapsed:0,duration:.3,phase:'windup',hit:false}
  next()
  expect(r.attackTarget).toBe(p.id)
  r.action=null
  next()
  expect(r.attackTarget).toBeNull()
})

it('追击只消耗车手自己的氮气，过期、空瓶和关闭追赶均不额外加速',()=>{
  function pursue(until:number,chase=true,amount=50){
    const {s,p,r,next}=duel('standard',chase)
    r.s=p.s-24
    r.speed=44
    r.nitro=amount
    r.vendetta={target:p.id,until}
    const input=next()[r.id]
    drive(r,input,road)
    expect(p.nitro).toBe(50)
    return {nitro:input.nitro,remaining:r.nitro}
  }
  expect(pursue(1)).toEqual({nitro:true,remaining:50-25*DT})
  expect(pursue(0)).toEqual({nitro:false,remaining:50})
  expect(pursue(5,false)).toEqual({nitro:false,remaining:50})
  expect(pursue(5,true,0)).toEqual({nitro:false,remaining:0})
})

it('玩家不在附近时，车手也会争抢位置，遇到警摩时可以主动出招',()=>{
  for(const target of [6,100]){
    const s=scenario(4219,2000), pack=createPack(road)
    const [p,r]=s.riders
    for(const other of s.riders)if(other!==p && other!==r)other.retired='broken'
    p.s+=200
    const rival=target===100 ? {...rider(100),duty:'pursuit' as const}:s.riders[target]
    Object.assign(rival,{retired:null,s:r.s,d:r.d+1.4,speed:r.speed})
    if('duty' in rival)s.police.push(rival)
    const intents=[]
    for(let step=0;step<60;step++){
      s.step=step+2400
      s.time=s.step*DT
      const frame=pack.decide(s,()=>{})[r.id]
      if(step===0)expect(r.attackTarget).toBe(target)
      intents.push(...frame.actions)
    }
    expect(intents).toHaveLength(1)
    expect(intents[0].side).toBe('right')
  }
})
