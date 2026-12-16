import { isOriginal } from '../../config/catalog'
import { bikeSpacing, readRoad } from '../rivals/roadcraft'
import { neutral } from '../../config/race'
import { PATROL_SPEED, steeringForCurve } from '../physics'
import { PLAYER, type Emit, type InputFrame, type PoliceState, type RaceState, type RiderState, type Road } from '../types'

const clamp=(x:number, min:number, max:number)=>Math.max(min,Math.min(max,x))
export const riding=(r:RiderState)=>!r.retired && !r.recovery && r.finishTime===null && r.stamina>0 && r.durability>0
export const ready=(r:RiderState)=>riding(r) && !r.protection && !r.stun
export const side=(p:RiderState,c:PoliceState)=>c.d<p.d?'left':'right'
export const SIGHT=42
const tactics={
  casual:    {warning:.68,cooldown:10,closing:10,block:7.5,rotation:11},
  standard:  {warning:.46,cooldown:7,closing:13,block:6,rotation:9},
  challenge: {warning:.32,cooldown:5,closing:15,block:4.8,rotation:7}
}

type Role = 'flank'|'front'|'rear'
export type Patrol = {
  joined:boolean; entered:number; lostSince:number|null
  warningAt:number|null; retryAt:number
}

function inReach(c:PoliceState,t:RiderState,seconds:number) {
  const d=Math.abs(t.d-c.d)
  const gap=t.s-c.s
  return riding(t) && !t.protection && Math.abs(gap)<=4.5 && d>=.55 && d<=2.15 && Math.abs(t.h-c.h)<=.85 &&
    (Math.abs(gap)<=1.5 || Math.abs(gap+(t.speed-c.speed)*seconds)<=1.5)
}

// 每辆车都有独立的预备和冷却。预警按目标看到的方向发出，动作按警摩自身的方向执行。
function act(s:RaceState,c:PoliceState,ai:Patrol,frame:InputFrame,emit:Emit) {
  const t=tactics[s.config.difficulty]
  const eligible=c.duty==='pursuit' && ready(c) && !c.action && !c.queued
  if(ai.warningAt!==null){
    const target=c.attackTarget===null ? undefined:s.riders[c.attackTarget]
    if(!eligible || !target || !riding(target) || target.protection ||
        c.telegraph!==(target.d<c.d?'left':'right') || Math.abs(target.s-c.s)>5 || Math.abs(target.d-c.d)>3){
      // 反击会清除目标或姿态。本次预备直接作废，不在下一步偷出一招。
      ai.retryAt=s.time+1.25
    } else if(s.time-ai.warningAt+1e-9<t.warning){
      return
    } else if(inReach(c,target,.09)){
      frame.actions.push({id:2_000_000_000+s.step*1000+c.id,kind:'short',side:c.telegraph,timeMs:s.time*1000})
      ai.retryAt=s.time+t.cooldown
    } else {
      ai.retryAt=s.time+.4
    }
    ai.warningAt=null
    c.telegraph=null
    if(!frame.actions.length)c.attackTarget=null
    return
  }
  if(!c.action)c.attackTarget=null
  if(!eligible || s.time<ai.retryAt)return
  // 只向直接干扰自己的参赛车手还击，警摩永远不把同伴当作目标。
  const grudge=c.vendetta && c.vendetta.until>s.time ? c.vendetta.target : c.lastHit?.source
  const other=grudge===undefined ? undefined:s.riders[grudge]
  const target=other && inReach(c,other,t.warning) ? other : s.riders[PLAYER]
  if(!inReach(c,target,t.warning))return
  ai.warningAt=s.time
  c.attackTarget=target.id
  c.telegraph=target.d<c.d?'left':'right'
  emit('warning',c.id,{side:side(target,c),target:target.id,item:c.item})
}

function steer(s:RaceState,road:Road,c:PoliceState,frame:InputFrame,role:Role,joining:boolean){
  const p=s.riders[PLAYER], t=tactics[s.config.difficulty]
  const lane=road.sample(c.s+c.speed*.13)
  const route=isOriginal(s.config) ? undefined : readRoad(road,c,lane,road.sample(c.s+c.speed*1.25))
  const yieldSpace=route && route.pressure<.75
  const gap=p.s-c.s, leaving=c.duty==='leaving'
  const sign=Math.abs(gap)<15 ? (c.d<p.d?-1:1) : (c.id%2?1:-1)
  // 前车争位后稍收油，留出绕行距离。交手期间继续跟速，避免预警时突然换位。
  const fighting=s.duel.target===c.id || !!(c.telegraph || c.action) && c.attackTarget===PLAYER
  const slow=p.speed<10
  const block=role==='front' && !slow && !fighting && !yieldSpace
  const lag=!ready(p)?9:slow?2.8:yieldSpace && !fighting?7+2*(c.id%3):block?-t.block-Math.sin(s.time*1.5):role==='rear' && !fighting?5.4:0
  const delta=gap-lag
  const closing=Math.min(t.closing,Math.sqrt(10*Math.max(0,delta)))
  const limit=route?.edge??(lane.width/2-.85)
  const lateral=block && gap< -3 ? .45 : !ready(p) ? 2.6 : 1.5
  const desired=leaving ? sign*3.5 : clamp(p.d+sign*lateral,-limit,limit)
  let speed=leaving ? (p.speed<24?35:p.speed-15) :
    Math.min(p.speed,52.5)+clamp(delta*(slow || delta<0 ? 1.2 : .7),-22,closing)
  if(!leaving && (p.boosting || !joining && gap>SIGHT))speed=Math.min(speed,49)
  if(route)speed=Math.min(speed,route.cap)
  const obstacles=[...s.riders,...s.police,...s.traffic]
  let target=c.d, best=Infinity
  for(const d of [desired,c.d,-3.8,-1.9,0,1.9,3.8]){
    if(route && Math.abs(d)>limit)continue
    let cost=Math.abs(d-desired)+.15*Math.abs(d-c.d)
    for(const b of obstacles){
      if(b===c || ('finishTime' in b && (b.finishTime!==null || b.retired)))continue
      const ds=b.s-c.s, approach=c.speed-b.speed
      if(ds < -4 || ds>6+Math.max(0,approach)*1.7)continue
      // 出招时仍有真实碰撞，但来车不再否决攻击或强制中断预备。
      if(fighting && !yieldSpace && 'width' in b)continue
      const space='width' in b ? b.width/2+1 : b.recovery||b.protection ? 2.5 : bikeSpacing(c,b)+.42
      if(Math.abs(ds)<4 && (b.d-c.d)*(b.d-d)<0)cost+=100
      if(Math.abs(b.d-d)<space)cost+=20+space-Math.abs(b.d-d)
    }
    if(cost<best){target=d;best=cost}
  }
  for(const b of obstacles){
    if(b===c || b.s<=c.s || b.speed<0 || ('retired' in b && b.retired))continue
    if(fighting && !yieldSpace && 'width' in b)continue
    const half='width' in b ? b.width/2+.75 : bikeSpacing(c,b)+.29
    if(Math.abs(c.d-b.d)<half && b.s-c.s<4+Math.max(0,c.speed-b.speed)*.65)
      speed=Math.min(speed,b.speed-1)
  }
  if(route)target=clamp(target,-limit,limit)
  const error=Math.max(0,speed)-c.speed
  frame.steer=clamp(steeringForCurve(c.speed,lane.curvature,c.bike,lane.grip)+(target-c.d)*.29-
    c.speed*Math.sin(c.yaw)*.06,-1,1)
  const cruise=(.9+.0012*c.speed*c.speed+9.81*Math.sin(lane.slope))/Math.max(1,11.3-7*c.speed/PATROL_SPEED)
  frame.throttle=clamp(cruise+error*.46,0,1)
  frame.brake=clamp((-error-.4)*.24,0,1)
  if(!leaving && p.brake && p.speed>1 && c.speed>=p.speed && gap<lag+Math.max(0,c.speed*c.speed-p.speed*p.speed)/34+3)
    frame.brake=Math.max(frame.brake,p.brake)
  if(!leaving && p.speed<1 && gap<2.8)frame.brake=1
  // 只消耗入场携带的储量。玩家正在冲刺时不跟开，已被甩出视野的车不再强追。
  frame.nitro=!leaving && (!route || route.boost) && !p.boosting && ready(p) && p.speed>36 && (joining || gap<SIGHT) &&
    delta>4 && error>.65 && c.nitro>0 && !frame.brake
}

export function patrolFrame(s:RaceState,road:Road,c:PoliceState,ai:Patrol,slot:number,emit:Emit) {
  const frame=neutral(s.step)
  act(s,c,ai,frame,emit)
  if(riding(c)){
    const role:Role=slot===1?'front':slot===2?'rear':'flank'
    steer(s,road,c,frame,role,!ai.joined)
  }
  return frame
}

export function rotationTime(s:RaceState) {
  return tactics[s.config.difficulty].rotation
}
