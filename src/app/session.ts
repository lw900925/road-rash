import { Engine } from '../core/engine'
import { DT, type InputFrame, type RaceEvent, type Snapshot } from '../core/types'

export type ReadInput=(step:number, endMs:number)=>InputFrame
export class Session {
  current:Snapshot
  previous:Snapshot
  paused=false
  droppedMs=0
  cappedFrames=0
  private last:number|null=null
  private lag=0
  private closed=false
  constructor(private readonly engine:Engine){
    this.current=this.previous=engine.snapshot()
  }
  get alpha(){return this.paused ? 1:this.lag/(DT*1000)}
  freeze(){
    if(this.closed||this.paused||this.current.result) return
    this.engine.clearQueued()
    this.current=this.engine.snapshot()
    this.paused=true
    this.resetClock()
  }
  resume(){
    if(!this.paused||this.closed) return
    this.paused=false
    this.resetClock()
  }
  private resetClock(){this.last=null;this.lag=0;this.previous=this.current}
  frame(now:number,read:ReadInput,observe?:(s:Snapshot)=>void):RaceEvent[] {
    if(this.closed||this.paused||this.current.result) return []
    const delta=Math.max(0,now-(this.last??now))
    this.last=now
    this.lag+=delta
    const ms=DT*1000, count=Math.floor((this.lag+1e-7)/ms)
    if(count>5){
      this.cappedFrames++
      this.droppedMs+=(count-5)*ms
      this.lag-=(count-5)*ms
    }
    const events:RaceEvent[]=[]
    for(let i=0;i<Math.min(count,5)&&!this.current.result&&!this.paused;i++){
      this.lag=Math.max(0,this.lag-ms)
      const input=read(this.current.step+1,now-this.lag)
      if(this.paused||this.closed) break
      events.push(...this.engine.advance(input))
      this.previous=this.current
      this.current=this.engine.snapshot()
      observe?.(this.current)
    }
    return events
  }
  abandon(){
    if(this.closed)return
    this.engine.abandon()
    this.current=this.previous=this.engine.snapshot()
  }
  dispose(){this.closed=true;this.engine.dispose();this.resetClock()}
}
