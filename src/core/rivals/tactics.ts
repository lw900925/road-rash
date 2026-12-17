import { motorcycle, type Emit, type InputFrame, type RaceState, type RiderState } from '../types'
import { intensity } from './endless'

export const tactics = {
  casual:    {pace:-.8,warning:.42,retry:1.45,look:2.4,curve:1.2,reach:.8},
  standard:  {pace: 0, warning:.30,retry:1,   look:2.1,curve:1,  reach:1},
  challenge: {pace: .6,warning:.22,retry:.74, look:1.9,curve:.75,reach:1.25}
}

// reach 是寻找玩家的距离，risk 决定多早为抢位放弃避让。反击意愿和争名次的优先级独立。
const temper = {
  ordinary:  {reach: 4,risk:1.5,retaliation:.60,priority:.65,cooldown:9,  aggression:.40},
  brawler:   {reach:12,risk:4,  retaliation:.86,priority:.25,cooldown:5,  aggression:.80},
  grudge:    {reach: 9,risk:3,  retaliation:1,  priority:.45,cooldown:5.8,aggression:.65},
  reckless:  {reach:15,risk:6,  retaliation:.95,priority:.12,cooldown:4,  aggression:1},
  technical: {reach: 3,risk:1.5,retaliation:.55,priority:.75,cooldown:8,  aggression:.38},
  champion:  {reach: 2,risk:1.5,retaliation:.45,priority:.95,cooldown:10, aggression:.32}
}

export type Pilot = {
  lane:number; offset:number; adjustment:number; retryAt:number; releaseUntil:number
  skirmishAt:number; fireAt:number; along:number
}
export function pilot(state:RaceState, r:RiderState):Pilot {
  const seed = (Math.imul(state.random.rivals, 1664525) + 1013904223) >>> 0
  state.random.rivals = seed
  const offset=seed/4294967296
  return {lane:r.d, offset:offset*Math.PI*2, adjustment:0, retryAt:0, releaseUntil:0, along:0,
    skirmishAt:(state.endless ? state.time:0)+8+offset*24,fireAt:0}
}

export function running(r:RiderState) {
  return !r.retired && r.finishTime===null
}
function vulnerable(r:RiderState) {
  return running(r) && !r.recovery && !r.protection
}
function inRange(r:RiderState,other:RiderState,lead=0) {
  const lateral=Math.abs(other.d-r.d)
  return Math.abs(other.s-r.s+(other.speed-r.speed)*lead)<=1.5 &&
    lateral>=.55 && lateral<=(r.item==='chain'?2.7:2.15) && Math.abs(r.h-other.h)<=.85
}

export function revenge(s:RaceState,r:RiderState) {
  if(!r.vendetta || r.vendetta.until<=s.time)return
  const other=motorcycle(s,r.vendetta.target)
  // 普通车手之间隔一段时间再争位，记仇型才会立刻追上另一名参赛车手。
  if(other && vulnerable(other) && (!other.id || other.style==='police' || r.personality==='grudge'))return other
}

// 近身就能出招。是否为追人改变线路单独决定，预警、动作和冷却均属于出手的车手。
export function attack(s:RaceState,r:RiderState,ai:Pilot,frame:InputFrame,emit:Emit,
    rival:RiderState|undefined,bikes:RiderState[]) {
  const p=s.riders[0], t=temper[r.personality], tuning=tactics[s.config.difficulty]
  const previous=r.attackTarget===null?undefined:motorcycle(s,r.attackTarget)
  const ready=s.phase==='racing' && vulnerable(r) && !r.stun && !r.action && !r.hitCooldown
  let target:RiderState|undefined
  if(ai.fireAt>0){
    if(ready && previous && r.telegraph && vulnerable(previous) &&
      r.telegraph===(previous.d>r.d?'right':'left') && Math.abs(previous.s-r.s)<4) {
      if(s.time+1e-9<ai.fireAt)return
      if(inRange(r,previous))target=previous
    }
    ai.fireAt=0
    r.telegraph=null
    if(!target){
      r.attackTarget=null
      ai.retryAt=s.time+(!ready || !previous ? 1.8:.25)
      return
    }
    const side=target.d>r.d?'right':'left'
    frame.actions.push({id:1_000_000_000+s.step*100+r.id,timeMs:s.time*1000,side,
      kind:r.item || r.id%4===0?'short':'long'})
    ai.retryAt=s.time+t.cooldown*tuning.retry*1.8*(target===rival?1-.5*t.retaliation:1)/intensity(s)
    return
  }
  if(!r.action)r.attackTarget=null
  if(!ready || s.time<ai.retryAt)return
  // 高速交错时提前亮出方向，真正出手和命中仍需各自通过距离判定。
  const possible=(other:RiderState)=>vulnerable(other) && (inRange(r,other) ||
    (Math.abs(other.s-r.s)<4 && inRange(r,other,tuning.warning)))
  if(possible(p))target=p
  else if(rival && possible(rival))target=rival
  else if(s.time>=ai.skirmishAt){
    // 非玩家之间的争斗独立计时，避免刚发车就把同一排的体力全部消耗掉。
    for(const other of bikes) {
      if(other===r || other===p || !possible(other))continue
      if(!target || other.style==='police')target=other
    }
    if(target)ai.skirmishAt=s.time+(12+ai.offset*2)*tuning.retry/t.aggression
  }
  if(!target)return
  ai.fireAt=s.time+tuning.warning
  r.attackTarget=target.id
  r.telegraph=target.d>r.d?'right':'left'
  emit('warning',r.id,{side:target.d>r.d?'left':'right',target:target.id,item:r.item})
}

export function approach(s:RaceState,r:RiderState,ai:Pilot,rival:RiderState|undefined,pressure=1) {
  const p=s.riders[0], t=temper[r.personality], tuning=tactics[s.config.difficulty]
  const forced=r.attackTarget!==null?motorcycle(s,r.attackTarget):undefined
  if(forced)return forced
  if(!vulnerable(r) || pressure<=0)return
  if(vulnerable(p) && s.duel.target===r.id)return p
  if(rival && Math.abs(rival.s-r.s)<30*t.retaliation*pressure && s.time>=ai.releaseUntil)return rival
  if(!vulnerable(p) || s.time<ai.releaseUntil)return
  const reach=t.reach*tuning.reach*(1-t.priority*.35)
  if(Math.abs(p.s-r.s)<=reach*(p.s<(s.endless?1000:s.config.length/8) ? .5 : 1.25)*pressure)return p
}

export function takesRisk(r:RiderState,other:RiderState) {
  return Math.abs(r.s-other.s)<=temper[r.personality].risk || r.telegraph!==null
}
