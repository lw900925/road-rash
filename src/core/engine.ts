import {abandonRace} from './modes/race'
import {initialRace} from '../config/race'
import type {InputFrame, RaceConfig, RaceEvent, RaceState, RaceUpdate, Snapshot} from './types'

let serial = 0
/** 仅内部规则可以写 state。对外快照独立复制，事件按实际发生时刻稳定排序。 */
export class Engine {
  private state: RaceState
  private disposed = false
  constructor(config:RaceConfig, private readonly update:RaceUpdate) {
    this.state=initialRace(++serial, Object.freeze({...config}))
  }
  snapshot():Snapshot {
    return structuredClone(this.state)
  }
  advance(input:InputFrame):RaceEvent[] {
    const s=this.state
    if(this.disposed || s.result) return []
    if(input.step!==s.step+1) throw new Error('输入步号不连续')
    s.step++
    const events:RaceEvent[]=[]
    this.update(s,input,(type,source,data={})=>{
      events.push({raceId:s.raceId,step:s.step,type,source,seq:0,at:0,...data})
    })
    events.sort((a,b)=>a.at-b.at).forEach((e,i)=>e.seq=i)
    return events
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
