import type {Result} from '../core/types'

type Reason=Result['reason']|undefined

// 只给结算镜头与声音用。终局后不再更新比赛物理或成绩。
export function coastDuration(reason:Reason) {
  return reason==='broken'?2.55:reason==='arrested'?.85:reason==='finish'?11:0
}
export function coastStart(reason:Reason,speed:number,previous:number) {
  if(reason==='broken')return Math.min(39,Math.max(2,speed||previous||5))
  return Math.max(0,speed||(reason==='arrested'?previous:0))
}
export function coastTime(reason:Reason,t:number) {
  // 损坏时短暂慢放，连续过渡到正常时间。
  return reason==='broken'?t-.42*(1-Math.exp(-t/.7)):t
}
export function coastDistance(speed:number,t:number,stop:number) {
  if(!stop)return 0
  const until=Math.min(t,stop)
  return speed*until*(1-until/(2*stop))
}
