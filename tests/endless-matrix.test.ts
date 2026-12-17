import {expect,it} from 'vitest'
import {bikes,tracks} from '../src/config/catalog'
import {endlessConfig,neutral} from '../src/config/race'
import {Engine} from '../src/core/engine'
import {steeringForCurve} from '../src/core/physics'
import {readRoad} from '../src/core/rivals/roadcraft'
import {createEndlessRoad} from '../src/core/road/endless'
import {raceUpdate} from '../src/core/simulate'
import type {BikeId,Difficulty,TrackId} from '../src/core/types'

/** 无尽实装回归。输入每四步更新一次，只做居中驾驶、弯前收油与接近维修点。 */
function drive(track:TrackId,bike:BikeId,difficulty:Difficulty,seed:number,repair:boolean){
  const config=endlessConfig(seed,difficulty,{track,bike})
  const road=createEndlessRoad(track,seed)
  const engine=new Engine(config,raceUpdate(road))
  let s=engine.snapshot(), prev=0, previousScore=0, peakTraffic=0,peakPolice=0, finishes=0
  const pickups:number[]=[]
  let crossing:{offset:number;height:number;protection:number;recovery:boolean;other:number[]}|undefined
  while(!s.result && s.time<360 && s.endless!.distance<8300){
    const p=s.riders[0]
    const lane=road.sample(p.s+p.speed*.13)
    const look=readRoad(road,p,lane,road.sample(p.s+p.speed*1.25))
    const wrench=repair&&s.repairs.find(r=>r.s>p.s&&r.s-p.s<160)
    const aim=wrench?wrench.d*Math.min(1,(160-wrench.s+p.s)/75):0
    const steer=steeringForCurve(p.speed,lane.curvature,p.bike,lane.grip)
    const input=neutral()
    input.automatic=true
    input.steer=Math.max(-1,Math.min(1,steer+(aim-p.d)*.33-p.yaw*2.35-p.steer*.05))
    input.brake=Number(p.speed>look.cap+.5)
    input.throttle=+!input.brake
    for(let i=1;i<=4;i++){
      input.step=s.step+i
      // 只在扳手附近加采样，核对本步的越线位置和抢先领取者。
      const stop=s.repairs[0]
      const before=stop&&p.s<stop.s&&stop.s-p.s<8?engine.snapshot().riders[0]:null
      const events=engine.advance(input)
      if(before&&before.s<stop.s){
        const after=engine.snapshot().riders[0]
        if(after.s>=stop.s){
          const at=(stop.s-before.s)/(after.s-before.s)
          crossing={offset:before.d+(after.d-before.d)*at-stop.d,height:before.h+(after.h-before.h)*at,
            protection:after.protection,recovery:!!(before.recovery||after.recovery),
            other:events.filter(e=>e.source!==0&&e.type==='repairPickup').map(e=>e.source)}
        }
      }
      for(const e of events){
        if(e.type==='sprint'||e.type==='finish')finishes++
        if(e.type==='repairPickup'&&e.source===0)pickups.push(e.value!)
      }
    }
    s=engine.snapshot()
    peakTraffic=Math.max(peakTraffic,s.traffic.length)
    peakPolice=Math.max(peakPolice,s.police.length)
    const {distance}=s.endless!
    if(!Number.isFinite(distance+s.score)||distance<prev||s.score<previousScore||
       s.score<Math.floor(distance/100)*10||s.riders.length!==29||s.repairs.length>1)
      throw Error('无尽进度或车队异常 '+JSON.stringify({config,step:s.step,distance,score:s.score}))
    prev=distance
    previousScore=s.score
  }
  const row={track,bike,difficulty,seed,repair,pickups,crossing,peakTraffic,peakPolice,score:s.score,
    distance:s.endless!.distance,meters:s.riders[0].s,time:s.time,crashes:s.riders[0].crashes,
    durability:s.riders[0].durability,reason:s.result?.reason??'running'}
  console.log('endless-data '+JSON.stringify(row))
  expect(finishes).toBe(0)
  expect(peakTraffic).toBeLessThanOrEqual({casual:5,standard:8,challenge:10}[difficulty])
  expect(peakPolice).toBeLessThanOrEqual(3)
  expect(pickups.length).toBeLessThanOrEqual(repair?1:0)
  if(pickups.length)expect(pickups[0]>=0&&pickups[0]<=25).toBe(true)
  // 这组固定输入、种子与配置均已实跑越过 8 公里，防止后续版本意外提前结束。
  expect(row.reason).toBe('running')
  expect(row.distance).toBeGreaterThanOrEqual(8300)
  engine.dispose()
  return row
}

for(const track of Object.keys(tracks) as TrackId[])it.runIf(process.env.ENDLESS_MATRIX)(
  track+' 无尽五车三档难度越过压力上限，检查主动维修和错过不补',()=>{
    for(const difficulty of ['casual','standard','challenge'] as const){
      const rows=(Object.keys(bikes) as BikeId[]).map((bike,i)=>drive(track,bike,difficulty,4219,i%2===0))
      expect(rows.some(r=>r.pickups.length)).toBe(true)
    }
  },900_000)
