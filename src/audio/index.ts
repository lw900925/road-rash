import { PLAYER, type RaceEvent, type Road, type Snapshot } from '../core/types'
import { airLoop, motorLoop, rainLoop, synthesize } from './synthesis'
import { createSirens } from './sirens'
import { feedbackCursor } from './feedback'

const MAX_SHORT = 10
type Cue = Parameters<typeof synthesize>[1]

function engineSound(ctx:AudioContext, initial:Snapshot, volume:number, road?:Road) {
  const track=initial.config.track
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

  const motor=loop(motorLoop(ctx,initial.riders[PLAYER].bike),'lowpass',.68)
  const air=airLoop(ctx)
  const wind=loop(air,'bandpass',.66)
  const tire=loop(air,'bandpass',1.5)
  tire.source.playbackRate.value=.84
  // 风雪与高原阵风共用风噪缓冲，使用与行驶风声不同的速率及频带。
  const weather=track==='sunset' ? null :
    loop(track==='neon'?rainLoop(ctx):air, 'bandpass', track==='snow'?2.2:.8)
  if(weather) weather.source.playbackRate.value=track==='neon'?1:track==='snow' ? .67 : .53
  // 隧道只反射发动机，保留近车、警笛和动作的方向。没有反馈回路。
  function reflections() {
    const delay=ctx.createDelay(.1), filter=ctx.createBiquadFilter(), gain=ctx.createGain()
    delay.delayTime.value=.063
    filter.type='lowpass'
    filter.frequency.value=1350
    gain.gain.value=0
    motor.gain.connect(delay).connect(filter).connect(gain).connect(master)
    return {delay,filter,gain}
  }
  const echo=track==='neon' ? reflections():null
  const sirens=createSirens(ctx,master)
  let peakShort=0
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
    peakShort=Math.max(peakShort,playing.size)
    source.onended=()=>release(source)
    source.start()
  }

  function event(e:RaceEvent, lastStars:number) {
    // 预警已采用玩家视角，其他车手的命中方向需要左右翻转。
    const local=e.source===PLAYER || e.type==='warning'
    const side=(e.side==='left' ? -1 : e.side==='right' ? 1 : 0) * (local ? 1 : -1)
    switch(e.type) {
      case 'abandon':case 'rise':case 'run':case 'heat':case 'chase':return
      case 'finish':case 'broken':case 'arrested':case 'knockdown':
        if(e.source===PLAYER) play(e.type)
        return
      case 'boost':if(!boosted) play('boost');boosted=true;return
      case 'action':play(e.kind==='long'?'kick':e.item?`${e.item}Action`:'action',side);return
      case 'hit':play(e.item?`${e.item}Hit`:'hit',side);return
      case 'counter':play(e.success?'counter':'counterMiss',side);return
      case 'stars': {
        const next=e.value??lastStars
        // 降到零星时另有 escape 事件，热度变化本身不发声。
        if(next>0 && next!==lastStars) play(next>lastStars?'starUp':'starDown')
        return
      }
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
    sirens.update(s)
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
    const lane=road?.sample(p.s)
    const tunnel=lane?.tunnel
    const outside=tunnel ? .36 : 1
    set(wind.filter.frequency,210+speed*1080+pass*1250)
    set(wind.gain.gain,(speed*(.12+speed*.19)+(p.boosting&&active ? .1 : 0))*outside+pass*.63,.04)
    const wet=lane?.surface==='wet', ice=lane?.surface==='ice'
    const turning=Math.min(1,Math.abs(p.lean)*1.5+Math.abs(p.skid)*.12)
    const spray=wet ? .11+.045*turning : ice ? .024+.14*turning : 0
    set(tire.filter.frequency,(ice?2280:wet?1430:550)+speed*1180,.08)
    set(tire.gain.gain,p.h>.03 ? 0 : speed*(.026+spray+.38*p.brake+Math.min(.22,Math.abs(p.skid)*.08)))
    if(echo) set(echo.gain.gain,active && tunnel ? .43 : 0,.09)
    if(weather) {
      const intensity=lane?.weather??0
      const gust=.5+.30*Math.sin(.91*s.time)+.20*Math.sin(2.36*s.time)
      const rain=track==='neon', snow=track==='snow'
      // 过隧道压低雨声。桥上侧风更强，雪山风声随山口风力起伏。
      const frequency=rain ? 3650 : snow ? 520+410*gust : 310+280*gust
      const level=rain ? intensity*(tunnel ? .03 : .25)
        : snow ? (.035+.24*intensity)*(.65+.55*gust)
        : (.05+.12*gust)*(lane?.bridge ? 1.55 : 1)
      set(weather.filter.frequency,frequency,.16)
      set(weather.gain.gain,active ? level : 0,.14)
    }
    if(reset) master.gain.setTargetAtTime(.67*volume,now,.012)
    reset=false
  }
  function silence() {
    master.gain.cancelScheduledValues(ctx.currentTime)
    master.gain.value=0
    for(const source of playing.keys()) stop(source)
    sirens.silence()
    reset=true
    shiftUntil=0
  }
  function dispose() {
    silence()
    clips.clear()
    if(echo){
      echo.delay.disconnect()
      echo.filter.disconnect()
      echo.gain.disconnect()
    }
    for(const voice of [motor,wind,tire,weather]) {
      if(!voice)continue
      const {source,filter,gain}=voice
      source.stop()
      source.disconnect()
      filter.disconnect()
      gain.disconnect()
    }
    master.disconnect()
  }
  function info() {
    return {short:playing.size,peakShort,...sirens.info()}
  }
  function setVolume(level:number){
    volume=level
    if(!reset) master.gain.setTargetAtTime(.67*volume,ctx.currentTime,.012)
  }
  return {event,update,silence,dispose,info,setVolume}
}

export function createAudio(road?:Road) {
  const consume=feedbackCursor()
  let ctx:AudioContext|undefined
  let graph:ReturnType<typeof engineSound>|undefined
  let muted=false, paused=true, disposed=false
  let lastStars=0,volume=1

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
    info:()=>graph?.info()??{short:0,peakShort:0,sirens:0,peakSirens:0},
    update(state:Snapshot,events:readonly RaceEvent[]) {
      if(disposed) return
      // 首个快照确定本局车型与赛道，音频上下文仍在玩家手势内解锁。
      if(ctx && !graph && !paused && !muted){
        try { graph=engineSound(ctx,state,volume,road) }
        catch { close() }
      }
      const audible=graph && !paused && !muted && ctx?.state==='running' ? graph : undefined
      // 包括静音、暂停和解锁失败期间的事件也要消费，恢复时不能补播。
      consume(state.raceId,events,e=>{
        audible?.event(e,lastStars)
        if(e.type==='stars') lastStars=e.value??lastStars
      })
      lastStars=state.pursuit.stars
      audible?.update(state)
    },
    pause(){
      paused=true
      silence()
    },
    setVolume(percent:number){
      volume=Math.max(0,Math.min(1,percent/100))
      graph?.setVolume(volume)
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
