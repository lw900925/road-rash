import { PLAYER, type RaceEvent, type Snapshot } from '../core/types'
import { airLoop, motorLoop, synthesize } from './synthesis'
import { feedbackCursor } from './feedback'

const MAX_SHORT = 10
type Cue = Parameters<typeof synthesize>[1]

function engineSound(ctx:AudioContext) {
  const master = ctx.createGain()
  master.gain.value = 0
  master.connect(ctx.destination)

  function loop(buffer:AudioBuffer, type:BiquadFilterType, q:number) {
    const source=ctx.createBufferSource(), filter=ctx.createBiquadFilter(), gain=ctx.createGain()
    source.buffer=buffer
    source.loop=true
    filter.type=type
    filter.Q.value=q
    gain.gain.value=0
    source.connect(filter).connect(gain).connect(master)
    source.start()
    return { source, filter, gain }
  }

  const motor=loop(motorLoop(ctx),'lowpass',.68)
  const air=airLoop(ctx)
  const wind=loop(air,'bandpass',.66)
  const tire=loop(air,'bandpass',1.5)
  tire.source.playbackRate.value=.84
  const clips=new Map<Cue,AudioBuffer>()
  const playing=new Map<AudioBufferSourceNode,StereoPannerNode|undefined>()
  let lastGear=0
  let boosted=false
  let shiftUntil=0
  let reset=true

  function release(source:AudioBufferSourceNode) {
    source.onended=null
    source.disconnect()
    playing.get(source)?.disconnect()
    playing.delete(source)
  }
  function stop(source:AudioBufferSourceNode) {
    source.stop()
    release(source)
  }
  function play(cue:Cue, side=0) {
    if (!clips.has(cue)) clips.set(cue,synthesize(ctx,cue))
    if (playing.size >= MAX_SHORT) stop(playing.keys().next().value!)
    const source=ctx.createBufferSource()
    source.buffer=clips.get(cue)!
    const pan=side && ctx.createStereoPanner ? ctx.createStereoPanner() : undefined
    if (pan) {
      pan.pan.value=side*.56
      source.connect(pan).connect(master)
    } else source.connect(master)
    playing.set(source,pan)
    source.onended=()=>release(source)
    source.start()
  }

  function event(e:RaceEvent) {
    const side=(e.side==='left' ? -1 : e.side==='right' ? 1 : 0) * (e.source===PLAYER ? 1 : -1)
    switch(e.type) {
      case 'abandon':case 'rise':case 'run':return
      case 'finish':if(e.source===PLAYER) play('finish');return
      case 'boost':if(!boosted) play('boost');boosted=true;return
      case 'action':play(e.kind==='long'?'kick':'action',side);return
      default:play(e.type,side)
    }
  }

  function update(s:Snapshot) {
    const p=s.riders[PLAYER], now=ctx.currentTime
    const active=s.phase==='countdown'||s.phase==='racing'
    const speed=active&&!p.recovery ? Math.min(1,Math.abs(p.speed)/72) : 0
    const load=p.brake || p.recovery ? 0 : p.throttle
    if (!reset && active && !p.recovery && lastGear && lastGear!==p.gear) {
      shiftUntil=now+.085
      play('shift')
    }
    if (!reset && p.boosting && !boosted && active) play('boost')
    lastGear=p.gear
    boosted=p.boosting
    const shifting=now<shiftUntil
    const rpm=p.recovery ? 1100 : Math.max(1000, Math.min(12800,p.rpm))
    const set=(param:AudioParam,value:number,tc=.042)=>{
      if(reset) {
        param.cancelScheduledValues(now)
        param.setValueAtTime(value,now)
      } else param.setTargetAtTime(value,now,tc)
    }
    set(motor.source.playbackRate,(rpm/3000)*(shifting ? .94 : 1),.026)
    set(motor.filter.frequency,420+rpm*.11+1300*load)
    set(motor.gain.gain,!active ? 0 : p.recovery ? .036 : (.19+.11*load+.085*speed)*(shifting ? .6 : 1))
    // 近车的风切由两车实际间距和相对速度控制，同速并行不重复触发。
    let pass=0
    if(active&&!p.recovery) for(const car of s.traffic) {
      const along=(car.s-p.s)/4, across=(car.d-p.d)/3
      if(Math.abs(along)>4 || Math.abs(across)>2) continue
      const relative=Math.min(1,Math.abs(p.speed-car.speed)/65)
      pass=Math.max(pass,relative/(1+along*along+across*across))
    }
    set(wind.filter.frequency,210+speed*1080+pass*1250)
    set(wind.gain.gain,speed*(.12+speed*.19)+(p.boosting&&active ? .1 : 0)+pass*.63,.04)
    set(tire.filter.frequency,550+speed*1180)
    set(tire.gain.gain,p.h>.03 ? 0 : speed*(.026+.38*p.brake+Math.min(.22,Math.abs(p.skid)*.08)))
    if(reset) master.gain.setTargetAtTime(.67,now,.012)
    reset=false
  }
  function silence() {
    master.gain.cancelScheduledValues(ctx.currentTime)
    master.gain.value=0
    for(const source of playing.keys()) stop(source)
    reset=true
    shiftUntil=0
  }
  function dispose() {
    silence()
    clips.clear()
    for(const {source,filter,gain} of [motor,wind,tire]) {
      source.stop()
      source.disconnect()
      filter.disconnect()
      gain.disconnect()
    }
    master.disconnect()
  }
  return {event,update,silence,dispose}
}

export function createAudio() {
  const consume=feedbackCursor()
  let ctx:AudioContext|undefined
  let graph:ReturnType<typeof engineSound>|undefined
  let muted=false, paused=true, disposed=false

  function close() {
    graph?.dispose()
    graph=undefined
    void ctx?.close().catch(()=>{})
    ctx=undefined
  }
  function unlock() {
    if(disposed) return
    paused=false
    if(muted) return
    try {
      if(!ctx) {
        const Audio=globalThis.AudioContext ?? (globalThis as typeof globalThis & {webkitAudioContext?:typeof AudioContext}).webkitAudioContext
        if(!Audio) return
        ctx=new Audio({latencyHint:'interactive'})
        graph=engineSound(ctx)
      }
      void ctx.resume().catch(()=>{})
    } catch {
      // 部分浏览器或系统会拒绝构造音频图，允许继续无声比赛。
      close()
    }
  }
  function silence() {
    graph?.silence()
    void ctx?.suspend().catch(()=>{})
  }
  return {
    unlock,
    update(state:Snapshot,events:readonly RaceEvent[]) {
      if(disposed) return
      const audible=graph && !paused && !muted && ctx?.state==='running' ? graph : undefined
      // 包括静音、暂停和解锁失败期间的事件也要消费，恢复时不能补播。
      consume(state.raceId,events,e=>audible?.event(e))
      audible?.update(state)
    },
    pause(){
      paused=true
      silence()
    },
    setMuted(value:boolean) {
      if(muted===value||disposed) return
      muted=value
      if(muted) silence()
      else if(!paused) unlock()
    },
    dispose() {
      disposed=true
      close()
    }
  }
}
