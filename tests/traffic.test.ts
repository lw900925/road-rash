import { expect, it } from 'vitest'
import { BIKE, configFor, initialRace, rider } from '../src/config/race'
import { contacts } from '../src/core/physics'
import { createRoad, FIRST_BEND_END } from '../src/core/road'
import { createPasses, createTraffic } from '../src/core/traffic'
import { hasRoute } from '../src/core/traffic/route'
import { DT, type Contact, type Difficulty, type Emit, type RaceEvent, type TrafficState } from '../src/core/types'
import { automobile } from '../src/render/actors/traffic'
import { straight } from './fixtures/race'

const road=createRoad()
function race(seed=42,difficulty:Difficulty='standard') {
  const s=initialRace(1,{...configFor(seed,difficulty),rivals:0})
  s.phase='racing'
  Object.assign(s.riders[0],{s:1000,d:0,speed:45})
  return s
}
const truck=(s:number,d:number,speed=16,id=1000):TrafficState=>({
  id,s,d,speed,kind:'truck',width:2.46,height:3.35,length:8.4,color:0x48769b,h:0,yaw:0
})

it('三档完整赛程车流逐步加密，双向速度、尺寸和出现顺序可按种子复现',()=>{
  function run(difficulty:Difficulty) {
    const s=race(42,difficulty),p=s.riders[0],tick=createTraffic(road)
    const seen=new Map<number,TrafficState>()
    let firstPass=Infinity,unsafePasses=0,overlaps=0
    p.s=0
    while(p.s<road.length) {
      tick(s)
      for(const car of s.traffic) {
        if(!seen.has(car.id)) {
          expect(car.s-p.s).toBeGreaterThan(480)
          expect(road.sample(car.s).safe).toBe(true)
          expect(car.id).toBe(1000+seen.size)
          seen.set(car.id,{...car})
        }
        if(car.s<=p.s) firstPass=Math.min(firstPass,p.s)
        if(Math.abs(car.s-p.s)<2 && !road.sample(p.s).safe) unsafePasses++
        for(const other of s.traffic) {
          if(car.id<other.id && car.speed*other.speed>0 && Math.abs(car.s-other.s)<(car.length+other.length)/2) overlaps++
        }
      }
      p.s+=p.speed*DT
    }
    expect(firstPass).toBeGreaterThan(FIRST_BEND_END)
    expect(unsafePasses+overlaps).toBe(0)
    return [...seen.values()]
  }
  const casual=run('casual'),normal=run('standard'),challenge=run('challenge')
  expect(normal).toEqual(run('standard'))
  expect(casual.length).toBeLessThan(normal.length)
  expect(challenge.length).toBeGreaterThan(normal.length)
  for(const kind of ['sedan','pickup','truck']) {
    const group=normal.filter(c=>c.kind===kind)
    expect(group.some(c=>c.speed>0)).toBe(true)
    expect(group.some(c=>c.speed<0)).toBe(true)
    expect(new Set(group.map(c=>c.speed)).size).toBeGreaterThan(1)
  }
  const sizes=normal.find(c=>c.kind==='truck')!
  const mesh=automobile(sizes.kind,sizes.color).geometry()
  mesh.computeBoundingBox()
  const {min,max}=mesh.boundingBox!
  expect(max.x-min.x).toBeCloseTo(sizes.width)
  expect(max.z-min.z).toBeCloseTo(sizes.length)
  expect(max.y).toBeCloseTo(sizes.height)
  expect(min.y).toBeCloseTo(0)
  mesh.dispose()
})

it('两处空隙之间必须来得及横移，警摩封住最后通道则拒绝生成',()=>{
  const s=race(), p=s.riders[0],car=truck(p.s+550,4.4)
  const path=()=>hasRoute(s,straight,car,p.speed,24)
  function wall(ahead:number,opening:number) {
    for(let i=-3;i<=3;i++) if(i!==opening) {
      s.riders.push({...rider(s.riders.length),s:p.s+ahead,d:i*1.65,speed:0})
    }
  }
  wall(90,-2)
  expect(path()).toBe(true)
  wall(108,2)
  expect(path()).toBe(false)
  for(const v of s.riders) if(v.s===p.s+108) v.s=p.s+360
  expect(path()).toBe(true)
  s.police.push({...rider(100),style:'police',duty:'pursuit',s:p.s+90,d:-3.3})
  expect(path()).toBe(false)
  createTraffic(straight)(s)
  expect(s.traffic).toEqual([])
})

it('保护期、盲弯和事故恢复暂停增车，已有车辆继续驶过并在视野外回收',()=>{
  const s=race(), p=s.riders[0]
  const tick=createTraffic(straight)
  const old=truck(p.s+4,-4,-20)
  s.traffic=[old]
  p.protection=2
  tick(s)
  expect(s.traffic).toHaveLength(1)
  expect(old.s).toBeCloseTo(p.s+4-20*DT)
  p.protection=0
  p.recovery={phase:'run',duration:1,elapsed:0,start:{...p},person:{...p},bike:{...p}}
  for(let i=0;i<120;i++) tick(s)
  expect(s.traffic).toEqual([old])
  for(let i=0;i<300;i++) tick(s)
  expect(s.traffic).toEqual([])
  p.recovery=null
  createTraffic({...straight,sample:x=>({...straight.sample(x),safe:x<p.s+600})})(s)
  expect(s.traffic).toEqual([])
  tick(s)
  expect(s.traffic).toHaveLength(1)
})

function pass(gap=.35, speed=45, trafficSpeed=16) {
  const s=race(), p=s.riders[0],events:RaceEvent[]=[]
  const d=gap+(BIKE.width+2.46)/2
  const target=truck(p.s+6,d,trafficSpeed)
  s.traffic.push(target)
  p.speed=speed
  const detect=createPasses()
  const emit:Emit=(type,source,extra)=>events.push({type,source,step:s.step,seq:0,at:0,raceId:1,...extra})
  function to(offset:number,lat=d,other:Contact[]=[]) {
    const before={...p}, old={...target}
    s.step++
    p.s+=p.speed*DT
    target.s=p.s+offset
    target.d=lat
    const physical=contacts([before,old],[p,target],straight)
    const scheduled=detect(s,[before],[old],[...physical,...other],emit)
    return {physical,scheduled}
  }
  return {p,s,target,to,events}
}

it('同向和对向都等两车完全分离才记录惊险超车，按步内时刻排队，一次通过最多结算一次',()=>{
  for(const speed of [16,-20]) {
    const {p,to,target,events}=pass(.6,25,speed)
    const limit=(BIKE.length+target.length)/2
    for(const offset of [5,2,.1,0,-.4,-3,-limit+.3]) expect(to(offset).scheduled).toEqual([])
    const {scheduled}=to(-limit-.2)
    expect(p.nearMisses).toBe(0)
    expect(scheduled).toHaveLength(1)
    expect(scheduled[0].priority).toBe(15)
    expect(scheduled[0].at).toBeCloseTo(.6)
    scheduled[0].run()
    scheduled[0].run()
    expect(events).toMatchObject([{type:'nearMiss',source:0,target:1000,side:'right'}])
    expect(events[0]).not.toHaveProperty('value')
    expect(p.nitro).toBe(50)
    expect(p.nearMisses).toBe(1)
    to(6)
    expect(to(-6).scheduled).toEqual([])
    target.id=1001
    target.s=p.s+6
    p.nitro=98
    to(-6).scheduled[0].run()
    expect(events[1]).toMatchObject({target:1001,type:'nearMiss'})
    expect(p.nitro).toBe(98)
  }
})

it('同速并排、低速通过、过远、错层和保护状态不计惊险超车',()=>{
  const still=pass(.3,25,25)
  for(let i=0;i<120;i++) expect(still.to(.4).scheduled).toEqual([])
  expect(still.to(6).scheduled).toEqual([])
  expect(pass(.61).to(-6).scheduled).toEqual([])
  expect(pass(.3,24.99).to(-6).scheduled).toEqual([])
  const high=pass(),protectedRider=pass()
  high.p.h=4
  protectedRider.p.protection=.1
  expect(high.to(-6).scheduled).toEqual([])
  expect(protectedRider.to(-6).scheduled).toEqual([])
  const invalid=pass()
  const queued=invalid.to(-6).scheduled[0]
  invalid.p.retired='broken'
  queued.run()
  expect(invalid.events).toEqual([])
})

it('轻擦、正碰与交叉后的尾部接触均采用真实碰撞结果撤销超车资格',()=>{
  for(const speed of [16,-25]) {
    const {to,events}=pass(.05,42,speed)
    to(2)
    to(-.1)
    const touch=to(-.4,(2.46+BIKE.width)/2-.001)
    expect(touch.physical).toMatchObject([{type:'traffic',a:0,b:1000}])
    expect(touch.physical[0].normalSpeed).toBeLessThan(6)
    expect(to(-6).scheduled).toEqual([])
    expect(events).toEqual([])
    const collision=pass(-.3,50,speed)
    const hit=collision.to(4.9)
    expect(hit.physical[0].normalSpeed).toBeGreaterThan(15)
    expect(collision.to(-6,1.9).scheduled).toEqual([])
  }
})

it('真实生成的车辆以固定步驶过，玩家贴边通过后只记一次，空瓶也不加氮气',()=>{
  const s=race(),p=s.riders[0],tick=createTraffic(straight),detect=createPasses()
  tick(s)
  const car=s.traffic[0]
  expect(car.speed).toBeGreaterThan(0)
  p.d=car.d-(car.width+BIKE.width)/2-.31
  p.nitro=0
  let passes=0
  while(p.s<car.s+20) {
    s.step++
    const before={...p}, old=s.traffic.map(c=>({...c}))
    tick(s)
    p.s+=p.speed*DT
    const collisions=contacts([before,...old],[p,...s.traffic],straight)
    const tasks=detect(s,[before],old,collisions,(type,source,data)=>{
      if(type==='nearMiss' && source===0 && data?.target===car.id) {
        passes++
        expect(p.s-car.s).toBeGreaterThan((BIKE.length+car.length)/2)
      }
    })
    for(const task of tasks) task.run()
  }
  expect(passes).toBe(1)
  expect(p.nitro).toBe(0)
})

it('同一步与其他目标的接触仅在车身尚未分离时取消通过',()=>{
  const bump:Contact={a:0,b:8,type:'rider',side:'left',normalSpeed:2,relativeSpeed:3,at:.5}
  const during=pass(), later=pass()
  during.to(-4)
  later.to(-4)
  expect(during.to(-6,undefined,[bump]).scheduled).toEqual([])
  const task=later.to(-6,undefined,[{...bump,at:.9}]).scheduled[0]
  expect(task.at).toBeLessThan(.9)
  task.run()
  expect(later.p.nearMisses).toBe(1)
})
