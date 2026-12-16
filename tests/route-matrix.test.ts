import {expect,it} from 'vitest'
import {bikes, courseLength, courses, isOriginal, tracks} from '../src/config/catalog'
import {configFor, initialRace, neutral} from '../src/config/race'
import {Metrics} from '../src/app/metrics'
import {createRoad} from '../src/core/road'
import {raceUpdate} from '../src/core/simulate'
import {steeringForCurve} from '../src/core/physics'
import {readRoad} from '../src/core/rivals/roadcraft'
import {sprintDistance} from '../src/core/modes/race'
import type {BikeId,Course,Road,TrackId,Selection} from '../src/core/types'

const routes=Object.keys(tracks) as TrackId[], fleet=Object.keys(bikes) as BikeId[]
const json=(row:unknown)=>JSON.stringify(row,(_,v)=>typeof v==='number'?+v.toFixed(4):v)
for(const track of routes)for(const course of Object.keys(courses) as Course[]){
  it(track+' '+course+' 校验接缝、扳手、里程和三档难度的发车名单',()=>{
    const road=createRoad({track,course}), length=courseLength(track,course)
    expect(road.length).toBe(length)
    expect(road.repairs?.map(p=>p.s)).toEqual(course==='long'?[Math.round(length/3),Math.round(length*2/3)]:[])
    for(const stop of road.repairs!){
      expect(Math.sign(stop.d)).toBe(stop.s<length/2?1:-1)
      for(const d of [-180,-120,-60,0,40]){
        const lane=road.sample(stop.s+d)
        expect(lane.safe && !lane.landing && !lane.tunnel).toBe(true)
        expect(Math.abs(stop.d)+.9).toBeLessThan(lane.width/2)
      }
    }
    for(const m of road.landmarks!){
      const a=road.sample(m.s-.01),b=road.sample(m.s+.01)
      expect(b.zone).toBe(m.zone)
      expect(Math.hypot(b.center.x-a.center.x,b.center.y-a.center.y,b.center.z-a.center.z)).toBeCloseTo(.02,5)
      for(const key of ['heading','slope','width','grip'] as const)
        expect(Math.abs((a[key]??1)-(b[key]??1))).toBeLessThan(.001)
    }
    for(const bike of fleet)for(const difficulty of ['casual','standard','challenge'] as const){
      const config=configFor(42,difficulty,true,{track,course,bike}),s=initialRace(1,config)
      expect(config.length).toBe(road.length)
      expect(s.riders).toHaveLength(29)
      expect(s.riders[0]).toMatchObject({bike,rank:19})
      expect(new Set(s.riders.slice(1).map(r=>r.bike)).size).toBe(isOriginal(config)?1:5)
    }
    if(process.env.MATRIX_REPORT)console.log('route-map '+json({track,course,length,landmarks:road.landmarks,
      sprint:length-sprintDistance(length),repairs:road.repairs}))
  })
}

/** 每步只给出转向、自动给油和刹车。主动走两次扳手线路，不改车辆或对手状态。 */
function run(road:Road, choice:Selection, seed:number){
  const s=initialRace(1,configFor(seed,'standard',true,choice)), p=s.riders[0]
  const update=raceUpdate(road), metrics=new Metrics(), sprint=new Set<number>()
  const repairs:number[]=[], incidents:{zone:string;m:number}[]=[]
  let brakes=0,boost=0,maxHeight=0,aiRepairs=0,gear=0,nitro=0,sprints=0,finishes=0
  while(!s.result && s.step<60*960){
    const lane=road.sample(p.s+p.speed*.13)
    const look=readRoad(road,p,lane,road.sample(p.s+p.speed*1.25))
    const input=neutral(++s.step)
    const wrench=s.repairs.find(r=>r.s>p.s && r.s-p.s<160)
    const target=wrench?wrench.d*Math.min(1,(160-wrench.s+p.s)/75):0
    input.automatic=true
    const steer=steeringForCurve(p.speed,lane.curvature,p.bike,lane.grip)
    input.steer=Math.max(-1,Math.min(1,steer+(target-p.d)*.33-p.yaw*2.35-p.steer*.05))
    input.brake=p.speed>look.cap+.5?1:0
    input.throttle=+!input.brake
    if(input.brake)brakes++
    update(s,input,(kind,id,data)=>{
      if(kind==='repairPickup'){
        if(!id)repairs.push(data!.value!)
        else aiRepairs++
      }
      if(id!==0)return
      if(kind==='pickup')gear++
      if(kind==='nitroPickup')nitro++
      if(kind==='boost')boost++
      if(kind==='finish')finishes++
      if(kind==='sprint')sprints++
      if(kind==='crash')incidents.push({zone:lane.zone,m:Math.round(p.s)})
    })
    maxHeight=Math.max(maxHeight,p.h)
    metrics.observe(s)
    if(p.s>=road.length-sprintDistance(road.length)){
      for(const r of s.riders)if(r.id && !r.retired && r.finishTime===null && Math.abs(r.s-p.s)<45)sprint.add(r.id)
    }
  }
  const sections=metrics.report().sections
  const row={...choice,seed,reason:s.result?.reason,distance:s.result?.distance,time:s.result?.time,
    rank:s.result?.rank,crashes:p.crashes,durability:p.durability,brakingSeconds:brakes/60,maxHeight,
    repairs,aiRepairs,gear,nitro,boost,sprints,finishes,incidents,sprintRivals:sprint.size,sections}
  console.log('route-data '+json(row))
  expect(s.result).toBeTruthy()
  if(s.result?.reason==='finish'){
    expect([s.result.distance,sprints,finishes]).toEqual([road.length,1,1])
  }
  return row
}

for(const track of routes)it.runIf(process.env.MATRIX_REPORT && (!process.env.MATRIX_TRACK||process.env.MATRIX_TRACK===track))(
  track+' 五车三程完整驾驶与快速赛换种子复测',()=>{
    for(const course of ['express','quick','long'] as const){
      const road=createRoad({track,course})
      for(const bike of fleet){
        const race=(seed:number)=>run(road,{track,course,bike},seed)
        const rows=(course==='quick'?[42,4219,621]:[42]).map(race)
        if(!rows.some(row=>row.reason==='finish'))rows.push(race(12345))
        expect.soft(rows.some(row=>row.reason==='finish'),course+' '+bike).toBe(true)
      }
    }
  },900_000)
