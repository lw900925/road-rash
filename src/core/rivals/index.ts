import { neutral } from '../../config/race'
import { roster } from '../../config/roster'
import { steeringForCurve } from '../physics'
import { FIRST_BEND_END } from '../road'
import { createTraffic } from '../traffic'
import { DT, type Emit, type InputFrame, type RaceState, type RiderState, type Road, type Side } from '../types'

const clamp = (x:number, low:number, high:number) => Math.max(low,Math.min(x,high))
const SPRINT = 800
const tactics = {
  casual:    {pace:-1, warning:.75, interval:10, retry:17, look:2.4, curve:1.2},
  standard:  {pace: 0, warning:.55, interval: 6, retry:12, look:2.1, curve:1},
  challenge: {pace: .7,warning:.42, interval: 4, retry: 8, look:1.9, curve:.75}
}

type Pilot = { lane:number; offset:number; adjustment:number; retryAt:number; releaseUntil:number; along:number }
type Duel = { id:number; start:number; side:number; warning:number|null; fired:boolean }
function pilot(state:RaceState, r:RiderState):Pilot {
  const seed = (Math.imul(state.random.rivals, 1664525) + 1013904223) >>> 0
  state.random.rivals = seed
  return {lane:r.d, offset:seed/4294967296 * Math.PI*2, adjustment:0, retryAt:0, releaseUntil:0, along:0}
}

function conserve(r:RiderState,road:Road) {
  return r.stamina < 25 && r.s < road.length-SPRINT
}
function running(r:RiderState) {
  return !r.retired && r.finishTime===null
}
function canApproach(s:RaceState,r:RiderState,road:Road) {
  const p=s.riders[0]
  if (!r.activeRival || !running(r) || !running(p) || conserve(r,road) ||
      p.s<FIRST_BEND_END || r.s<FIRST_BEND_END || Math.abs(r.s-p.s)>8 ||
      Math.abs(r.speed-p.speed)>3 || p.speed<25 || Math.abs(p.d)>4.5 ||
      p.boosting || p.brake || p.stun || p.recovery || p.protection ||
      r.hitCooldown || r.stun || r.recovery || r.protection || p.h>.2 || r.h>.2 || s.config.length-p.s<75) return false
  if (s.police.some(c=>!c.recovery && Math.abs(c.s-p.s)<13) ||
      s.traffic.some(c=>Math.abs(c.s-p.s)<75 &&
        (Math.abs(c.d-p.d)<c.width/2+2 || Math.abs(c.d-r.d)<c.width/2+2))) return false
  for (const pos of [p.s, r.s, p.s+p.speed*.7, p.s+p.speed*1.4]) {
    const lane=road.sample(pos)
    if (lane.width<13.5 || !lane.safe || Math.abs(lane.curvature)>.00165) return false
  }
  return true
}

function passSide(r:RiderState,p:RiderState) {
  return Math.abs(r.s-p.s)>5 && Math.abs(r.d-p.d)<1.3 ? (p.d>0?-1:1) : (r.d>=p.d?1:-1)
}

// 每次只有一个主动型占用预警。锁定靠拢侧，避免两车重叠时突然横穿玩家。
function inRange(p:RiderState,r:RiderState,side:number) {
  const gap=(r.d-p.d)*side
  return Math.abs(p.s-r.s)<=1.45 && gap>=1 && gap<=2 && Math.abs(p.speed-r.speed)<1.7
}

function challenger(s:RaceState, pilots:Pilot[], road:Road):Duel|null {
  const p=s.riders[0]
  let best: RiderState|undefined, distance=Infinity
  for (const r of s.riders) {
    if (!r.activeRival || r.action || s.time<Math.max(pilots[r.id].retryAt,pilots[r.id].releaseUntil) || !canApproach(s,r,road)) continue
    const cost=Math.abs(p.s-r.s)+.45*Math.abs(Math.abs(p.d-r.d)-1.45)
    if (cost<distance) { best=r; distance=cost }
  }
  return best ? {id:best.id, start:s.time, side:passSide(best,p), warning:null, fired:false} : null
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

function controls(s:RaceState, r:RiderState, ai:Pilot, road:Road, duel:Duel|null, chase:boolean, bikes:RiderState[]):InputFrame {
  const p=s.riders[0], input=neutral(s.step), racer=roster[r.id-1]
  const tuning=tactics[s.config.difficulty]
  const lane=road.sample(r.s+r.speed*.13)
  const ahead=road.sample(r.s+r.speed*1.25)
  const curve=Math.max(Math.abs(lane.curvature), Math.abs(ahead.curvature))
  const ds=p.s-r.s
  // 按自身里程改变后半程速度。动态调整只作用于巡航目标，最后 800 米逐渐撤去。
  const reserve=racer.reserve*clamp((r.s-3500)/600,0,1)
  const cornerCost=r.style==='technical'?350:r.style==='leader'?500:1450
  const natural=racer.speed+tuning.pace+reserve+1.65*Math.sin(ai.offset+s.time*.52)
    - Math.max(0,curve-.002)*cornerCost*tuning.curve
  const weight=chase ? clamp((road.length-r.s)/SPRINT,0,1) : 0
  const approach=p.speed+clamp(ds*.72,-2.4,2.4)
  // 常规追赶取 2.5%，避免二十人都挤在同一小段内。只有轮到的主动型可用满 5%。
  const delta=duel ? approach/natural-1 : clamp(ds/340,-.025,.025)
  ai.adjustment += (clamp(delta,-.05,.05)-ai.adjustment)*DT*(duel?5:1.7)
  let targetSpeed=natural*(1+ai.adjustment*weight)

  const side=duel?.side??passSide(r,p)
  const passing=Math.abs(ds)<8 && s.time>=ai.retryAt && !p.recovery && !p.protection &&
    !p.brake && !p.boosting && Math.abs(p.d)<4 && curve<.0038
  const keepClear=conserve(r,road) && Math.abs(ds)<13
  // 技术型提前向弯心靠，防守型提前占住己侧空位，领先型更倾向保留线路。
  const line=racer.line+Math.sin(s.time*.37+ai.offset)*.64
  const desired=keepClear || s.time<ai.releaseUntil ? p.d+side*3.2
    : duel || passing ? p.d+side*1.46
    : r.style==='technical' ? line*.63+clamp(ahead.curvature*710,-2,2)
    : r.style==='defensive' && ds<0 && ds>-18 ? p.d+side*1.65 : line
  if ((s.step+r.id)%6===0) ai.lane=chooseLane(s,r,clamp(desired,-4.65,4.65),ai.lane,bikes)
  let target=ai.lane
  for (const v of bikes) {
    if (v===r) continue
    const gap=v.s-r.s
    // 玩家从后方追近时也要给出横移时间，尤其是同一道上相差十多公里时速时。
    if (Math.abs(gap)<4 || v.id===0 && gap<0 && gap>-4-Math.max(0,v.speed-r.speed)*1.1) {
      if (r.d>=v.d) target=Math.max(target,v.d+1.18)
      else target=Math.min(target,v.d-1.18)
    }
    if(gap>0 && Math.abs(v.d-r.d)<1.04 && gap<3.6+Math.max(0,r.speed-v.speed)*.45)
      targetSpeed=Math.min(targetSpeed,v.speed-2)
  }
  // 被并排车手堵在外侧且前方有来车时，先收油落到相邻车手身后，再向内让道。
  for (const car of s.traffic) {
    const gap=car.s-r.s, closing=Math.max(0,r.speed-car.speed)
    if(gap < -car.length/2-2 || gap > car.length/2+2+closing*tuning.look) continue
    const side=Math.sign(car.d), clear=Math.abs(car.d)-car.width/2-.92
    if(side*target<=clear) continue
    if(bikes.some(v=>v!==r && Math.abs(v.s-r.s)<4.3 && Math.abs(v.d-side*clear)<1.08)){
      targetSpeed=Math.min(targetSpeed,r.speed-3)
    }else target=side*clear
  }
  const lateralSpeed=r.speed*Math.sin(r.yaw)
  const steer=steeringForCurve(r.speed,lane.curvature)+(target-r.d)*.29-lateralSpeed*.042
  input.steer=clamp(steer,-1,1)
  for (const c of s.traffic) {
    if (c.s>r.s && c.speed>0 && Math.abs(c.d-r.d)<c.width/2+.66 &&
        c.s-r.s<c.length/2+3.6+Math.max(0,r.speed-c.speed)*.75) targetSpeed=Math.min(targetSpeed,c.speed)
  }
  const error=targetSpeed-r.speed
  input.throttle=clamp(.66+(r.speed-44)*.047+lane.slope*1.8+error*.5,0,1)
  input.brake=clamp((-error-1.2)*.18,0,.88)
  input.nitro=!input.brake && r.nitro>0 && curve<.001 &&
    ((r.style==='leader' && r.s>road.length-550) ||
     (chase && r.activeRival && !p.boosting && r.s>1200 && ds>20 && ds<60 && r.speed>42 && p.speed>46 && r.speed<55))
  return input
}

export function createPack(road:Road, chase?:boolean) {
  const pilots:Pilot[]=[]
  let duel:Duel|null=null, nextDuel=0
  const traffic=createTraffic(road)
  function decide(state:RaceState, emit:Emit):InputFrame[] {
    const p=state.riders[0], time=state.time, tuning=tactics[state.config.difficulty]
    // 玩家反击会清除预备姿态。先读上一步的结果，再更新本步信号。
    const interrupted=duel && duel.warning!==null && !duel.fired && !state.riders[duel.id].telegraph
    p.warning=null
    const frames:InputFrame[]=[neutral(state.step)]
    const bikes=[...state.riders,...state.police].filter(running)
    for(const r of state.riders) {
      if(!r.id) continue
      const ai=pilots[r.id] ??= pilot(state,r)
      r.telegraph=null
      const along=Math.abs(p.s-r.s)<=1.5 && Math.abs(p.d-r.d)<=2.15
      ai.along=along?ai.along+DT:0
      if(ai.along>1.85 && ai.along<=1.85+DT && time>=ai.releaseUntil && duel?.id!==r.id) {
        ai.releaseUntil=time+3.2
      }
    }
    if(!duel && time>=nextDuel && state.phase==='racing') duel=challenger(state,pilots,road)
    if(duel) {
      const r=state.riders[duel.id], ai=pilots[r.id]
      const expired=duel.warning===null ? time-duel.start>=5 :
        !inRange(p,r,duel.side) || time-duel.warning>=1.5
      if (interrupted || expired || state.phase!=='racing' || !canApproach(state,r,road)) {
        ai.retryAt=time+(duel.fired?tuning.retry:3)
        ai.releaseUntil=time+2.5
        nextDuel=time+(duel.fired?tuning.interval:1)
        duel=null
      }
    }
    for(const r of state.riders) {
      if (!r.id) continue
      const active=duel?.id===r.id?duel:null
      const eligible=state.phase==='racing' && !r.recovery && running(r)
      const input=frames[r.id]=eligible ? controls(state,r,pilots[r.id],road,active,chase??state.config.chase,bikes):neutral(state.step)
      if(!active || active.fired || !inRange(p,r,active.side)) continue
      const from:Side=active.side<0?'left':'right'
      const side:Side=from==='left'?'right':'left'
      if(active.warning===null) {
        active.warning=time
        emit('warning',r.id,{side:from,target:p.id,item:r.item})
      }
      if(time-active.warning+1e-9<tuning.warning) {
        p.warning=from
        r.telegraph=side
      } else {
        input.actions.push({id:1_000_000_000+state.step*100+r.id, timeMs:time*1000,
          side,kind:r.item || r.id%4===0?'short':'long'})
        active.fired=true
      }
    }
    return frames
  }
  return {decide,traffic}
}
