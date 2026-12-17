import { DT, PLAYER, motorcycle, type Contact, type Emit, type RaceState, type RaceUpdate, type Road, type Scheduled } from './types'
import { assistDuel, incoming } from './duel'
import { drive, contacts } from './physics'
import { createPack } from './rivals'
import { createPasses } from './traffic'
import { createPolice } from './police'
import { prepareActions, resolveActions, applyContact, createSupplies, creditKnockdown } from './actions'
import { syncRepairs } from './actions/supplies'
import { refreshField } from './rivals/endless'
import { tickStart, rankAndFinish, arrestPlayer } from './modes/race'

function key(c:Contact) {
  return c.type==='rail' ? [c.a,'rail',c.side].join('/') : [c.a,c.b].join('/')
}
function available(state:RaceState,id:number){
  const r=motorcycle(state,id)
  return r && !r.recovery && !r.retired && r.finishTime===null
}

/** 只消费正式发生的接触和击倒。预测碰撞、普通命中和画面回放都不产生热度。 */
function withConsequences(s:RaceState, publish:Emit, police:ReturnType<typeof createPolice>):Emit {
  const emit:Emit=(type,source,extra)=>{
    publish(type,source,extra)
    const at=extra?.at??0
    if(type==='crash'){
      const injured=motorcycle(s,source)
      if(injured) creditKnockdown(s,injured,at,emit)
    }
    if(source!==PLAYER)return
    if(type==='contact' && extra?.object==='traffic' &&
        (extra.severity==='medium'||extra.severity==='severe')) {
      police.addHeat(s,8,at,publish)
    }
    if(type==='knockdown' && extra?.target!==undefined){
      const target=motorcycle(s,extra.target)
      if(target) police.addHeat(s,target.style==='police'?20:10,at,publish)
    }
  }
  return emit
}

/** 控制器和连续接触集合只属于一局。所有计时和判定在固定模拟步里完成。 */
export function raceUpdate(road:Road):RaceUpdate {
  const rivals=createPack(road), police=createPolice(road)
  const supplies=createSupplies(road), passes=createPasses()
  let touching=new Set<string>()
  return (s,input,publish)=>{
    if (s.phase!=='racing') {
      tickStart(s,publish)
      return
    }
    if(s.endless){
      road.advance?.(s.riders[PLAYER].s)
      syncRepairs(s,road)
      refreshField(s,road)
    }
    const emit=withConsequences(s,publish,police)
    const player=assistDuel(s,input)
    s.riders[PLAYER].warning=null
    const patrol=police.decide(s,emit)
    const inputs=rivals.decide(s,emit)
    inputs[PLAYER]=player
    for(const [id,controls] of patrol) inputs[id]=controls
    const bikes=[...s.riders,...s.police]
    const before=bikes.map(r=>({...r}))
    const previousTraffic=s.traffic.map(v=>({...v}))
    prepareActions(s,inputs,road,emit)
    rivals.traffic(s)

    const projectedD=new Map<number,number>()
    const scheduled:Scheduled[]=[]
    for (const [i,r] of bikes.entries()) {
      if(r.retired)continue
      if(r.finishTime!==null) {
        // 已冲线车继续驶离，不能在终点线上停成一堵墙。
        r.s+=Math.max(25,r.speed)*DT
        r.wheelDistance+=Math.max(25,r.speed)*DT
        continue
      }
      if(r.recovery||before[i].recovery) continue
      projectedD.set(r.id,drive(r,inputs[r.id],road))
      if(!before[i].boosting&&r.boosting)emit('boost',r.id)
      if(before[i].h>0&&r.h===0)scheduled.push({at:1,priority:15,run(){
        if(available(s,r.id))emit('land',r.id,{at:1})
      }})
    }
    const candidates=contacts([...before,...previousTraffic],[...bikes,...s.traffic],road,projectedD)
    const latest=new Set<string>()
    for(const c of candidates){
      scheduled.push({at:c.at,priority:c.type==='finish'?40:10,run(){
        if(s.result||!available(s,c.a)||(c.type==='rider'&&!available(s,c.b)))return
        if(c.type==='finish'){
          if(s.config.mode==='race' && s.riders[c.a]?.s>=s.config.length)rankAndFinish(s,[c],emit)
          return
        }
        const id=key(c)
        if(!touching.has(id)&&!latest.has(id)) applyContact(s,c,road,emit,before[PLAYER].s)
        latest.add(id)
      }})
    }
    scheduled.push(...supplies(s,before,emit), ...passes(s,before,previousTraffic,candidates,emit),
      ...police.schedule(s,before,emit,at=>arrestPlayer(s,at,emit,before[PLAYER].s)))
    resolveActions(s,before,road,emit,scheduled)
    incoming(s,bikes)
    touching=latest
    if(!s.result && s.config.mode==='race')rankAndFinish(s,[],emit)
    if(!s.result)s.time+=DT
    else for(const r of bikes)r.queued=null
  }
}
