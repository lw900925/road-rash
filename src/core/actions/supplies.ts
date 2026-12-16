import { FIRST_BEND_END } from '../road'
import { PLAYER, type Emit, type Item, type RaceState, type RiderState, type Road, type Scheduled } from '../types'

const items:Item[]=['bat','baton','chain']

export function draw(s:RaceState, stream:'transfer'|'supplies') {
  const seed=(Math.imul(s.random[stream],1664525)+1013904223)>>>0
  s.random[stream]=seed
  return seed/4294967296
}

function clearRoad(road:Road,s:RaceState,position:number,arrival:number){
  // 预留约两秒观察和选线，避开盲弯、坡顶、落地点和预计同时到达的车流。
  for(let offset=-100;offset<=40;offset+=10){
    const lane=road.sample(position+offset)
    if(!lane.safe || Math.abs(lane.curvature)>.0033 || lane.width<10 || lane.surface!=='asphalt') return false
  }
  if(s.riders.some(r=>r.recovery && Math.abs(r.recovery.start.s-position)<50)) return false
  let nearby=0
  for(const car of s.traffic) {
    if(Math.abs(car.s-position)<30 || Math.abs(car.s+car.speed*arrival-position)<40) {
      if(++nearby>1 || Math.abs(car.d)<3.75+car.width/2) return false
    }
  }
  return true
}

const canCollect=(r:RiderState)=>!r.retired && r.finishTime===null && !r.recovery &&
  !r.protection && !r.stun && r.stamina>0 && r.durability>0

/** 每局单独生成，补给在最前方车手的视距之外就位，落在末位选手后才回收。 */
export function createSupplies(road:Road) {
  let next=FIRST_BEND_END+140, serial=20_000
  return (s:RaceState,before:RiderState[],emit:Emit):Scheduled[]=>{
    const scheduled:Scheduled[]=[]
    if(s.phase!=='racing' || s.result) return scheduled
    let front=s.riders[0], tail=front.s
    for(const r of s.riders) {
      if(r.retired || r.finishTime!==null) continue
      if(r.s>front.s) front=r
      tail=Math.min(tail,r.s)
    }
    if(next<=front.s+520 && next<road.length-120){
      next=Math.max(next,front.s+500)
      const arrival=(next-front.s)/Math.max(38,front.speed)
      if(next<road.length-120 && clearRoad(road,s,next,arrival)) {
        // 分散在三条线路，各有独立编号。领先者拾走一件，后车仍可争夺其余补给。
        const first=Math.floor(draw(s,'supplies')*items.length)
        const spread=2.45+draw(s,'supplies')*.55
        const offset=draw(s,'supplies')
        const middle=offset<.50 ? 0:offset<.75 ? 1.05:-1.05
        for(const [i,d] of [-spread+middle*.5,middle,spread+middle*.5].entries()){
          s.supplies.push({id:serial++,s:next,d,item:items[(first+i)%items.length]})
        }
        next+=260+draw(s,'supplies')*120
      } else next+=35
    }

    while(s.supplies.length && s.supplies[0].s<tail-65) s.supplies.shift()
    for(const supply of s.supplies){
      if(supply.s>front.s) break
      // 参赛数组保持编号顺序，完全同刻的候选由稳定排序保留较小编号。
      for(const r of s.riders){
        if(r.s<supply.s || !canCollect(r)) continue
        const start=before[r.id]
        if(!start || start.recovery || start.s>supply.s || r.s<=start.s) continue
        const at=(supply.s-start.s)/(r.s-start.s)
        const d=start.d+(r.d-start.d)*at, h=start.h+(r.h-start.h)*at
        // 库存充足的对手只顺路拿轮迹上的补给，空手或仅剩一次才主动争抢。
        const reach=r.id===PLAYER || r.uses<=1 ? .72 : .26
        if(Math.abs(d-supply.d)>reach || h>.45) continue
        scheduled.push({at,priority:15,run:()=>{
          // 更早的碰撞、冲线或拾取可能让本次候选失效。
          const index=s.supplies.indexOf(supply)
          if(index<0 || !canCollect(r) || r.s<supply.s || s.result) return
          s.supplies.splice(index,1)
          r.item=supply.item
          r.uses=5
          emit('pickup',r.id,{at,target:supply.id,item:supply.item,value:r.uses})
        }})
      }
    }
    return scheduled
  }
}
