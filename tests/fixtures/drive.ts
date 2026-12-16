import { BIKE, neutral } from '../../src/config/race'
import type { Snapshot } from '../../src/core/types'
import { createRoad } from '../../src/core/road'

export type Strategy = 'cruise'|'duel'|'sprint'|'recover'|'stop'|'damage'|'pass'|'supply'|'boost'
const road=createRoad()

/** 仅从当前赛况选择驾驶输入。每四步采样，保留首阶段的键盘转向幅度和巡航速度。 */
export function driver(strategy:Strategy){
  const input=neutral()
  let nextUpdate=0, nextAction=0, attempt=false
  return (s:Snapshot)=>{
    const p=s.riders[0]
    input.step=s.step+1
    input.actions=[]
    if(p.recovery){
      input.throttle=input.steer=input.brake=0
      input.nitro=false
    } else if(input.step>=nextUpdate){
      nextUpdate=input.step+4
      const seek=strategy==='recover'
      if(seek && p.s>980 && p.s<2300 && s.traffic.some(v=>v.speed<0 && v.s>p.s && v.s-p.s<230))attempt=true
      const stopping=strategy==='stop' && (s.police.some(c=>Math.abs(c.s-p.s)<15) || input.brake>0)
      const hazard=strategy==='damage' && s.traffic
        .filter(v=>v.s>p.s && v.s-p.s<(v.speed<0?230:135))
        .sort((a,b)=>(a.s-p.s)/Math.max(1,p.speed-a.speed)-(b.s-p.s)/Math.max(1,p.speed-b.speed))[0]
      // 在可见的社会车旁保留约三十厘米净距，等车尾分离才回到路中。
      const beside=strategy==='pass' && s.traffic
        .filter(v=>v.s-p.s>=-9 && v.s-p.s<(v.speed<0?155:95))
        .sort((a,b)=>a.s-b.s)[0]
      const supply=strategy==='supply' && s.supplies.find(b=>b.s-p.s>0 && b.s-p.s<100)
      const fuel=strategy==='boost' && s.nitroSupplies.find(b=>b.s-p.s>0 && b.s-p.s<95 && !b.claimed.includes(0))
      const target=fuel ? fuel.d : supply ? supply.d : beside ? beside.d-Math.sign(beside.d)*((beside.width+BIKE.width)/2+.3)
        : hazard ? hazard.d : attempt && !p.crashes && p.s<2690 ? -5.15:0
      const turn=road.sample(p.s+7).curvature*p.speed*p.speed/18.5+.33*(target-p.d)-p.yaw*2.7-p.steer*.32
      input.brake=Number(stopping)
      input.throttle=Number(!stopping && (p.speed<47.5 || p.s>7100 || strategy==='sprint' || strategy==='stop' || strategy==='boost'))
      input.steer=turn<-.15 ? -1 : turn>.15 ? 1 : 0
      input.nitro=!stopping && (p.s>7420 || (strategy==='boost' && p.speed>42 && p.nitro>0))
      if((strategy==='duel'||seek) && s.time>=nextAction && (p.targets.left!==null || p.targets.right!==null)){
        input.actions.push({id:input.step,side:p.targets.left!==null?'left':'right',kind:'short',timeMs:s.time*1000})
        nextAction=s.time+.46
        nextUpdate+=3
      }
    }
    return input
  }
}
