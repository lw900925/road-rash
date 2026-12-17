import {createScoring} from './modes/endless'
import {abandonRace} from './modes/race'
import {initialRace} from '../config/race'
import type {InputFrame, RaceConfig, RaceEvent, RaceState, RaceUpdate, Snapshot} from './types'

let serial = 0
/** 仅内部规则可以写 state。对外快照独立复制，事件按实际发生时刻稳定排序。 */
export class Engine {
  private readonly score?:ReturnType<typeof createScoring>
  private state: RaceState
  private disposed = false
  constructor(config:RaceConfig, private readonly update:RaceUpdate) {
    if(config.mode==='endless')this.score=createScoring()
    this.state=initialRace(++serial, Object.freeze({...config}))
  }
  snapshot():Snapshot {
    return structuredClone(this.state)
  }
  advance(input:InputFrame):RaceEvent[] {
    const s=this.state
    if(this.disposed || s.result) return []
    if(input.step!==s.step+1) throw new Error('输入步号不连续')
    const beforeS=s.riders[0].s, wasRecovering=!!s.riders[0].recovery, beforeTime=s.time
    s.step++
    const events:RaceEvent[]=[]
    this.update(s,input,(type,source,data={})=>{
      events.push({raceId:s.raceId,step:s.step,type,source,seq:0,at:0,...data})
    })
    events.sort((a,b)=>a.at-b.at).forEach((e,i)=>e.seq=i)
    // 发布前只消费已按步内时刻排序的事件，终局也包括本步中较早的得分。
    if(this.score && s.endless){
      this.score(s,events,beforeS,wasRecovering,beforeTime)
      this.freezeScore(s)
    }
    return events
  }
  private freezeScore(s:RaceState){
    if(s.result && s.endless) s.result=Object.freeze({...s.result,
      score:s.score,distance:s.endless.distance,bestCombo:s.endless.bestCombo})
  }
  clearQueued(){
    for(const r of [...this.state.riders,...this.state.police])r.queued=null
  }
  abandon(){
    if(this.disposed||this.state.result)return
    this.clearQueued()
    abandonRace(this.state,()=>{})
  }
  dispose(){this.disposed=true}
}
