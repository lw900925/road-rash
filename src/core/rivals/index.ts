import { neutral } from '../../config/race'
import { roster } from '../../config/roster'
import { steeringForCurve } from '../physics'
import { approach, attack, pilot, revenge, running, tactics, takesRisk, type Pilot } from './tactics'
import { createTraffic } from '../traffic'
import { DT, type Emit, type InputFrame, type RaceState, type RiderState, type Road } from '../types'

const clamp = (x:number, low:number, high:number) => Math.max(low,Math.min(x,high))
const SPRINT = 800

function passSide(r:RiderState,p:RiderState) {
  return Math.abs(r.s-p.s)>5 && Math.abs(r.d-p.d)<1.3 ? (p.d>0?-1:1) : (r.d>=p.d?1:-1)
}

// 候选路线既要能容下车身，横移途中也不能穿过已经并行的车辆。
function chooseLane(s:RaceState, r:RiderState, desired:number, last:number, bikes:RiderState[]) {
  const candidates=[desired,last,-4.6,-3.2,-1.65,0,1.65,3.2,4.6]
  let choice=last, best=Infinity
  const look=tactics[s.config.difficulty].look
  for (const d of candidates) {
    let cost=Math.abs(d-desired)+.25*Math.abs(d-last)+.15*Math.abs(d-r.d)
    for (const obj of bikes) {
      if (obj===r) continue
      const gap=obj.s-r.s, closing=r.speed-obj.speed
      if (gap < -4-Math.max(0,-closing)*1.4 || gap > 6+Math.max(0,closing)*look) continue
      if (Math.abs(gap)<4.5 && (obj.d-r.d)*(obj.d-d)<0) cost+=90
      const buffer=obj.protection || obj.recovery ? 2.3 : 1.22
      const overlap=buffer-Math.abs(obj.d-d)
      if(overlap>0) cost+=12+15*overlap
    }
    for (const car of s.traffic) {
      const gap=car.s-r.s, half=car.length/2+2
      if(gap < -half || gap > half+Math.max(0,r.speed-car.speed)*look) continue
      const overlap=car.width/2+.98-Math.abs(car.d-d)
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
  const target=approach(s,r,ai,rival)
  const other=target??p, ds=other.s-r.s
  const risk=target && takesRisk(r,target)
  // 按自身里程改变后半程速度。跟速和追赶都限制在自然巡航的 ±5%，最后 800 米淡出。
  const reserve=racer.reserve*clamp((r.s-3500)/600,0,1)
  const cornerCost=r.style==='technical'?350:r.style==='leader'?500:1100
  const natural=racer.speed+tuning.pace+reserve+1.8*Math.sin(ai.offset+s.time*.47)
    - Math.max(0,curve-.002)*cornerCost*tuning.curve
  const weight=chase ? clamp((road.length-r.s)/SPRINT,0,1) : 0
  const closing=other.speed+clamp(ds*.92,-2.6,2.6)
  const limit=r.activeRival ? .05 : .03
  const delta=target ? closing/natural-1 : clamp(ds/290,-limit,limit)
  ai.adjustment += (clamp(delta,-.05,.05)-ai.adjustment)*DT*(target?7:1.7)
  let targetSpeed=natural*(1+ai.adjustment*weight)
  const side=passSide(r,other)
  const line=racer.line+Math.sin(s.time*.37+ai.offset)*.64
  const desired=target ? target.d+side*1.46
    : s.time<ai.releaseUntil && Math.abs(ds)<7 ? p.d+side*3.1
    : r.style==='technical' ? line*.63+clamp(ahead.curvature*710,-2,2)
    : r.style==='defensive' && ds<0 && ds>-18 ? p.d+side*1.65 : line
  if ((s.step+r.id)%6===0) ai.lane=chooseLane(s,r,clamp(desired,-4.65,4.65),ai.lane,bikes)
  let aim=risk ? clamp(desired,-lane.width/2,lane.width/2):ai.lane
  for (const v of bikes) {
    if (v===r || (risk && v.style==='police' && v!==target)) continue
    const gap=v.s-r.s
    // 允许冒险超车，仍为正在并行的车辆预留真实车宽。
    if (Math.abs(gap)<4 || v.id===0 && gap<0 && gap>-4-Math.max(0,v.speed-r.speed)*1.1) {
      if (r.d>=v.d) aim=Math.max(aim,v.d+1.14)
      else aim=Math.min(aim,v.d-1.14)
    }
    if(gap>0 && Math.abs(v.d-r.d)<1.04 && gap<3.6+Math.max(0,r.speed-v.speed)*.45)
      targetSpeed=Math.min(targetSpeed,v.speed-2)
  }
  if(!risk) {
    for (const car of s.traffic) {
      const gap=car.s-r.s, closing=Math.max(0,r.speed-car.speed)
      if(gap < -car.length/2-2 || gap > car.length/2+2+closing*tuning.look) continue
      const side=Math.sign(car.d), clear=Math.abs(car.d)-car.width/2-.92
      if(side*aim>clear) {
        if(bikes.some(v=>v!==r && Math.abs(v.s-r.s)<4.3 && Math.abs(v.d-side*clear)<1.08))
          targetSpeed=Math.min(targetSpeed,r.speed-3)
        else aim=side*clear
      }
      if (gap>0 && car.speed>0 && Math.abs(car.d-r.d)<car.width/2+.66 &&
        gap<car.length/2+3.6+closing*.75) targetSpeed=Math.min(targetSpeed,car.speed)
    }
  }
  const lateralSpeed=r.speed*Math.sin(r.yaw)
  const steer=steeringForCurve(r.speed,lane.curvature)+(aim-r.d)*.29-lateralSpeed*.042
  input.steer=clamp(steer,-1,1)
  const error=targetSpeed-r.speed
  input.throttle=clamp(.66+(r.speed-44)*.047+lane.slope*1.8+error*.5,0,1)
  input.brake=clamp((-error-1.2)*.18,0,.88)
  // 追击和争冠共用车手自身的氮气储备，油门、制动和消耗都交给物理模块。
  const chased=rival??p, gap=chased.s-r.s
  const pursuit=chase && !p.boosting && gap>5 && gap<(rival?180:95) && r.speed>36 &&
    (!!rival || (r.activeRival && r.s>1600 && p.speed>45)) && r.speed<Math.min(56,chased.speed+3.2)
  input.nitro=!input.brake && r.nitro>0 && ((r.style==='leader' && r.s>road.length-550) || pursuit)
}

export function createPack(road:Road, chase?:boolean) {
  const pilots:Pilot[]=[]
  const traffic=createTraffic(road)
  function decide(state:RaceState, emit:Emit):InputFrame[] {
    const frames:InputFrame[]=[neutral(state.step)]
    const bikes=[...state.riders,...state.police].filter(running)
    for(const r of state.riders) {
      if(!r.id)continue
      const ai=pilots[r.id] ??= pilot(state,r)
      const frame=frames[r.id]=neutral(state.step)
      const rival=revenge(state,r)
      attack(state,r,ai,frame,emit,rival,bikes)
      if(state.phase==='racing' && !r.recovery && running(r))
        controls(state,r,ai,road,chase??state.config.chase,bikes,frame,rival)
    }
    return frames
  }
  return {decide,traffic}
}
