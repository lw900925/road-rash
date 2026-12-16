import { expect, it } from 'vitest'
import { bikes } from '../src/config/catalog'
import { configFor, initialRace, neutral, rider } from '../src/config/race'
import { contacts, cornerGrip, drive, steeringForCurve } from '../src/core/physics'
import { applyContact, advanceRecovery } from '../src/core/recovery'
import { createPasses } from '../src/core/traffic'
import { DT, type BikeId, type Contact, type Road, type TrafficState } from '../src/core/types'
import { straight } from './fixtures/race'

const ids=Object.values(bikes).map(v=>v.id)
const full={...neutral(),throttle:1}
const brake={...full,brake:1,nitro:true}
const medium:Contact={a:0,b:1,type:'rider',side:'left',normalSpeed:7,relativeSpeed:8,at:.4}
const start=(id:BikeId,speed=0)=>Object.assign(rider(0,19,'standard',id),{s:0,d:0,speed,nitro:100})

function surface(grip:number, curvature=0):Road {
  return {length:straight.length,sample(s){
    const heading=s*curvature
    const center=curvature ? {x:(1-Math.cos(heading))/curvature,y:0,z:-Math.sin(heading)/curvature} : {x:0,y:0,z:-s}
    return {...straight.sample(s),surface:grip===1?'asphalt':grip===.78?'wet':'ice',center,curvature,heading,grip,
      forward:{x:Math.sin(heading),y:0,z:-Math.cos(heading)},right:{x:Math.cos(heading),y:0,z:Math.sin(heading)}}
  }}
}

function brakeDistance(id:BikeId,grip:number) {
  const r=start(id,45), road=surface(grip)
  for(let i=0;i<600 && r.speed>0;i++)drive(r,brake,road)
  expect(r.speed).toBe(0)
  expect(r.nitro).toBe(100)
  return r.s
}

// 以 162 km/h 进入半径 200 米的右弯，五车保持同一转向和油门，跑到 75 米标线。
function bend(id:BikeId, grip:number) {
  const r=start(id,45), road=surface(grip,.005)
  const input={...neutral(),throttle:.67,steer:.55}
  for(let n=0;n<200 && r.s<75;n++)drive(r,input,road)
  expect(r.s).toBeGreaterThanOrEqual(75)
  return {offset:r.d, exit:r.speed*3.6}
}

function landing(id:BikeId) {
  // 从相同离地高度、下落速度和车头偏角接近地面，比较接地后半秒内的横向漂移。
  const r=Object.assign(start(id,42),{h:1.5,vy:-4.8,yaw:.055})
  const coast=neutral()
  for(let i=0;i<60 && r.h>0;i++)drive(r,coast,straight)
  expect(r.h).toBe(0)
  const from=r.d
  for(let i=0;i<30;i++)drive(r,coast,straight)
  return r.d-from
}

function measure(id:BikeId) {
  const r=start(id)
  let seconds=0
  for(let i=1;i<=60*40;i++){
    drive(r,full,straight)
    if(!seconds && r.speed*3.6>=100)seconds=i*DT
  }
  expect(seconds).toBeGreaterThan(0)
  const boost=start(id,45), plain=start(id,45)
  const input={...full,nitro:true}
  for(let i=0;i<60;i++){
    drive(boost,input,straight)
    drive(plain,full,straight)
  }
  const gain=(boost.speed-plain.speed)*3.6
  for(let i=0;i<180;i++)drive(boost,input,straight)
  expect(boost.nitro).toBe(0)
  const s=initialRace(1,{...configFor(42,'standard',false),bike:id,rivals:1})
  s.phase='racing'
  applyContact(s,{...medium,normalSpeed:21},straight,()=>{})
  const dry=bend(id,1)
  return {id,to100Seconds:seconds,cruiseKph:r.speed*3.6,boostGain1sKph:gain,boostPeakKph:boost.maxSpeed*3.6,
    exitKph:dry.exit,dryOffsetM:dry.offset,wetOffsetM:bend(id,.78).offset,iceOffsetM:bend(id,.54).offset,
    dryBrakeM:brakeDistance(id,1),wetBrakeM:brakeDistance(id,.78),iceBrakeM:brakeDistance(id,.54),
    lostDurability:100-s.riders[0].durability,landingDriftM:landing(id)}
}

it('五车在相同直道、弯道、制动、碰撞和着陆条件下各有取舍',()=>{
  const results=ids.map(measure)
  if(process.env.BIKE_REPORT)console.log('bike-data '+JSON.stringify(results,(_k,v)=>typeof v==='number'?+v.toFixed(4):v))
  const get=(id:BikeId)=>results.find(x=>x.id===id)!
  const flame=get('flame'), storm=get('storm'), shadow=get('shadow'), eagle=get('eagle'), aurora=get('aurora')
  for(const run of results){
    expect(run.wetBrakeM).toBeGreaterThan(run.dryBrakeM)
    expect(run.iceBrakeM).toBeGreaterThan(run.wetBrakeM)
    expect(run.wetOffsetM).toBeLessThan(run.dryOffsetM)
    expect(run.iceOffsetM).toBeLessThan(run.wetOffsetM)
    expect(run.boostPeakKph).toBeGreaterThan(220)
    expect(run.boostPeakKph).toBeLessThanOrEqual(260)
    if(run!==storm)expect(storm.lostDurability).toBeLessThan(run.lostDurability)
    if(run!==shadow){
      expect(shadow.cruiseKph).toBeGreaterThan(run.cruiseKph)
      expect(shadow.to100Seconds).toBeLessThan(run.to100Seconds)
      expect(shadow.boostGain1sKph).toBeGreaterThan(run.boostGain1sKph)
    }
    if(run!==eagle)expect(eagle.landingDriftM).toBeLessThan(run.landingDriftM)
    if(run!==aurora)expect(aurora.iceOffsetM).toBeGreaterThan(run.iceOffsetM)
  }
  expect(storm.to100Seconds).toBeGreaterThan(flame.to100Seconds)
  expect(eagle.cruiseKph).toBeLessThan(flame.cruiseKph)
  expect(aurora.boostGain1sKph).toBeLessThan(flame.boostGain1sKph)
  expect(shadow.lostDurability).toBeGreaterThan(flame.lostDurability)
})

it('进出冰面时转向、抓地和回正渐变，辅助转弯读取相同的车胎配置',()=>{
  for(const id of ids){
    const responses=[1,.9,.78,.65,.54].map(grip=>{
      const r=start(id,45), road=surface(grip)
      drive(r,{...full,steer:1},road)
      const turn=r.steer, yaw=r.yaw
      drive(r,neutral(),road)
      const correction=steeringForCurve(45,.003,id,grip)
      expect(correction*cornerGrip(id,grip)).toBeCloseTo(45*45*.003,10)
      return {turn,yaw,remaining:r.steer/turn,correction}
    })
    for(let i=1;i<responses.length;i++){
      const a=responses[i-1], b=responses[i]
      expect(b.turn).toBeLessThan(a.turn)
      expect(b.yaw).toBeLessThan(a.yaw)
      expect(b.remaining).toBeGreaterThan(a.remaining)
      expect(b.correction).toBeGreaterThan(a.correction)
    }
  }
  expect(cornerGrip()).toBe(18.5)
  expect(cornerGrip('eagle',1)).toBeGreaterThan(cornerGrip())
})

it('同一接触的双方各按自身耐撞扣耐久、横滑和失稳',()=>{
  const s=initialRace(1,{...configFor(42),bike:'shadow',rivals:1})
  s.phase='racing'
  const [a,b]=s.riders
  b.bike='storm'
  applyContact(s,medium,straight,()=>{})
  expect(a.durability).toBe(87)
  expect(b.durability).toBe(94)
  expect(b.stun).toBeLessThan(a.stun)
  expect(Math.abs(b.skid)).toBeLessThan(Math.abs(a.skid))
})

it('按混骑车身尺寸计算车间净距、触栏时刻和惊险超车',()=>{
  const other={...start('storm'),id:1,d:.79}
  const a=start('shadow'), b=start('storm')
  expect(contacts([a,other],[a,other],straight)).toHaveLength(0)
  expect(contacts([b,other],[b,other],straight)).toMatchObject([{type:'rider'}])
  for(const id of ids){
    const bike=bikes[id], r={...start(id,45),d:6}
    const c=contacts([r],[{...r,d:7}],straight)
    expect(c[0].at).toBeCloseTo(1-bike.width/2,8)
    const s=initialRace(1,{...configFor(42),rivals:0,bike:id})
    s.phase='racing'
    const p=Object.assign(s.riders[0],{s:8,d:0,speed:45})
    const car:TrafficState={id:1000,kind:'sedan',width:1.8,length:4,height:1.5,speed:-20,color:0,s:4,d:1.89,h:0,yaw:0}
    s.traffic.push(car)
    const steps=createPasses()(s,[{...p,s:0}],[car],[],()=>{})
    expect(steps.length).toBe(1.89-(car.width+bike.width)/2<=.6?1:0)
    if(steps.length)expect(steps[0].at).toBeCloseTo((4+(bike.length+car.length)/2)/8,8)
  }
})

it('冰弯靠崖摔车后，跑回、扶车和重新上车均留在同一段护栏内',()=>{
  const road:Road={...straight,sample(s){
    return {...straight.sample(s),width:8.3,shoulder:.2,grip:.54,safe:false,section:2,sight:85,surface:'ice'}
  }}
  for(const id of ids){
    const s=initialRace(1,{...configFor(42),rivals:0,bike:id})
    const p=Object.assign(s.riders[0],{s:310,d:4.2,speed:50})
    s.phase='racing'
    applyContact(s,{...medium,type:'rail',b:-1,normalSpeed:16},road,()=>{})
    expect(p.recovery).toBeTruthy()
    for(let i=0;i<240 && p.recovery;++i) {
      const {bike,person}=p.recovery
      expect(Math.abs(bike.d)+bikes[id].width/2).toBeLessThan(4.35)
      expect(Math.abs(person.d)).toBeLessThan(4.35)
      advanceRecovery(s,p,road,()=>{})
    }
    expect(p.recovery).toBeNull()
    expect(p.s).toBeLessThanOrEqual(310)
    expect(p.s).toBeGreaterThanOrEqual(296)
    expect(p.protection).toBe(2)
    expect(Math.abs(p.d)+bikes[id].width/2).toBeLessThan(4.35)
  }
})
