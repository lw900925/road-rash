import { bikes as specs } from '../../config/catalog'
import type { RaceState, Road, TrafficState } from '../types'

export const LANE_FRACTION = .367
type Interval = [number,number]

/**
 * 在时间轴上保留从当前横向位置可以连续到达的区间。每一段都检查整段扫过的
 * 障碍物，上一段可达位置和本段通道必须相交，不能瞬间越过占用的车道。
 */
export function hasRoute(state:RaceState,road:Road,car:TrafficState,speed:number,until:number) {
  const p=state.riders[0]
  const player=specs[p.bike]
  const bikes=[...state.riders.slice(1),...state.police].filter(r=>!r.retired && r.finishTime===null)
  const traffic=[...state.traffic,car]
  let reach:Interval[]=[[p.d,p.d]]
  const dt=.2
  for(let start=0;start<until;start+=dt) {
    const end=Math.min(until,start+dt)
    const a=road.sample(p.s+speed*start), b=road.sample(p.s+speed*end)
    const edge=Math.min(a.width,b.width)/2-player.width/2-.15
    const blocked:Interval[]=[]
    for(const v of traffic) {
      const gap=v.s-p.s, dv=v.speed-speed
      const margin=(v.length+player.length)/2+1
      if(Math.min(gap+dv*start,gap+dv*end)>margin || Math.max(gap+dv*start,gap+dv*end)<-margin) continue
      const d0=Math.sign(v.speed)*a.width*LANE_FRACTION
      const d1=Math.sign(v.speed)*b.width*LANE_FRACTION
      const buffer=(v.width+player.width)/2+.28
      blocked.push([Math.min(d0,d1)-buffer,Math.max(d0,d1)+buffer])
    }
    for(const r of bikes) {
      if(r.recovery) {
        const {person,bike,start:fall}=r.recovery
        if(start<4 && fall.s+18>=a.s && fall.s-6<=b.s) {
          blocked.push([Math.min(person.d,bike.d)-2,Math.max(person.d,bike.d)+2])
        }
        continue
      }
      const gap=r.s-p.s, dv=r.speed-speed
      const margin=(player.length+specs[r.bike].length)/2+.6
      if(Math.min(gap+dv*start,gap+dv*end)>margin || Math.max(gap+dv*start,gap+dv*end)<-margin) continue
      const offset=Math.max(-1,Math.min(1,r.speed*Math.sin(r.yaw)*Math.min(end,.5)))
      const buffer=(player.width+specs[r.bike].width)/2+(r.style==='police'?.42:.2)
      blocked.push([r.d+Math.min(0,offset)-buffer,r.d+Math.max(0,offset)+buffer])
    }
    blocked.sort((x,y)=>x[0]-y[0])
    const next:Interval[]=[]
    // 留出反应时间，在弯道里收紧每秒可用的横移距离。
    const shift=Math.min(a.grip??1,b.grip??1)*Math.max(0,end-Math.max(.4,start))*(Math.abs(b.curvature)>.0025?1.6:2.8)
    function open(lo:number,hi:number) {
      if(hi<=lo) return
      for(const [left,right] of reach) {
        if(left>hi || right<lo) continue
        const low=Math.max(lo,left-shift), high=Math.min(hi,right+shift)
        const last=next[next.length-1]
        if(last && low<=last[1]) last[1]=Math.max(last[1],high)
        else next.push([low,high])
      }
    }
    let left=-edge
    for(const [low,high] of blocked) {
      open(left,Math.min(low,edge))
      left=Math.max(left,high)
      if(left>=edge) break
    }
    open(left,edge)
    if(!next.length) return false
    reach=next
  }
  return true
}
