import type {RaceEvent, Snapshot, RoadSample} from '../core/types'

export function stats(samples:number[]){
  const a=samples.slice().sort((l,r)=>l-r)
  const quantile=(p:number)=>a[Math.max(0,Math.ceil(a.length*p)-1)] ?? null
  return {frames:a.length, median:quantile(.5), p95:quantile(.95), slow:a.filter(v=>v>50).length}
}
function section(){
  return {seconds:0,nearby:0,windows:0,alone:0,longestAlone:0,
    windowSeconds:0,relativeSpeed:0,quiet:0,longestQuiet:0,passes:0,leaderGap:0,recovery:0}
}

export class Metrics {
  // 无尽只统计每组最近 8192 个样本。常规比赛仍保留全场精确分位数。
  private cursors=new Map<number[],number>()
  private times:number[]=[]
  private warmup:number[]=[]
  private input:number[]=[]
  private parts=[section(),section(),section()]
  private pending:number|null=null
  private targets=new Set<number>()
  private ahead=new Set<number>()
  private sampleTime=0
  private scenes={
    wet:[] as number[],ice:[] as number[],landing:[] as number[],tunnel:[] as number[],weather:[] as number[],
    grid:[] as number[],traffic:[] as number[],pursuit:[] as number[],
    threeStars:[] as number[],action:[] as number[],recovery:[] as number[]
  }
  private peak={traffic:0,police:0,stars:0}
  private events:Partial<Record<RaceEvent['type'],number>>={}
  recordInput(time:number){this.pending??=time}
  clearInput(){this.pending=null}

  /** 逐模拟步采样，避免一次绘制补算多步时跳过短暂的并排机会。 */
  observe(s:Snapshot){
    const p=s.riders[0], dt=s.time-this.sampleTime
    this.sampleTime=s.time
    if(dt<=0)return
    // 滑行车与步末冲过终点的预测位置都不等于正式竞速进度。
    const distance=p.finishTime!==null?s.config.length:p.recovery?.start.s??p.s
    const part=s.endless ?
      this.parts[s.endless.distance<2000?0:s.endless.distance<8000?1:2] :
      this.parts[distance<s.config.length*.3?0:distance<s.config.length*.7?1:2]
    const near=new Set<number>()
    let leader=-Infinity
    for(const r of s.riders){
      if(!r.id || r.retired)continue
      const progress=r.finishTime!==null?s.config.length:r.recovery?.start.s??r.s
      leader=Math.max(leader,progress)
      if(progress>distance)this.ahead.add(r.id)
      if(progress<distance && this.ahead.delete(r.id) && !p.recovery && !r.recovery)part.passes++
      if(!r.recovery && r.finishTime===null && Math.abs(r.s-p.s)<45)near.add(r.id)
    }
    part.leaderGap=Number.isFinite(leader)?leader-distance:0
    if(p.recovery){
      this.targets.clear()
      part.recovery+=dt
      part.alone=part.quiet=0
      return
    }
    part.seconds+=dt
    part.nearby+=near.size*dt
    part.alone=near.size?0:part.alone+dt
    part.longestAlone=Math.max(part.alone,part.longestAlone)
    const visible=[p.targets.left,p.targets.right]
    for(const id of this.targets){
      if(visible.includes(id))continue
      // 受击保护会暂时隐藏提示。同一辆车仍在身边时不把它一次次算作新机会。
      const r=s.riders[id]
      if(!r.hitCooldown||!near.has(id)||Math.abs(r.s-p.s)>1.5||Math.abs(r.d-p.d)>2.15)this.targets.delete(id)
    }
    let open=false
    for(const id of visible){
      if(id===null||!near.has(id))continue
      open=true
      if(!this.targets.has(id)){this.targets.add(id);part.windows++}
      part.windowSeconds+=dt
      part.relativeSpeed+=Math.abs(s.riders[id].speed-p.speed)*dt
    }
    part.quiet=open?0:part.quiet+dt
    part.longestQuiet=Math.max(part.longestQuiet,part.quiet)
  }

  /** 绘制帧与模拟步分开计数，性能统计不参与比赛判定。 */
  sample(s:Snapshot,ms:number,events:readonly RaceEvent[]=[],lane?:RoadSample,drew=true){
    if(s.time>this.sampleTime)this.observe(s)
    const append=(values:number[],sample=ms)=>{
      if(!s.endless || values.length<8192)values.push(sample)
      else{
        const i=this.cursors.get(values)??0
        values[i]=sample
        this.cursors.set(values,(i+1)%8192)
      }
    }
    if(ms>0){
      const frames=s.time<5 ? this.warmup : this.times
      append(frames)
      if(lane){
        if(lane.surface==='wet'||lane.surface==='ice')append(this.scenes[lane.surface])
        if(lane.landing)append(this.scenes.landing)
        if(lane.tunnel)append(this.scenes.tunnel)
        if(lane.weather)append(this.scenes.weather)
      }
      if(s.time<5)append(this.scenes.grid)
      if(s.traffic.some(v=>Math.abs(v.s-s.riders[0].s)<50))append(this.scenes.traffic)
      if(s.police.some(v=>v.duty==='pursuit'))append(this.scenes.pursuit)
      if(s.pursuit.stars===3 && s.police.filter(v=>v.duty==='pursuit').length===3)append(this.scenes.threeStars)
      if(s.riders[0].action)append(this.scenes.action)
      if(s.riders[0].recovery)append(this.scenes.recovery)
    }
    this.peak.traffic=Math.max(this.peak.traffic,s.traffic.length)
    this.peak.police=Math.max(this.peak.police,s.police.length)
    this.peak.stars=Math.max(this.peak.stars,s.pursuit.maxStars)
    for(const e of events)if(e.source===0||e.target===0)this.events[e.type]=(this.events[e.type]??0)+1
    if(drew&&this.pending!==null){
      append(this.input,Math.max(0,performance.now()-this.pending))
      this.pending=null
    }
  }
  report(){
    return {draw:stats(this.times),warmup:stats(this.warmup),inputToDrawMs:stats(this.input),
      scenes:Object.fromEntries(Object.entries(this.scenes).map(([key,value])=>[key,stats(value)])),
      peak:{...this.peak},events:{...this.events},
      sections:this.parts.map(a=>({meanNearby:a.seconds?a.nearby/a.seconds:0,
        seconds:a.seconds,windows:a.windows,longestAlone:a.longestAlone,longestQuiet:a.longestQuiet,
        secondsPerWindow:a.windows?a.seconds/a.windows:null,meanDuration:a.windows?a.windowSeconds/a.windows:0,
        meanRelativeSpeed:a.windowSeconds?a.relativeSpeed/a.windowSeconds:0,
        passes:a.passes,leaderGap:a.leaderGap,recovery:a.recovery}))}
  }
}
