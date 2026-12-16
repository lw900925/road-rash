import { BIKE } from '../../config/race'
import { PLAYER, type Contact, type Emit, type RaceState, type RiderState, type Scheduled, type TrafficState } from '../types'

type Passage = {
  crossed:boolean; touched:boolean; closed:boolean
  clearance:number; peakApproach:number
}
const lerp = (a:number,b:number,t:number) => a + (b-a)*t
const eligible = (p:RiderState) => !p.recovery && !p.retired && !p.protection && p.finishTime===null

// 转向时机车在道路纵、横两轴的投影会变化，车尾分离时刻要用步初和步末各自的尺寸。
function projection(p:RiderState, car:TrafficState) {
  const pc=Math.abs(Math.cos(p.yaw)), ps=Math.abs(Math.sin(p.yaw))
  const cc=Math.abs(Math.cos(car.yaw)), cs=Math.abs(Math.sin(car.yaw))
  return {
    along:(pc*BIKE.length+ps*BIKE.width+cc*car.length+cs*car.width)/2,
    across:(pc*BIKE.width+ps*BIKE.length+cc*car.width+cs*car.length)/2
  }
}

/** 一辆社会车只跟踪到离开本局的活动集合。用物理模块的接触结果统一取消奖励。 */
export function createPasses() {
  const passages = new Map<number,Passage>()
  return (s:RaceState, before:RiderState[], previousTraffic:TrafficState[], contacts:Contact[], emit:Emit):Scheduled[] => {
    const rewards:Scheduled[]=[]
    const p=s.riders[PLAYER], prev=before[PLAYER]
    for(const id of passages.keys()) if(!s.traffic.some(c=>c.id===id)) passages.delete(id)
    for(const car of s.traffic) {
      const old=previousTraffic.find(c=>c.id===car.id)
      if(!old) continue
      const from=old.s-prev.s, to=car.s-p.s
      const radius=(car.length+car.width+BIKE.length+BIKE.width)/2
      if(Math.min(from,to)>radius || Math.max(from,to)<-radius) continue
      const start=projection(prev,old), end=projection(p,car)
      const front0=from-start.along, front1=to-end.along
      const rear0=-from-start.along, rear1=-to-end.along
      if(Math.min(front0,front1)>0 || Math.min(rear0,rear1)>0) continue
      const enter=front0>0 ? front0/(front0-front1) : rear0>0 ? rear0/(rear0-rear1) : 0
      const exit=front1>0 ? front0/(front0-front1) : rear1>0 ? rear0/(rear0-rear1) : 1
      let pass=passages.get(car.id)
      if(!pass) {
        pass={crossed:false,touched:false,closed:false,clearance:Infinity,peakApproach:0}
        passages.set(car.id,pass)
      }
      if(pass.closed || pass.touched) continue
      if(!eligible(prev) || !eligible(p) || contacts.some(c=>c.a===PLAYER && c.type!=='finish' &&
        ((c.type==='traffic' && c.b===car.id) || (c.at>=enter && c.at<=exit)))) {
        pass.touched=true
        continue
      }

      // 只量车身纵向重叠期间的净距。90 km/h 的门槛按中心交叉时的本车速度判断。
      const d0=old.d-prev.d, d1=car.d-p.d
      const a=lerp(d0,d1,enter), b=lerp(d0,d1,exit)
      const gap=a*b<0 ? 0 : Math.min(Math.abs(a)-lerp(start.across,end.across,enter),
                                     Math.abs(b)-lerp(start.across,end.across,exit))
      pass.clearance=Math.min(pass.clearance,gap)
      pass.peakApproach=Math.max(pass.peakApproach,prev.speed-old.speed,p.speed-car.speed)
      if(from>0 && to<=0) {
        const t=from/(from-to)
        const dh=lerp(prev.h-old.h,p.h-car.h,t)
        pass.crossed=lerp(prev.speed,p.speed,t)>=25 && dh<car.height && dh>-BIKE.height
      }
      if(front1>0) {
        // 贴近后退回原车后方，本次未通过。下次接近须重新取得速度及净距资格。
        passages.delete(car.id)
        continue
      }
      if(rear1<=0 || !pass.crossed || pass.peakApproach<=0 ||
         pass.clearance<=0 || pass.clearance>.6+1e-9) continue
      rewards.push({at:exit,priority:15,run:()=>{
        if(pass.closed || pass.touched || !eligible(p) || s.phase!=='racing' || s.result || car.s-p.s>=-end.along) return
        pass.closed=true
        p.nearMisses++
        const value=Math.min(8,100-p.nitro)
        p.nitro+=value
        emit('nearMiss',PLAYER,{target:car.id,at:exit,side:d1<0?'left':'right',value})
      }})
    }
    return rewards
  }
}
