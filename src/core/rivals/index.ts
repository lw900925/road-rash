import { neutral } from '../../config/race'
import { steeringForCurve } from '../physics'
import { FIRST_BEND_END } from '../road'
import { createTraffic } from '../traffic'
import { DT, type Emit, type InputFrame, type RaceState, type RiderState, type Road, type Side } from '../types'

const clamp = (x:number, low:number, high:number) => Math.max(low,Math.min(x,high))
// 车型相同，巡航速度（米/秒）和常走的位置按参赛车手编号区分。
const pace = [0, 51.1, 48.3, 46.25, 49.8, 42.8, 44.4, 40.5]
const SPRINT = 800
const lines = [0, -2.5, 3, -3.6, .1, -.9, -.25, 3.9]
type Pilot = { lane:number; offset:number; adjustment:number; warnAt:number|null; retryAt:number; along:number; releaseUntil:number }

function pilot(state:RaceState, r:RiderState):Pilot {
  const seed = (Math.imul(state.random.rivals, 1664525) + 1013904223) >>> 0
  state.random.rivals = seed
  return {lane:r.d, offset:seed/4294967296 * Math.PI*2, adjustment:0, warnAt:null, retryAt:0, along:0, releaseUntil:0}
}

function conserve(r:RiderState,road:Road) {
  return r.stamina < 25 && r.s < road.length-SPRINT
}

function canApproach(s:RaceState,r:RiderState,road:Road) {
  const p=s.riders[0]
  if (!r.activeRival || conserve(r,road) || p.s < FIRST_BEND_END || r.s < FIRST_BEND_END ||
      Math.abs(r.s-p.s)>22 || Math.abs(r.speed-p.speed)>5 || p.speed<25 ||
      Math.abs(p.d)>4.5 || p.boosting || p.brake || p.stun || p.recovery || p.protection ||
      r.action || r.stun || r.recovery || r.protection || r.finishTime!==null ||
      p.h>.2 || r.h>.2 || s.config.length - p.s < 75) return false
  if (s.traffic.some(c=>Math.abs(c.s-p.s)<75 &&
      (Math.abs(c.d-p.d)<2.9 || Math.abs(c.d-r.d)<2.9))) return false
  for (const pos of [p.s, r.s, p.s+p.speed*.7, p.s+p.speed*1.4]) {
    const lane=road.sample(pos)
    if (lane.width<13.5 || !lane.safe || Math.abs(lane.curvature)>.00165) return false
  }
  return true
}

// 每隔几步检查目前的行驶路线和两侧备选位置。避免横穿并排者，限速跟随来不及避开的慢车。
function chooseLane(s:RaceState, r:RiderState, desired:number, last:number) {
  const candidates = [desired, last, -4.6,-3.2,-1.65,0,1.65,3.2,4.6]
  let choice = last, best = Infinity
  const obstacles = [...s.riders, ...s.traffic]
  for (const d of candidates) {
    let cost = Math.abs(d-desired) + .25*Math.abs(d-last) + .15*Math.abs(d-r.d)
    for (const obj of obstacles) {
      if (obj===r || ('finishTime' in obj && obj.finishTime!==null)) continue
      const gap=obj.s-r.s, closing=r.speed-obj.speed
      const buffer='width' in obj ? obj.width/2+.98 :
        obj.protection || obj.recovery ? 2.3 : 1.16
      if (gap < -4 || gap > 6+Math.max(0,closing)*2.1) continue
      if (Math.abs(gap)<4.5 && (obj.d-r.d)*(obj.d-d)<0) cost+=90
      const overlap=buffer-Math.abs(obj.d-d)
      if (overlap>0) cost+=12+15*overlap
    }
    if (cost < best) {choice=d;best=cost}
  }
  return choice
}

function controls(s:RaceState, r:RiderState, ai:Pilot, road:Road, engage:boolean, chase:boolean):InputFrame {
  const p=s.riders[0], input=neutral(s.step)
  const lane=road.sample(r.s+r.speed*.13)
  const ahead=road.sample(r.s+r.speed*1.25)
  const curve=Math.max(Math.abs(lane.curvature), Math.abs(ahead.curvature))
  const ds=p.s-r.s
  // 车手保留各自的巡航能力。速度差修正不超过 5%，进入冲刺逐渐撤去。
  // 风帆前程保守，峡谷后半段逐渐提速，到坡顶前保持新的巡航节奏。与玩家名次和位置无关。
  const reserve=r.id===6 ? 2.2*clamp((r.s-3700)/1200,0,1) : 0
  const natural=reserve+(pace[r.id]??45)+1.25*Math.sin(ai.offset+s.time*.51)-Math.max(0,curve-.002)*(r.id===1?450:1450)
  const weight=chase ? clamp((road.length-r.s)/SPRINT,0,1) : 0
  const delta=engage ? (p.speed + .92*ds)/natural-1 : ds/122
  const adjust=clamp(delta,-.05,.05)*weight
  ai.adjustment += (adjust-ai.adjustment)*DT*(engage?4:1.7)
  let targetSpeed=natural*(1+ai.adjustment)
  const side=(Math.abs(ds)>5 && Math.abs(r.d-p.d)<1.3) ? (p.d>0?-1:1) : (r.d>=p.d?1:-1)
  const passing=Math.abs(ds)<8 && s.time>=ai.retryAt && !p.recovery && !p.protection &&
    !p.brake && !p.boosting && Math.abs(p.d)<4 && curve<.0038
  // 体力不足时给相邻车手多留侧向空间，进入最后 800 米再按正常路线争位。
  const keepClear=conserve(r,road) && Math.abs(ds)<13
  const desired=keepClear || s.time<ai.releaseUntil ? p.d+side*3.2
    : engage || passing ? p.d+side*1.46 : (lines[r.id]??0)+Math.sin(s.time*.37+ai.offset)*.64
  if ((s.step+r.id)%6===0) {
    ai.lane=chooseLane(s,r,clamp(desired,-4.65,4.65),ai.lane)
  }
  let target=ai.lane
  for (const v of s.riders) {
    if (v===r || v.finishTime!==null || Math.abs(v.s-r.s)>4) continue
    // 并排时沿当前一侧继续通行。两侧都有人时，让落后者收油，等候下一个空隙。
    if (r.d>=v.d) target=Math.max(target,v.d+1.15)
    else target=Math.min(target,v.d-1.15)
  }
  const lateralSpeed=r.speed*Math.sin(r.yaw)
  const steer=steeringForCurve(r.speed,lane.curvature)+(target-r.d)*.29-lateralSpeed*.042
  input.steer=clamp(steer,-1,1)
  for (const v of s.riders) {
    if (v===r || v.finishTime!==null || v.s<=r.s || Math.abs(v.d-r.d)>1.03) continue
    if (v.s-r.s < 3.6+Math.max(0,r.speed-v.speed)*.45) targetSpeed=Math.min(targetSpeed,v.speed-2)
  }
  for (const c of s.traffic) {
    if (c.s>r.s && c.speed>0 && Math.abs(c.d-r.d)<1.65 &&
        c.s-r.s < 6+Math.max(0,r.speed-c.speed)*.75) targetSpeed=Math.min(targetSpeed,c.speed)
  }
  const error=targetSpeed-r.speed
  input.throttle=clamp(.66+(r.speed-44)*.047+lane.slope*1.8+error*.5,0,1)
  input.brake=clamp((-error-1.2)*.18,0,.88)
  input.nitro=r.nitro>0 && curve<.001 &&
    ((r.id===1 && r.s>road.length-550) ||
     (r.activeRival && r.s>1200 && ds>20 && ds<60 && r.speed>42 && p.speed>46 && r.speed<55))
  return input
}

/** 一局新建一个控制器。只发控制意图，所有车手仍由 drive 推进并按真实进度排名。 */
export function createPack(road:Road, chase=true) {
  const pilots:Pilot[]=[]
  let nextWarning=0
  const traffic=createTraffic(road)
  function decide(state:RaceState, emit:Emit):InputFrame[] {
    const p=state.riders[0]
    p.warning=null
    const frames:InputFrame[]=[neutral(state.step)]
    for (const r of state.riders) {
      if (r.id===0) continue
      const ai=pilots[r.id] ??= pilot(state,r)
      const eligible=state.phase==='racing' && !r.recovery && r.finishTime===null
      const engage=eligible && state.time>=Math.max(ai.retryAt,ai.releaseUntil) && canApproach(state,r,road)
      const input=frames[r.id]=eligible ? controls(state,r,ai,road,engage,chase):neutral(state.step)
      const gap=Math.abs(p.d-r.d)
      ai.along=gap<2.15 && Math.abs(p.s-r.s)<1.5 ? ai.along+DT : 0
      if (ai.along>1.85 && ai.warnAt===null && state.time>=ai.releaseUntil) {
        ai.along=0
        ai.releaseUntil=state.time+3.2
      }
      const ready=engage && state.time>=ai.releaseUntil && !p.warning && state.time>=nextWarning &&
        Math.abs(p.s-r.s)<=1.45 && gap>=1 && gap<=2 && Math.abs(p.speed-r.speed)<1.7
      if (!ready) {
        if (ai.warnAt!==null) ai.retryAt=state.time+2
        ai.warnAt=null
        continue
      }
      const from:Side=r.d<p.d ? 'left':'right'
      if (ai.warnAt===null) {
        ai.warnAt=state.time
        emit('warning',r.id,{side:from,target:p.id})
      }
      if (state.time-ai.warnAt < .55) {
        p.warning=from
      } else {
        input.actions.push({id:1_000_000_000+state.step*10+r.id, timeMs:state.time*1000,
          side:from==='left'?'right':'left',kind:r.id===4?'short':'long'})
        ai.warnAt=null
        ai.retryAt=state.time+12
        ai.releaseUntil=state.time+3.2
        nextWarning=state.time+7
      }
    }
    return frames
  }
  return {decide,traffic}
}
