import { DT, type Contact, type RaceState, type RaceUpdate, type Road } from './types'
import { drive, contacts } from './physics'
import { createPack } from './rivals'
import { prepareActions, resolveActions, applyContact } from './actions'
import { tickStart, rankAndFinish } from './modes/race'

function key(c:Contact) {
  return c.type==='rail' ? [c.a,'rail',c.side].join('/') : [c.a,c.b].join('/')
}
function available(state:RaceState,id:number){
  const r=state.riders[id]
  return r && !r.recovery && r.finishTime===null
}

/** 单局独享决策器和接触集合。步初统一决策，位置预测完成后按物理时刻派发后果。 */
export function raceUpdate(road:Road):RaceUpdate {
  const rivals=createPack(road)
  let touching=new Set<string>()
  return (s,input,emit)=>{
    if (s.phase!=='racing') {
      tickStart(s,emit)
      return
    }
    const inputs=rivals.decide(s,emit)
    inputs[0]=input
    const before=s.riders.map(r=>({...r}))
    const previous=[...before,...s.traffic.map(v=>({...v}))]
    prepareActions(s,inputs,road,emit)
    rivals.traffic(s)
    const projectedD=new Map<number,number>()
    for (const r of s.riders) {
      if(r.finishTime!==null) {
        // 已冲线车继续驶离，不能在终点线上停成一堵墙。
        r.s+=Math.max(25,r.speed)*DT
        r.wheelDistance+=Math.max(25,r.speed)*DT
        continue
      }
      if(r.recovery||before[r.id].recovery) continue
      projectedD.set(r.id,drive(r,inputs[r.id],road))
      if(!before[r.id].boosting&&r.boosting)emit('boost',r.id)
      if(before[r.id].h>0&&r.h===0)emit('land',r.id,{at:1})
    }
    const candidates=contacts(previous,[...s.riders,...s.traffic],road,projectedD)
    const latest=new Set<string>()
    const scheduled=candidates.map(c=>({at:c.at,run:()=>{
      if(s.result||!available(s,c.a)||(c.type==='rider'&&!available(s,c.b)))return
      if(c.type==='finish') {
        if(s.riders[c.a].s>=s.config.length)rankAndFinish(s,[c],emit)
        return
      }
      const id=key(c)
      if(!touching.has(id)&&!latest.has(id))applyContact(s,c,road,emit)
      latest.add(id)
    }}))
    resolveActions(s,before,road,emit,scheduled)
    touching=latest
    if(!s.result)rankAndFinish(s,[],emit)
    if(!s.result)s.time+=DT
    else for(const r of s.riders)r.queued=null
  }
}
