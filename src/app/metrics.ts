import type {Snapshot} from '../core/types'

export function stats(samples:number[]){
  const a=samples.slice().sort((l,r)=>l-r)
  const quantile=(p:number)=>a[Math.max(0,Math.ceil(a.length*p)-1)] ?? null
  return {frames:a.length, median:quantile(.5), p95:quantile(.95), slow:a.filter(v=>v>50).length}
}
export class Metrics {
  times:number[]=[]
  warmup:number[]=[]
  input:number[]=[]
  parts=Array.from({length:3},()=>({seconds:0,nearby:0,windows:0,alone:0,longestAlone:0}))
  private pending:number|null=null
  private targets=new Set<number>()
  private sampleTime=0
  recordInput(time:number){this.pending??=time}
  sample(s:Snapshot,ms:number){
    if(ms>0)(s.time<5 ? this.warmup : this.times).push(ms)
    if(this.pending!==null){
      this.input.push(Math.max(0,performance.now()-this.pending))
      this.pending=null
    }
    const p=s.riders[0],dt=s.time-this.sampleTime
    this.sampleTime=s.time
    if(dt<=0||p.recovery)return
    const part=this.parts[p.s<2400?0:p.s<5600?1:2]
    part.seconds+=dt
    const near=s.riders.filter(r=>r.id && !r.recovery && r.finishTime===null && Math.abs(r.s-p.s)<45)
    part.nearby+=near.length*dt
    part.alone=near.length?0:part.alone+dt
    part.longestAlone=Math.max(part.alone,part.longestAlone)
    const targets=new Set(Object.values(p.targets).filter((id):id is number=>id!==null))
    for(const id of targets)if(!this.targets.has(id))part.windows++
    this.targets=targets
  }
  report(){
    return {draw:stats(this.times),warmup:stats(this.warmup),inputToDrawMs:stats(this.input),
      sections:this.parts.map(a=>({meanNearby:a.seconds?a.nearby/a.seconds:0,
        seconds:a.seconds,windows:a.windows,longestAlone:a.longestAlone}))}
  }
}
