import type {Snapshot, Pose} from '../core/types'

const mix=(a:number,b:number,t:number)=>a+(b-a)*t
function pose(a:Pose,b:Pose,t:number){
  return {s:mix(a.s,b.s,t),d:mix(a.d,b.d,t),h:mix(a.h,b.h,t),yaw:mix(a.yaw,b.yaw,t)}
}
/** 只平滑连续运动量。离地切换、交还控制和跨局等离散变化直接使用当前状态。 */
export function interpolate(prev:Snapshot,next:Snapshot,t:number):Snapshot{
  if(t>=1||prev===next||prev.raceId!==next.raceId||next.phase!=='racing')return next
  return {...next, time:mix(prev.time,next.time,t),
    riders:next.riders.map((b,i)=>{
      const a=prev.riders[i]
      if(!a||a.id!==b.id||a.recovery||b.recovery||b.retired||b.finishTime!==null||Math.abs(a.s-b.s)>3)return b
      return {...b,...pose(a,b,t),lean:mix(a.lean,b.lean,t),wheelDistance:mix(a.wheelDistance,b.wheelDistance,t)}
    }),
    police:next.police.map(b=>{
      const a=prev.police.find(v=>v.id===b.id)
      if(!a||a.recovery||b.recovery||Math.abs(a.s-b.s)>3)return b
      return {...b,...pose(a,b,t),lean:mix(a.lean,b.lean,t),wheelDistance:mix(a.wheelDistance,b.wheelDistance,t)}
    }),
    traffic:next.traffic.map(b=>{
      const a=prev.traffic.find(v=>v.id===b.id)
      return a ? {...b,...pose(a,b,t)} : b
    })
  }
}
