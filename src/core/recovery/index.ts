import { bikes } from '../../config/catalog'
import { breakBike } from '../modes/race'
import {
  DT, PLAYER, motorcycle, type Difficulty, type Severity, type Contact,
  type Emit, type Pose, type RaceState, type Recovery, type RiderState, type Road
} from '../types'

const ROLL = .7, RISE = .4, MOUNT = .55
const mix = (x:number, y:number, t:number) => x + (y-x)*t
const clamp = (n:number, limit:number) => Math.max(-limit,Math.min(limit,n))
type Path = { landing:Pose; foot:Pose; bow:number; fallback:boolean }
type ReturnTrip = Recovery & Path

// 用道路里程检查车辆未来占位，不在桥上下、弯道内外按世界直线距离归位。
function blocked(s:RaceState, rider:RiderState, p:Pose, seconds:number) {
  const bike=bikes[rider.bike]
  const occupied = (r:RiderState) => r!==rider && !r.retired && r.finishTime===null &&
    Math.abs(r.s + r.speed*seconds - p.s) < (bike.length+bikes[r.bike].length)/2+.65 &&
    Math.abs(r.d-p.d)<(bike.width+bikes[r.bike].width)/2+.3
  return s.traffic.some(t =>
    Math.abs(t.s + t.speed*seconds - p.s) < (bike.length+t.length)/2+.65 &&
    Math.abs(t.d-p.d) < (bike.width+t.width)/2+.3
  ) || s.riders.some(occupied) || s.police.some(occupied)
}

function laterals(road:Road, point:Pose, rider:RiderState) {
  const lane=road.sample(point.s)
  const edge=Math.max(0,lane.width/2 + lane.shoulder - bikes[rider.bike].width/2 - .45)
  const side=point.d>=0 ? 1 : -1
  return [clamp(point.d,edge),side*edge,-side*edge,0,edge/2,-edge/2]
}

// 被封路时只允许在事故原处或后方归位，所有候选都受阻时仍有上车保护。
function refuge(s:RaceState, rider:RiderState, road:Road, start:Pose):Pose {
  let nearest:Pose|undefined
  let last=start
  for (const back of [0,2,5,9,14]) {
    const point={...start, s:start.s-Math.min(back,Math.max(0,start.s)), h:0, speed:0, yaw:0}
    for (const d of laterals(road,point,rider)) {
      const p={...point,d}
      if (back===0) last=p
      if (blocked(s,rider,p,0)) continue
      nearest??=p
      if (road.sample(p.s).safe) return p
    }
  }
  return nearest??last
}

function runDuration(path:Path) {
  const {landing,foot}=path
  return Math.min(2.1,Math.max(.9,Math.hypot(landing.s-foot.s,landing.d-foot.d)/5.8))
}

function runPoint(road:Road, path:Path, t:number) {
  const {landing,foot,bow}=path
  const s=mix(foot.s,landing.s,t), ds=landing.s-foot.s
  const lateral=mix(foot.d,landing.d,t)+bow*4*t*(1-t)
  const dd=landing.d-foot.d+bow*4*(1-2*t)
  const lane=road.sample(s)
  const d=clamp(lateral,Math.max(0,lane.width/2+lane.shoulder-.65))
  return {s,d,h:0,yaw:Math.atan2(dd,ds),speed:Math.hypot(ds,dd)/runDuration(path)}
}

// 从靠近原行驶线的候选开始，预查滑落位置、跑回弧线和上车位置。
function choosePath(s:RaceState,r:RiderState,road:Road,start:Pose):Path {
  const end=Math.min(start.s + Math.min(14,Math.max(8,start.speed*.3)),road.length-1.5)
  const landing={...start,s:end,h:0,yaw:0,speed:0}
  const foot={...landing,s:start.s+.22*(end-start.s)}
  if (end-start.s>=4 && road.sample(start.s).safe && road.sample(end).safe && road.sample(foot.s).safe) {
    for (const d of laterals(road,landing,r)) {
      landing.d=d
      for (const bow of [d>=0 ? -.65:.65,1.65,-1.65]) {
        const path={landing,foot,bow,fallback:false}
        const run=runDuration(path)
        if (blocked(s,r,landing,ROLL) || blocked(s,r,landing,ROLL+RISE+run+MOUNT)) continue
        let clear=true
        for (let i=0;i<=10;i++) {
          const p=runPoint(road,path,i/10)
          if (!road.sample(p.s).safe || blocked(s,r,p,ROLL+RISE+run*i/10)) {
            clear=false
            break
          }
        }
        if (clear) return path
      }
    }
  }
  const safe=refuge(s,r,road,start)
  return {landing:safe,foot:{...safe,s:Math.max(0,safe.s-4)},bow:0,fallback:true}
}

export function crash(s:RaceState,r:RiderState,road:Road,emit:Emit,at:number) {
  if (s.phase!=='racing' || s.result || r.retired || r.recovery || r.finishTime!==null || r.protection>0) return
  if (r.durability<=0) return breakBike(s,r,at,emit)
  const start={s:Math.min(r.s,road.length-1.5),d:r.d,h:r.h,yaw:r.yaw,speed:r.speed}
  const lane=road.sample(start.s)
  start.d=clamp(start.d,Math.max(0,lane.width/2+lane.shoulder-(bikes[r.bike].width/2+.27)))
  const trip:ReturnTrip={
    phase:'roll',elapsed:0,duration:ROLL,start,bike:{...start},person:{...start},
    ...choosePath(s,r,road,start)
  }
  r.recovery=trip
  r.s=start.s
  r.d=start.d
  r.speed=r.skid=r.stun=r.throttle=r.brake=r.vy=r.steer=r.lean=0
  r.rpm=1200
  r.boosting=false
  r.action=r.queued=null
  r.targets.left=r.targets.right=r.warning=r.telegraph=null
  r.crashes++
  emit('crash',r.id,{at})
}

export function advanceRecovery(s:RaceState,r:RiderState,road:Road,emit:Emit) {
  if (s.phase!=='racing' || s.result || r.retired || !r.recovery) return
  if (r.durability<=0) return breakBike(s,r,0,emit)
  // 路径也存入比赛状态，暂停或捕获快照无需额外的计时器与全局缓存。
  const trip=r.recovery as ReturnTrip
  const {phase,duration,start,foot,landing,bike,person}=trip
  trip.elapsed=Math.min(trip.elapsed+DT,duration)
  const t=trip.elapsed/duration
  if (phase==='roll') {
    const u=t*(2-t)
    for (const [object,end] of [[bike,landing],[person,foot]]) {
      object.s=mix(start.s,end.s,u)
      const lane=road.sample(object.s)
      const clearance=object===bike ? bikes[r.bike].width/2+.27 : .65
      object.d=clamp(mix(start.d,end.d,u),Math.max(0,lane.width/2+lane.shoulder-clearance))
      object.h=start.h*(1-u)
      object.speed=(1-t)*start.speed
      object.yaw=mix(start.yaw,end.yaw,u)
    }
    r.s=bike.s
    r.d=bike.d
    r.h=bike.h
    r.yaw=bike.yaw
  } else if (phase==='run') {
    // 预查后仍可能有新车靠近。用短期预测平滑偏移，封路时回到原里程附近。
    const next=runPoint(road,trip,t)
    const look=Math.min(.32,duration-trip.elapsed)
    const ahead=runPoint(road,trip,t+look/duration)
    if (blocked(s,r,ahead,look)) {
      const lane=road.sample(next.s)
      const limit=Math.max(0,lane.width/2+lane.shoulder-.65)
      const detour=[-1.6,1.6,-2.5,2.5].map(delta=>clamp(ahead.d+delta,limit))
        .find(d=>!blocked(s,r,{...ahead,d},look))
      if (detour===undefined) trip.fallback=true
      else next.d=detour
    }
    next.d=person.d+clamp(next.d-person.d,5*DT)
    next.yaw=Math.atan2(next.d-person.d,next.s-person.s)
    next.speed=Math.hypot(next.s-person.s,next.d-person.d)/DT
    Object.assign(person,next)
  }
  if (trip.elapsed+1e-9<duration) return
  trip.elapsed=0
  switch (phase) {
    case 'roll':
      trip.phase='rise'
      trip.duration=RISE
      break
    case 'rise':
      trip.phase='run'
      trip.duration=runDuration(trip)
      break
    case 'run':
      trip.phase='mount'
      trip.duration=MOUNT
      person.speed=0
      break
    case 'mount': {
      const stop=trip.fallback || blocked(s,r,bike,0) ? refuge(s,r,road,start) : bike
      Object.assign(r,stop)
      r.recovery=null
      r.protection=2
      r.stamina=Math.max(60,r.stamina)
      r.speed=Math.min(start.speed,8)
      r.gear=1
      emit('recover',r.id)
      return
    }
  }
  emit(trip.phase,r.id)
}

// 烈焰街车耐撞评分 75 对应基准损失。碰撞等级由相对运动决定，难度只调整代价。
const damage:Record<Severity,number> = { light:0, medium:8, severe:25 }
const penalty:Record<Difficulty,number> = { casual:.75, standard:1, challenge:1.2 }

function severity(r:RiderState,c:Contact):Severity {
  // 侧擦主要看法向接近速度，避免同速贴近和高速直行擦护栏被判为迎面事故。
  const rail=c.type==='rail'
  const normal=Math.abs(c.normalSpeed)
  const speed=normal + (r.stun>0 ? 2:0) +
    (rail ? 0 : Math.min(normal*.35,Math.abs(c.relativeSpeed)*.1))
  if (speed>=(rail ? 10 : c.type==='traffic' ? 15 : 20)) return 'severe'
  return speed>=(rail ? 4.5 : 6) ? 'medium':'light'
}

function impact(s:RaceState,r:RiderState,c:Contact,level:Severity,direction:number,road:Road,emit:Emit,beforeS?:number) {
  // 相同接触等级下，耐撞高的车更难被推离原行驶线，转向失控也更短。
  const instability=1-(bikes[r.bike].ratings[3]-75)*.009
  if (level==='light') {
    r.speed*=c.type==='rail' ? .985 : .96
    r.skid=direction*(c.type==='rail' ? .75 : 1.25)*instability
    return
  }
  r.stamina=Math.max(0,r.stamina-(level==='severe' ? 40:18))
  // 警摩可失稳、摔车和恢复，不参与参赛车辆的损坏退赛。
  if (r.style!=='police') {
    const loss=Math.round(damage[level]*penalty[s.config.difficulty]*75/bikes[r.bike].ratings[3])
    r.durability=Math.max(0,r.durability-loss)
    if (!r.durability) return breakBike(s,r,c.at,emit,beforeS)
  }
  if (level==='severe' || !r.stamina) return crash(s,r,road,emit,c.at)
  r.speed*=.74
  r.skid=direction*3.8*instability
  r.stun=.72*instability
  r.action=r.queued=null
  emit('skid',r.id,{at:c.at})
}

function eligible(r?:RiderState):r is RiderState {
  return !!r && !r.retired && !r.recovery && r.finishTime===null && r.protection<=0
}

export function applyContact(s:RaceState,c:Contact,road:Road,emit:Emit,beforeS?:number):void {
  if (s.phase!=='racing' || s.result || c.type==='finish') return
  const a=motorcycle(s,c.a), b=c.type==='rider' ? motorcycle(s,c.b) : undefined
  if (!eligible(a) || (c.type==='rider' && !eligible(b))) return
  const direction=c.side==='right' ? -1 : 1
  const level=severity(a,c)
  emit('contact',a.id,{at:c.at,side:c.side,target:c.b,value:c.normalSpeed,object:c.type,severity:level})
  // 双方同刻损坏时先记下对手，玩家的不可变结算中才能保留这次共同退赛。
  if (b && a.id===PLAYER) impact(s,b,c,severity(b,c),-direction,road,emit)
  impact(s,a,c,level,direction,road,emit,beforeS)
  if (b && a.id!==PLAYER) impact(s,b,c,severity(b,c),-direction,road,emit,beforeS)
}
