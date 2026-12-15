import { DT, PLAYER, type ActionIntent, type Emit, type InputFrame, type Pose, type RaceState, type RiderAction, type RiderState, type Road, type Side } from '../types'
import { advanceRecovery, crash } from '../recovery'

export {applyContact} from '../recovery'

const timing={
  short:{active:.06,returnAt:.14,duration:.26},
  long:{active:.08,returnAt:.18,duration:.38},
  playerKick:{active:.08,returnAt:.18,duration:.30}
}
// 玩家每 20 步可以再踢一次。只缩短收腿，保留原命中窗口和对手动作。
const timingFor=(r:RiderState,kind:ActionIntent['kind'])=>
  r.id===PLAYER && kind==='long' ? timing.playerKick : timing[kind]
const remaining=(time:number)=>time>DT+1e-9 ? time-DT : 0
const ready=(r:RiderState)=>!r.recovery && r.finishTime===null && !r.protection && !r.stun
const eligible=(target:RiderState)=>!target.recovery && target.finishTime===null &&
  !target.protection && !target.hitCooldown

function begin(r:RiderState,intent:ActionIntent,emit:Emit) {
  const {id,side,kind}=intent
  r.action={id,side,kind,elapsed:0,duration:timingFor(r,kind).duration,phase:'windup',hit:false}
  emit('action',r.id,{side,kind,actionId:id})
}

export function prepareActions(s:RaceState,inputs:InputFrame[],road:Road,emit:Emit):void {
  if (s.phase!=='racing') return
  for (const r of s.riders) {
    if (r.finishTime!==null) continue
    r.protection=remaining(r.protection)
    r.stun=remaining(r.stun)
    r.hitCooldown=remaining(r.hitCooldown)
    r.skid=Math.abs(r.skid)>.015 ? r.skid*Math.exp(-DT*3.8) : 0
    if (r.recovery) {
      advanceRecovery(s,r,road,emit)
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
type Scheduled = {at:number;run:()=>void}

// 以相对位置裁剪有效时间段。静态提示与运动命中共用同一组边界。
function intersect(window:Window,from:number,to:number,lo:number,hi:number) {
  const v=to-from
  if (Math.abs(v)<1e-10) return from>=lo && from<=hi
  const a=(lo-from)/v, b=(hi-from)/v
  window.enter=Math.max(window.enter,Math.min(a,b))
  window.exit=Math.min(window.exit,Math.max(a,b))
  return window.enter<=window.exit
}

function reachable(source:Pose,target:RiderState,side:Side,start:Pose,other:Pose,enter:number,exit:number):Candidate|null {
  const sign=side==='right' ? 1 : -1
  const w={enter,exit}
  const s=other.s-start.s, d=(other.d-start.d)*sign, h=other.h-start.h
  const endS=target.s-source.s, endD=(target.d-source.d)*sign, endH=target.h-source.h
  if (!intersect(w,s,endS,-1.5,1.5) || !intersect(w,d,endD,.55,2.15) || !intersect(w,h,endH,-.85,.85)) return null
  const at=w.enter
  const distance=(s+(endS-s)*at)**2+(d+(endD-d)*at)**2+(h+(endH-h)*at)**2
  return {target,at,distance}
}

const order=(a:Candidate,b:Candidate)=>a.at-b.at || a.distance-b.distance || a.target.id-b.target.id

function updateHints(s:RaceState) {
  for (const r of s.riders) {
    r.targets.left=r.targets.right=null
    if (!ready(r)) continue
    let left:Candidate|null=null, right:Candidate|null=null
    for (const other of s.riders) {
      if (r===other || !eligible(other) || Math.abs(other.s-r.s)>1.5) continue
      const side=other.d<r.d ? 'left' : 'right'
      const candidate=reachable(r,other,side,r,other,0,0)
      if (!candidate) continue
      if (side==='left' && (!left || order(candidate,left)<0)) left=candidate
      if (side==='right' && (!right || order(candidate,right)<0)) right=candidate
    }
    r.targets.left=left?.target.id??null
    r.targets.right=right?.target.id??null
  }
}

function hit(s:RaceState,r:RiderState,action:RiderAction,c:Candidate,road:Road,emit:Emit) {
  const {target,at}=c
  if (r.action!==action || action.hit || !ready(r) || !eligible(target)) return
  action.hit=true
  r.hits++
  r.nitro=Math.min(100,r.nitro+3)
  const {kind,side,id}=action
  const kick=kind==='long'
  target.stamina=Math.max(0,target.stamina-(kick ? 28 : 22))
  target.speed*=kick ? .91 : .96
  target.skid=(side==='right' ? 1 : -1)*(kick ? 4.8 : 1.9)
  target.hitCooldown=.32
  if (kick && target.action && !target.action.hit) target.action=target.queued=null
  emit('hit',r.id,{actionId:id,side,kind,target:target.id,at})
  if (!target.stamina) crash(s,target,road,emit,at)
}

/** 运动预测完成后调用。相同时间先命中，再执行调用方排好序的接触与冲线。 */
export function resolveActions(s:RaceState,before:RiderState[],road:Road,emit:Emit,scheduled:Scheduled[]=[]):void {
  if (s.phase!=='racing') return
  const timeline:Scheduled[]=[]
  for (const r of s.riders) {
    const a=r.action
    if (!a || a.hit || !ready(r)) continue
    const {active,returnAt}=timingFor(r,a.kind)
    const enter=Math.max(0,(active-a.elapsed)/DT)
    const exit=Math.min(1,(returnAt-a.elapsed)/DT)
    if (enter>exit) continue
    const options:Candidate[]=[]
    for (const target of s.riders) {
      if (target===r || !eligible(target)) continue
      const c=reachable(r,target,a.side,before[r.id],before[target.id],enter,exit)
      if (c) options.push(c)
    }
    // 若较早的接触让首选对象失效，同一有效段内的其余候选仍能参与判定。
    for (const c of options.sort(order)) timeline.push({at:c.at,run:()=>hit(s,r,a,c,road,emit)})
    if (a.elapsed<returnAt && a.elapsed+DT>=returnAt) {
      timeline.push({at:exit,run:()=>{
        if (r.action===a && !a.hit && ready(r)) {
          emit('miss',r.id,{at:exit,actionId:a.id,side:a.side,kind:a.kind})
        }
      }})
    }
  }
  timeline.push(...scheduled)
  timeline.sort((a,b)=>Math.abs(a.at-b.at)<1e-9 ? 0 : a.at-b.at)
  for (const event of timeline) {
    if (s.riders[0].finishTime!==null || s.phase!=='racing' || s.result) return
    event.run()
  }
  if (s.riders[0].finishTime!==null || s.phase!=='racing' || s.result) return
  for (const r of s.riders) {
    const a=r.action
    if (!a || r.finishTime!==null) continue
    const t=timingFor(r,a.kind)
    a.elapsed+=DT
    if (a.elapsed>=a.duration) r.action=null
    else a.phase=a.elapsed>=t.returnAt ? 'return' : a.elapsed>=t.active ? 'active' : 'windup'
  }
  updateHints(s)
}
