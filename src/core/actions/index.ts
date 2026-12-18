import {
  DT, PLAYER, motorcycle, type ActionIntent, type Emit, type InputFrame, type Item, type Pose,
  type RaceState, type RiderAction, type RiderState, type Road, type Scheduled, type Side
} from '../types'
import { advanceRecovery, crash } from '../recovery'
import { draw } from './supplies'

export { applyContact } from '../recovery'
export { createSupplies } from './supplies'

const timing={
  short:{active:.06,returnAt:.14,duration:.26},
  long:{active:.08,returnAt:.18,duration:.38},
  playerKick:{active:.08,returnAt:.18,duration:.30},
  bat:{active:.10,returnAt:.20,duration:.36},
  baton:{active:.06,returnAt:.15,duration:.28},
  chain:{active:.08,returnAt:.18,duration:.32}
}
// 玩家每 20 步可以再踢一次，持续时间和判定不受装备或最后一次消耗影响。
function timingFor(r:RiderState,kind:ActionIntent['kind'],item?:Item|null) {
  if(kind==='long') return r.id===PLAYER ? timing.playerKick : timing.long
  return timing[item??'short']
}
const remaining=(time:number)=>time>DT+1e-9 ? time-DT : 0
const racing=(r:RiderState)=>!r.retired && !r.recovery && r.finishTime===null && !r.protection
const ready=(r:RiderState)=>racing(r) && !r.stun
const eligible=(r:RiderState)=>racing(r) && !r.hitCooldown
const riders=(s:RaceState)=>s.police.length ? [...s.riders,...s.police] : s.riders
const canTarget=(r:RiderState,other:RiderState)=>r!==other &&
  !(r.style==='police' && other.style==='police') && eligible(other)

const COMBO_WINDOW=.8
// 同一个目标的下一击要能接上。前两击保留并排空间，第三击起恢复完整击退。
const impacts=[
  {slow:.055,push:.11,loss:1},
  {slow:.15,push:.24,loss:1.1},
  {slow:1,push:1,loss:1.35}
]
const KICK_SKID_LIMIT=6
const KICK_RECOIL=.36

// 只限制本次叠加的速度，保留车辆原有的横滑或碰撞反作用。
function addKickSkid(r:RiderState,sign:number,impulse:number) {
  r.skid+=sign*Math.min(impulse,Math.max(0,KICK_SKID_LIMIT-r.skid*sign))
}

const damageScale={casual:.10,standard:.23,challenge:.34}
const memory={champion:0,technical:.15,ordinary:.3,brawler:.65,reckless:.85,grudge:1}

function remember(target:RiderState,source:number,time:number,reason:'hit'|'combo'|'stolen'|'knockdown') {
  if(target.id===PLAYER) return
  // 性格决定在本档区间内的时长，不消耗驾驶、补给或反击随机序列。
  const weight=target.style==='police' ? .5 : memory[target.personality]
  if(reason==='knockdown') {
    target.vendetta={target:source,until:0,afterRecovery:15+weight*10}
    return
  }
  const seconds=reason==='stolen' ? 12+weight*6 : reason==='combo' ? 10+weight*5 : 6+weight*4
  const previous=target.vendetta?.target===source ? target.vendetta.until : 0
  target.vendetta={target:source,until:Math.max(time+seconds,previous)}
}

function updateCombat(s:RaceState,r:RiderState) {
  if(r.comboCount && (r.recovery || s.time-r.comboAt>COMBO_WINDOW+1e-9)) {
    r.comboTarget=null
    r.comboCount=0
  }
  const v=r.vendetta
  if(!v) return
  const other=motorcycle(s,v.target)
  if(!other || other.retired || other.finishTime!==null || (!v.afterRecovery && s.time>=v.until)) {
    r.vendetta=null
  }
}

function begin(r:RiderState,intent:ActionIntent,emit:Emit) {
  const {id,side,kind}=intent
  const item=kind==='short' && r.uses>0 ? r.item:null
  r.action={id,side,kind,item,elapsed:0,duration:timingFor(r,kind,item).duration,phase:'windup',hit:false}
  if(item && --r.uses===0) r.item=null
  emit('action',r.id,{side,kind,item,actionId:id})
}

export function prepareActions(s:RaceState,inputs:InputFrame[],road:Road,emit:Emit):void {
  if (s.phase!=='racing') return
  for (const r of riders(s)) {
    if (r.finishTime!==null || r.retired) continue
    updateCombat(s,r)
    r.protection=remaining(r.protection)
    r.stun=remaining(r.stun)
    r.hitCooldown=remaining(r.hitCooldown)
    r.skid=Math.abs(r.skid)>.015 ? r.skid*Math.exp(-DT*3.8) : 0
    if(r.lastHit && (s.time-r.lastHit.time>2 || (!r.skid && !r.stun && !r.hitCooldown))) r.lastHit=null
    if (r.recovery) {
      advanceRecovery(s,r,road,emit)
      const v=r.vendetta
      if(!r.recovery && v?.afterRecovery) r.vendetta={target:v.target,until:s.time+v.afterRecovery}
      continue
    }
    if (r.stamina<=0 && !r.protection) {
      crash(s,r,road,emit,0)
      continue
    }
    if (!ready(r)) continue
    if (!r.action && r.queued) {
      begin(r,r.queued,emit)
      r.queued=null
    }
    const intents=inputs[r.id]?.actions
    if (!intents?.length) continue
    // 确认先后由时间和输入序号唯一确定，缺失先后关系时左侧优先。
    const intent=intents.length===1 ? intents[0] : [...intents].sort((a,b)=>
      a.timeMs-b.timeMs || a.id-b.id || Number(a.side==='right')-Number(b.side==='right'))[0]
    if (!r.action) begin(r,intent,emit)
    // 持续按住产生的后续侧踢不进缓存，避免松手后又自动多踢一脚。
    else if (!intent.repeat && !r.queued && r.action.phase==='return' && r.action.duration-r.action.elapsed<=.1+1e-9) {
      r.queued={...intent}
    }
  }
}

type Window = {enter:number;exit:number}
type Candidate = {target:RiderState;at:number;distance:number}

// 以相对位置裁剪有效时间段。静态提示与运动命中共用同一组边界。
function intersect(window:Window,from:number,to:number,lo:number,hi:number) {
  const v=to-from
  if (Math.abs(v)<1e-10) return from>=lo && from<=hi
  const a=(lo-from)/v, b=(hi-from)/v
  window.enter=Math.max(window.enter,Math.min(a,b))
  window.exit=Math.min(window.exit,Math.max(a,b))
  return window.enter<=window.exit
}

function reachable(source:Pose,target:RiderState,side:Side,start:Pose,other:Pose,enter:number,exit:number,item?:Item|null):Candidate|null {
  const sign=side==='right' ? 1 : -1
  const w={enter,exit}
  const s=other.s-start.s, d=(other.d-start.d)*sign, h=other.h-start.h
  const endS=target.s-source.s, endD=(target.d-source.d)*sign, endH=target.h-source.h
  if (!intersect(w,s,endS,-1.5,1.5) || !intersect(w,d,endD,.55,item==='chain'?2.7:2.15) ||
      !intersect(w,h,endH,-.85,.85)) return null
  const at=w.enter
  const distance=(s+(endS-s)*at)**2+(d+(endD-d)*at)**2+(h+(endH-h)*at)**2
  return {target,at,distance}
}

const order=(a:Candidate,b:Candidate)=>a.at-b.at || a.distance-b.distance || a.target.id-b.target.id

function updateHints(all:RiderState[]) {
  for (const r of all) {
    r.targets.left=r.targets.right=null
    if (!ready(r)) continue
    const item=r.action && r.action.phase!=='return' ? r.action.item : r.item
    let left:Candidate|null=null, right:Candidate|null=null
    for (const other of all) {
      if (Math.abs(other.s-r.s)>1.5 || !canTarget(r,other)) continue
      const side=other.d<r.d ? 'left' : 'right'
      const candidate=reachable(r,other,side,r,other,0,0,item)
      if (!candidate) continue
      if (side==='left' && (!left || order(candidate,left)<0)) left=candidate
      if (side==='right' && (!right || order(candidate,right)<0)) right=candidate
    }
    r.targets.left=left?.target.id??null
    r.targets.right=right?.target.id??null
  }
}

function counter(s:RaceState,target:RiderState,action:RiderAction,at:number,emit:Emit) {
  const incoming=action.side==='right'?'left':'right'
  const a=target.action
  if(target.attackTarget!==null && target.attackTarget!==PLAYER) return false
  // 预备和有效可能在同一个模拟步交界，比较命中在该步内的实际时刻。
  if(a) {
    if(a.side!==incoming || a.elapsed+at*DT+1e-9>=timingFor(target,a.kind,a.item).active) return false
  } else if(target.telegraph!==incoming) return false

  const p=s.riders[PLAYER]
  // 已耗尽、或动作启动后刚换到手的装备不能转移，仍然可以打断本次预备。
  const item=target.uses>0 && (!a || a.kind==='long' || a.item===target.item) ? target.item : null
  const uses=item ? target.uses : 0
  const success=!!item && draw(s,'transfer')<s.config.transferChance
  if(success) {
    p.item=item
    p.uses=uses
    target.item=null
    target.uses=0
  }
  target.telegraph=target.attackTarget=null
  target.action=target.queued=null
  emit('counter',PLAYER,{target:target.id,actionId:action.id,side:action.side,item,success,value:uses,at})
  return success
}

/** 事故模块确认摔车时消费最后一次失稳来源。恢复平衡、过期、重复的事故均不计。 */
export function creditKnockdown(s:RaceState,target:RiderState,at:number,emit:Emit) {
  const cause=target.lastHit
  target.lastHit=null
  if(!cause || cause.source===target.id || s.result) return
  const age=s.time+at*DT-cause.time
  const source=motorcycle(s,cause.source)
  if(!source || age<0 || age>2+1e-9) return
  source.knockdowns++
  if(target.style==='police') source.policeKnockdowns++
  remember(target,source.id,s.time+at*DT,'knockdown')
  emit('knockdown',source.id,{at,target:target.id,actionId:cause.actionId})
}

function hit(s:RaceState,r:RiderState,action:RiderAction,c:Candidate,other:Pose,road:Road,emit:Emit) {
  const {target,at}=c
  if (r.action!==action || action.hit || !ready(r) || !eligible(target)) return
  action.hit=true
  r.hits++
  const now=s.time+at*DT
  r.comboCount=r.comboTarget===target.id && now-r.comboAt<=COMBO_WINDOW+1e-9 ? r.comboCount+1 : 1
  r.comboTarget=target.id
  r.comboAt=now
  r.bestCombo=Math.max(r.bestCombo,r.comboCount)
  const impact=impacts[Math.min(r.comboCount,3)-1]
  const {kind,side,id,item}=action
  const kick=kind==='long'
  const point={
    s:other.s+(target.s-other.s)*at,
    d:other.d+(target.d-other.d)*at+(side==='right'?-.23:.23),
    h:other.h+(target.h-other.h)*at+(kick ? .78 : 1.12)
  }
  const loss=kick ? 28 : item==='bat' ? 36 : item==='baton' ? 30 : item==='chain' ? 25 : 22
  const push=kick ? 4.8 : item==='bat' ? 4.2 : item==='baton' ? 2.9 : 1.9
  // 对手之间也会争位，但降低互斗的体力损失，避免发车后整队接连摔车。
  const scale=r.id===PLAYER ? 1 : target.id===PLAYER ? damageScale[s.config.difficulty] : .3
  target.stamina=Math.max(0,target.stamina-Math.round(loss*impact.loss*scale))
  target.speed*=1-impact.slow*(kick ? .09 : item==='bat' ? .11 : .04)
  const sign=side==='right' ? 1 : -1
  const impulse=push*impact.push
  if(kick) {
    addKickSkid(target,sign,impulse)
    addKickSkid(r,-sign,impulse*KICK_RECOIL)
  } else target.skid=sign*impulse
  target.hitCooldown=.32
  target.lastHit={source:r.id,actionId:id,time:now}
  emit('hit',r.id,{actionId:id,side,kind,item,target:target.id,at,point,combo:r.comboCount})
  const stolen=r.id===PLAYER && counter(s,target,action,at,emit)
  remember(target,r.id,now,stolen ? 'stolen':r.comboCount>1 ? 'combo':'hit')
  if (kick && target.action && !target.action.hit) target.action=target.queued=null
  if (!target.stamina) crash(s,target,road,emit,at)
}

/** 运动预测完成后调用。相同时间先命中，再处理接触、资源和终局。 */
export function resolveActions(s:RaceState,before:RiderState[],road:Road,emit:Emit,scheduled:Scheduled[]=[]):void {
  if (s.phase!=='racing') return
  const timeline:Scheduled[]=[]
  const all=riders(s)
  const startOf=(r:RiderState)=>before[r.id]??before.find(x=>x.id===r.id)
  for (const r of all) {
    const a=r.action
    if (!a || a.hit || !ready(r)) continue
    const {active,returnAt}=timingFor(r,a.kind,a.item)
    const enter=Math.max(0,(active-a.elapsed)/DT)
    const exit=Math.min(1,(returnAt-a.elapsed)/DT)
    const start=startOf(r)
    if (enter>exit || !start) continue
    const options:Candidate[]=[]
    for (const target of all) {
      if (!canTarget(r,target)) continue
      const other=startOf(target)
      if(!other) continue
      const c=reachable(r,target,a.side,start,other,enter,exit,a.item)
      if (c) options.push(c)
    }
    // 若较早的接触让首选对象失效，同一有效段内的其余候选仍能参与判定。
    for (const c of options.sort(order)) timeline.push({at:c.at,run:()=>hit(s,r,a,c,startOf(c.target)!,road,emit)})
    if (a.elapsed<returnAt && a.elapsed+DT>=returnAt) {
      timeline.push({at:exit,run:()=>{
        if (r.action===a && !a.hit && ready(r)) {
          emit('miss',r.id,{at:exit,actionId:a.id,side:a.side,kind:a.kind,item:a.item})
        }
      }})
    }
  }
  timeline.push(...scheduled)
  timeline.sort((a,b)=>Math.abs(a.at-b.at)<1e-9 ? (a.priority??0)-(b.priority??0) : a.at-b.at)
  for (const event of timeline) {
    if (s.riders[0].finishTime!==null || s.phase!=='racing' || s.result) return
    event.run()
  }
  if (s.riders[0].finishTime!==null || s.phase!=='racing' || s.result) return
  for (const r of all) {
    const a=r.action
    if (!a || r.finishTime!==null || r.retired) continue
    const t=timingFor(r,a.kind,a.item)
    a.elapsed+=DT
    if (a.elapsed>=a.duration) r.action=null
    else a.phase=a.elapsed>=t.returnAt ? 'return' : a.elapsed>=t.active ? 'active' : 'windup'
  }
  updateHints(all)
}
