import { bikes as specs, isOriginal } from '../../config/catalog'
import { neutral } from '../../config/race'
import { roster } from '../../config/roster'
import { sprintDistance } from '../modes/race'
import { steeringForCurve } from '../physics'
import { bikeSpacing, readRoad } from './roadcraft'
import { FRONT, HOLD, intensity } from './endless'
import { approach, attack, pilot, revenge, running, tactics, takesRisk, type Pilot } from './tactics'
import { createTraffic } from '../traffic'
import { DT, type Emit, type InputFrame, type RaceState, type RiderState, type Road } from '../types'

const clamp = (x:number, low:number, high:number) => Math.max(low,Math.min(x,high))
// 维修侧线可争取，但不可横穿并排车。到达时间接近时让前车先过。
function repairLane(s:RaceState,r:RiderState,nearby:RiderState[],sight:number) {
  if(r.durability>75 || r.action || r.telegraph || r.protection || r.stun || r.h>.1) return
  for(const point of s.repairs) {
    const gap=point.s-r.s
    if(gap<=0 || gap>Math.min(sight,Math.max(42,3*r.speed)) || point.claimed.includes(r.id))continue
    const eta=gap/Math.max(1,r.speed)
    if(Math.abs(point.d-r.d)>.9+eta*3)continue
    const busy=nearby.some(v=>{
      if(v===r || Math.abs(v.s+v.speed*eta-point.s)>=6)return false
      if(Math.abs(v.d-point.d)<1.3)return true
      return v.durability<=75 && (v.s>r.s || v.s===r.s && v.id<r.id)
    })
    if(!busy)return point.d
  }
}

function passSide(r:RiderState,p:RiderState) {
  return Math.abs(r.s-p.s)>5 && Math.abs(r.d-p.d)<1.3 ? (p.d>0?-1:1) : (r.d>=p.d?1:-1)
}

// 候选路线既要能容下车身，横移途中也不能穿过已经并行的车辆。
function chooseLane(s:RaceState, r:RiderState, desired:number, last:number, bikes:RiderState[], edge:number) {
  const candidates=[desired,last,-4.6,-3.2,-1.65,0,1.65,3.2,4.6]
  let choice=last, best=Infinity
  const look=tactics[s.config.difficulty].look
  for (const candidate of candidates) {
    const d=clamp(candidate,-edge,edge)
    let cost=Math.abs(d-desired)+.25*Math.abs(d-last)+.15*Math.abs(d-r.d)
    for (const obj of bikes) {
      if (obj===r) continue
      const gap=obj.s-r.s, closing=r.speed-obj.speed
      if (gap < -4-Math.max(0,-closing)*1.4 || gap > 6+Math.max(0,closing)*look) continue
      if (Math.abs(gap)<4.5 && (obj.d-r.d)*(obj.d-d)<0) cost+=90
      const buffer=obj.protection || obj.recovery ? 2.3 : bikeSpacing(r,obj)+.46
      const overlap=buffer-Math.abs(obj.d-d)
      if(overlap>0) cost+=12+15*overlap
    }
    for (const car of s.traffic) {
      const gap=car.s-r.s, half=car.length/2+2
      if(gap < -half || gap > half+Math.max(0,r.speed-car.speed)*look) continue
      const overlap=car.width/2+(specs[r.bike].width/2+.6)-Math.abs(car.d-d)
      if(overlap>0) cost+=60+20*overlap
    }
    if(cost<best){choice=d;best=cost}
  }
  return choice
}

function controls(s:RaceState, r:RiderState, ai:Pilot, road:Road, chase:boolean, bikes:RiderState[],
    input:InputFrame, rival:RiderState|undefined) {
  const p=s.riders[0], racer=roster[r.id-1]
  const tuning=tactics[s.config.difficulty]
  const lane=road.sample(r.s+r.speed*.13)
  const ahead=road.sample(r.s+r.speed*1.25)
  const curve=Math.max(Math.abs(lane.curvature), Math.abs(ahead.curvature))
  const along=Math.abs(r.s-p.s)<=1.5 && Math.abs(r.d-p.d)<=2.2
  ai.along=along?ai.along+DT:0
  if(ai.along>=2.25 && s.time>=ai.releaseUntil && s.duel.target!==r.id)ai.releaseUntil=s.time+2.8
  const route=isOriginal(s.config) ? undefined : readRoad(road,r,lane,ahead)
  const pressure=route?.pressure??1
  const sprint=s.endless ? 0:sprintDistance(road.length)
  const reach=s.endless ? pressure*intensity(s)
    : route && pressure>=.75 && r.s>=road.length-sprint ? pressure*1.2 : pressure
  const target=approach(s,r,ai,rival,reach)
  const other=target??p, ds=other.s-r.s
  const repair=route && pressure>0 ? repairLane(s,r,bikes,lane.sight??425) : undefined
  const risk=repair===undefined && pressure>=.75 && target && takesRisk(r,target)
  // 按自身里程改变后半程速度。跟速和追赶都限制在自然巡航的 ±5%，冲刺区内淡出。
  const reserve=s.endless ? 0:racer.reserve*clamp((r.s-road.length*.4375)/(road.length*.075),0,1)
  const cornerCost=r.style==='technical'?350:r.style==='leader'?500:1100
  // 无尽远处保留一批低速巡航的车手，玩家追近后再逐渐恢复个人节奏。
  const cruise=s.endless && !rival && r.style!=='leader'
    ? racer.speed-(racer.speed-37)*clamp((r.s-p.s-35)/120,0,1) : racer.speed
  const natural=cruise+tuning.pace+reserve+1.8*Math.sin(ai.offset+s.time*.47)
    - Math.max(0,curve-.002)*cornerCost*tuning.curve
  const weight=!chase ? 0 : s.endless ? 1 : clamp((road.length-r.s)/sprint,0,1)
  const closing=other.speed+clamp(ds*.92,-2.6,2.6)
  const limit=r.activeRival ? .05 : .03
  const delta=target ? closing/natural-1 : clamp(ds/290,-limit,limit)
  ai.adjustment += (clamp(delta,-.05,.05)-ai.adjustment)*DT*(target?7:1.7)
  let targetSpeed=Math.min(route?.cap??Infinity,natural*(1+ai.adjustment*weight))
  const side=passSide(r,other)
  const line=racer.line+Math.sin(s.time*.37+ai.offset)*.64
  const desired=repair!==undefined ? repair
    : target ? target.d+side*1.46
    : s.time<ai.releaseUntil && Math.abs(ds)<7 ? p.d+side*3.1
    : r.style==='technical' ? line*.63+clamp(ahead.curvature*710,-2,2)
    : pressure>=.75 && r.style==='defensive' && ds<0 && ds>-18 ? p.d+side*1.65 : line
  const edge=route?.edge??4.65
  if ((s.step+r.id)%6===0) ai.lane=chooseLane(s,r,clamp(desired,-edge,edge),ai.lane,bikes,edge)
  let aim=risk ? clamp(desired,-lane.width/2,lane.width/2):ai.lane
  for (const v of bikes) {
    if (v===r || (risk && v.style==='police' && v!==target)) continue
    const gap=v.s-r.s
    // 允许冒险超车，仍为正在并行的车辆预留真实车宽。
    if (Math.abs(gap)<4 || v.id===0 && gap<0 && gap>-4-Math.max(0,v.speed-r.speed)*1.1) {
      const clear=route ? bikeSpacing(r,v)+.38 : 1.14
      if (r.d>=v.d) aim=Math.max(aim,v.d+clear)
      else aim=Math.min(aim,v.d-clear)
    }
    if(gap>0 && Math.abs(v.d-r.d)<bikeSpacing(r,v)+.28 && gap<3.6+Math.max(0,r.speed-v.speed)*.45)
      targetSpeed=Math.min(targetSpeed,v.speed-2)
  }
  if(!risk) {
    const half=specs[r.bike].width/2
    for (const car of s.traffic) {
      const gap=car.s-r.s, closing=Math.max(0,r.speed-car.speed)
      if(gap < -car.length/2-2 || gap > car.length/2+2+closing*tuning.look) continue
      const side=Math.sign(car.d), clear=Math.abs(car.d)-car.width/2-(half+.54)
      if(side*aim>clear) {
        if(bikes.some(v=>v!==r && Math.abs(v.s-r.s)<4.3 && Math.abs(v.d-side*clear)<bikeSpacing(r,v)+.32))
          targetSpeed=Math.min(targetSpeed,r.speed-3)
        else aim=side*clear
      }
      if (gap>0 && car.speed>0 && Math.abs(car.d-r.d)<car.width/2+(half+.28) &&
        gap<car.length/2+3.6+closing*.75) targetSpeed=Math.min(targetSpeed,car.speed)
    }
  }
  if(route)aim=clamp(aim,-edge,edge)
  const lateralSpeed=r.speed*Math.sin(r.yaw)
  const steer=steeringForCurve(r.speed,lane.curvature,r.bike,lane.grip)+(aim-r.d)*.29-lateralSpeed*.042
  input.steer=clamp(steer,-1,1)
  const error=targetSpeed-r.speed
  input.throttle=clamp(.66+(r.speed-44)*.047+lane.slope*1.8+error*.5,0,1)
  input.brake=clamp((-error-1.2)*.18,0,.88)
  // 追击和争冠共用车手自身的氮气储备，油门、制动和消耗都交给物理模块。
  const chased=rival??p, gap=chased.s-r.s
  const pursuit=chase && !p.boosting && gap>5 && gap<(rival?180:95) && r.speed>36 &&
    (!!rival || (r.activeRival && r.s>(s.endless ? 1000:road.length*.2) && p.speed>45)) && r.speed<Math.min(56,chased.speed+3.2)
  const dash=!s.endless && r.style==='leader' && r.s>road.length-sprint*.6875
  input.nitro=!input.brake && r.nitro>0 && (!route || route.boost) && (dash || pursuit)
}

export function createPack(road:Road, chase?:boolean) {
  const pilots=new WeakMap<RiderState,Pilot>()
  const traffic=createTraffic(road)
  function decide(state:RaceState, emit:Emit):InputFrame[] {
    const frames:InputFrame[]=[neutral(state.step)]
    const bikes=[...state.riders,...state.police].filter(running)
    for(const r of state.riders) {
      if(!r.id)continue
      let ai=pilots.get(r)
      if(!ai){ai=pilot(state,r);pilots.set(r,ai)}
      const frame=frames[r.id]=neutral(state.step)
      if(state.endless && (r.s-state.riders[0].s>FRONT || state.riders[0].s-r.s>HOLD)){
        // 玩家停车或没有安全入场位置时，在视野外减速等待，避免驶出采样窗口。
        frame.brake=1
        continue
      }
      const rival=revenge(state,r)
      attack(state,r,ai,frame,emit,rival,bikes)
      if(state.phase==='racing' && !r.recovery && running(r))
        controls(state,r,ai,road,chase??state.config.chase,bikes,frame,rival)
    }
    return frames
  }
  return {decide,traffic}
}
