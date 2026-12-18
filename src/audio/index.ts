import { PLAYER, type BikeId, type RaceEvent, type Road, type Snapshot } from '../core/types'
import { airLoop, rainLoop, synthesize } from './synthesis'
import { createSirens } from './sirens'
import { feedbackCursor } from './feedback'
import { createEngine, filteredLoop } from './engine'
import { createNearby } from './nearby'
import { createSamples } from './samples'

const MAX_SHORT = 10
const commonClips=[
  'combat/kick-swing','combat/kick-hit','voices/grunt','voices/pain','voices/fall',
  'crashes/body-fall','crashes/collision','crashes/slide','crashes/tire-skid','crashes/metal-scrape'
]
type Cue = Parameters<typeof synthesize>[1]
type Samples = ReturnType<typeof createSamples>
type Motion = {speed:number;rpm:number}
const emptyInfo={short:0,peakShort:0,sirens:0,peakSirens:0,sampleShortPlays:0,sampleEngineLayers:0,sampleSirens:0}

function engineSound(ctx:AudioContext, initial:Snapshot, volume:number, samples:Samples, motion:Motion, road?:Road) {
  const track=initial.config.track
  const master = ctx.createGain()
  master.gain.value = 0
  master.connect(ctx.destination)

  const motor=createEngine(ctx,initial.riders[PLAYER].bike,master,samples)
  const air=airLoop(ctx)
  const wind=filteredLoop(ctx,air,master,'bandpass',.66)
  const tire=filteredLoop(ctx,air,master,'bandpass',1.5)
  tire.source.playbackRate.value=.84
  // 风雪与高原阵风共用风噪缓冲，使用与行驶风声不同的速率及频带。
  const weather=track==='sunset' ? null :
    filteredLoop(ctx,track==='neon'?rainLoop(ctx):air,master,'bandpass',track==='snow'?2.2:.8)
  if(weather) weather.source.playbackRate.value=track==='neon'?1:track==='snow' ? .67 : .53
  // 隧道只反射发动机，保留近车、警笛和动作的方向。没有反馈回路。
  function reflections() {
    const delay=ctx.createDelay(.1), filter=ctx.createBiquadFilter(), gain=ctx.createGain()
    delay.delayTime.value=.063
    filter.type='lowpass'
    filter.frequency.value=1350
    gain.gain.value=0
    motor.connectEcho(delay)
    delay.connect(filter).connect(gain).connect(master)
    return {delay,filter,gain}
  }
  const echo=track==='neon' ? reflections():null
  const sirens=createSirens(ctx,master,samples,road)
  const nearby=createNearby(ctx,master)
  const voices=new Map<number,{source:AudioBufferSourceNode;until:number;fall:boolean}>()
  let sampleShortPlays=0, warmed=false
  let warmAt=.35, warmIndex=0
  let peakShort=0
  const clips=new Map<Cue,AudioBuffer>()
  const playing=new Map<AudioBufferSourceNode,{
    pan?:StereoPannerNode; gain?:GainNode; priority:number
  }>()
  let lastGear=0
  let boosted=false
  let shiftUntil=0
  let reset=true

  function release(source:AudioBufferSourceNode) {
    source.onended=null
    source.disconnect()
    const nodes=playing.get(source)
    nodes?.pan?.disconnect()
    nodes?.gain?.disconnect()
    playing.delete(source)
  }
  function stop(source:AudioBufferSourceNode) {
    source.stop()
    release(source)
  }
  function play(cue:Cue|undefined,side=0,id?:string,level=1,priority=1){
    const sample=id && samples.get(id)
    if(!sample&&!cue) return
    if(playing.size>=MAX_SHORT) {
      let oldest:AudioBufferSourceNode|undefined, weakest=priority
      for(const [source,nodes] of playing) {
        if(nodes.priority>weakest || (oldest && nodes.priority===weakest)) continue
        oldest=source
        weakest=nodes.priority
      }
      if(!oldest)return
      stop(oldest)
    }
    const source=ctx.createBufferSource()
    if(sample){
      source.buffer=sample
      sampleShortPlays++
    } else if(cue) {
      if(!clips.has(cue)) clips.set(cue,synthesize(ctx,cue))
      source.buffer=clips.get(cue)!
    }
    const gain=level===1 ? undefined : ctx.createGain()
    const pan=side && ctx.createStereoPanner ? ctx.createStereoPanner() : undefined
    const output=gain??source
    if(gain){
      gain.gain.value=level
      source.connect(gain)
    }
    if(pan) {
      pan.pan.value=side*.56
      output.connect(pan).connect(master)
    } else output.connect(master)
    playing.set(source,{pan,gain,priority})
    peakShort=Math.max(peakShort,playing.size)
    source.onended=()=>release(source)
    source.start()
    return source
  }

  function voice(s:Snapshot,id:number|undefined,side:number,kind:'grunt'|'pain'|'fall') {
    if(id===undefined)return
    const previous=voices.get(id), fall=kind==='fall'
    if(previous && s.time<previous.until) {
      if(!fall || previous.fall) return
      if(playing.has(previous.source)) stop(previous.source)
    }
    // 淘汰离场骑手的冷却条目；击落声可中断其当下的普通受击声。
    for(const [r,entry] of voices) if(entry.until<=s.time) voices.delete(r)
    const level=id===PLAYER?.33:.42
    const source=play(undefined,side,'sfx/voices/'+kind,level,0)
    if(!source)return
    if(fall) {
      const recede=ctx.currentTime+.13
      const nodes=playing.get(source)
      nodes?.gain?.gain.setTargetAtTime(level*.17,recede,.23)
      nodes?.pan?.pan.setTargetAtTime(side*.22,recede,.23)
      source.playbackRate.setTargetAtTime(.87,recede,.24)
    }
    voices.set(id,{source,until:s.time+(fall?1.15:.78),fall})
  }

  function warmWeapon(item:RaceEvent['item']){
    if(!item)return
    samples.get('sfx/combat/'+item+'-swing',0)
    samples.get('sfx/combat/'+item+'-hit',0)
  }

  function event(e:RaceEvent,lastStars:number,s:Snapshot) {
    // 预警已采用玩家视角，其他车手的命中方向需要左右翻转。
    const local=e.source===PLAYER || e.type==='warning'
    const side=(e.side==='left' ? -1 : e.side==='right' ? 1 : 0) * (local ? 1 : -1)
    const weapon=e.kind==='long'?'kick':e.item??'punch'
    switch(e.type) {
      case 'abandon':case 'rise':case 'run':case 'heat':case 'chase':return
      case 'finish':case 'broken':case 'arrested':
        if(e.source===PLAYER) {
          play(e.type,0,undefined,1,3)
          if(e.type==='broken'&&s.result?.reason==='broken') play('skid',0,'sfx/crashes/slide',.65,2)
        }
        return
      case 'knockdown':
        if(e.source===PLAYER) {
          play('knockdown',0,undefined,1,2)
          const target=s.riders[e.target??-1]??s.police.find(p=>p.id===e.target)
          const offset=target ? Math.max(-1,Math.min(1,(target.d-s.riders[PLAYER].d)/3)) : side
          play(undefined,offset,'sfx/crashes/body-fall',.48,0)
          play(undefined,offset,'sfx/crashes/slide',.32,0)
          voice(s,e.target,offset,'fall')
        }
        return
      case 'boost':if(!boosted) play('boost');boosted=true;return
      case 'action':
        play(weapon==='kick'?'kick':e.item?`${e.item}Action`:'action',side,
          'sfx/combat/'+weapon+'-swing',.85)
        return
      case 'miss':
        // 出招时已发出挥动声，有完整动作编号时落空只由游戏判定。
        if(e.actionId===undefined) play('miss',side)
        return
      case 'hit': {
        play(weapon!=='kick'&&e.item?`${e.item}Hit`:'hit',side,'sfx/combat/'+weapon+'-hit',.92,2)
        const target=s.riders[e.target??-1]??s.police.find(p=>p.id===e.target)
        if(!target?.recovery) voice(s,e.target,side,e.kind==='long'||e.item==='bat'||(e.combo??1)>1?'pain':'grunt')
        return
      }
      case 'contact': {
        const clip=e.object==='rail'?'metal-scrape':'collision'
        const level=e.severity==='severe'?.98:e.severity==='medium'?.74:.50
        play('contact',side,'sfx/crashes/'+clip,level,2)
        return
      }
      case 'crash':
        play('crash',side,'sfx/crashes/body-fall',.90,2)
        play(undefined,side,'sfx/crashes/slide',.53,1)
        voice(s,e.source,side,'fall')
        return
      case 'skid':play('skid',side,'sfx/crashes/tire-skid',.68);return
      case 'warning':play('warning',side,undefined,1,3);return
      case 'counter':
        if(e.success) warmWeapon(e.item)
        play(e.success?'counter':'counterMiss',side,undefined,1,2)
        return
      case 'pickup':
        warmWeapon(e.item)
        play('pickup',side)
        return
      case 'stars': {
        const next=e.value??lastStars
        if(next>0) samples.get('sfx/police/siren',2)
        // 降到零星时另有 escape 事件，热度变化本身不发声。
        if(next>0 && next!==lastStars) play(next>lastStars?'starUp':'starDown')
        return
      }
      default:play(e.type,side)
    }
  }

  function update(s:Snapshot,elapsed?:number) {
    const p=s.riders[PLAYER], now=ctx.currentTime
    const active=s.phase==='countdown'||s.phase==='racing'
    const finish=s.result?.reason
    // 与结算镜头使用相同的滑停时长和损坏慢放时钟。
    const coast=finish==='finish'?11:finish==='broken'?2.55:finish==='arrested'?.85:0
    const t=elapsed??0
    const time=finish==='broken' ? t-.42*(1-Math.exp(-t/.7)) : t
    const travelTime=Math.min(time,coast)
    const rolling=elapsed!==undefined&&coast ? 1-travelTime/coast : 0
    const startSpeed=Math.abs(p.speed)||motion.speed
    const coastSpeed=finish==='broken' ? Math.min(39,Math.max(2,startSpeed||5)) : startSpeed
    const travel=coast ? coastSpeed*travelTime*(1-travelTime/(2*coast)) : 0
    const passing=elapsed!==undefined&&coast>0&&time<Math.max(6,coast)
    const metersPerSecond=active&&!p.recovery ? Math.abs(p.speed) : coastSpeed*rolling
    const speed=Math.min(1,metersPerSecond/72)
    const load=!active || p.brake || p.recovery ? 0 : Math.max(p.throttle,p.boosting?.95:0)
    if (!reset && active && !p.recovery && lastGear && lastGear!==p.gear) {
      shiftUntil=now+.085
      play('shift')
    }
    if (!reset && p.boosting && !boosted && active) play('boost')
    const lane=road?.sample(p.s+travel)
    const tunnel=!!lane?.tunnel
    if(!warmed && active) {
      warmed=true
      if(s.phase==='countdown') {
        motor.prepare('idle')
        motor.prepare('low-on')
        motor.prepare('mid-on')
        samples.get('sfx/combat/punch-swing')
        samples.get('sfx/combat/punch-hit')
      }
    }
    if(s.phase==='racing' && s.time>=warmAt && warmIndex<commonClips.length) {
      samples.get('sfx/'+commonClips[warmIndex++],0)
      warmAt=s.time+.27
    }
    sirens.update(s,tunnel,elapsed)
    nearby.update(s,metersPerSecond,(active&&!p.recovery)||passing,time,travel)
    lastGear=p.gear
    boosted=p.boosting
    const shifting=active&&now<shiftUntil
    const rpm=p.recovery ? 1100 : Math.max(1000,Math.min(12800,active?p.rpm+(p.boosting?340:0):1200+rolling*Math.max(0,motion.rpm-1200)))
    const set=(param:AudioParam,value:number,tc=.042)=>{
      if(reset) {
        param.cancelScheduledValues(now)
        param.setValueAtTime(value,now)
      } else param.setTargetAtTime(value,now,tc)
    }
    const amount=active ? p.recovery ? .036 : (.19+.11*load+.085*speed)*(shifting ? .6 : 1)
      : ((finish==='broken'?.048:.075)+.18*speed)*rolling
    motor.update(rpm,shifting?load*.18:load,shifting,amount,reset)
    // 近车的风切由两车实际间距和相对速度控制，同速并行不重复触发。
    let pass=0
    if((active&&!p.recovery)||passing) for(const car of s.traffic) {
      const along=(car.s+car.speed*time-p.s-travel)/4, across=(car.d-p.d)/3
      if(Math.abs(along)>4 || Math.abs(across)>2) continue
      const relative=Math.min(1,Math.abs(metersPerSecond-car.speed)/65)
      pass=Math.max(pass,relative/(1+along*along+across*across))
    }
    const outside=tunnel ? .36 : 1
    set(wind.filter.frequency,210+speed*1080+pass*1250)
    set(wind.gain.gain,(speed*(.12+speed*.19)+(p.boosting&&active ? .1 : 0))*outside+pass*.63,.04)
    const wet=lane?.surface==='wet', ice=lane?.surface==='ice'
    const turning=Math.min(1,Math.abs(p.lean)*1.5+Math.abs(p.skid)*.12)
    const spray=wet ? .11+.045*turning : ice ? .024+.14*turning : 0
    set(tire.filter.frequency,(ice?2280:wet?1430:550)+speed*1180,.08)
    const brake=finish==='broken'?.65:finish==='arrested'?.28:p.brake
    set(tire.gain.gain,p.h>.03&&active ? 0 : speed*(.026+spray+.38*brake+Math.min(.22,Math.abs(p.skid)*.08)))
    if(echo) set(echo.gain.gain,(active||rolling>0)&&tunnel ? .43 : 0,.09)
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
      set(weather.gain.gain,level*(active?1:rolling),.14)
    }
    if(reset) master.gain.setTargetAtTime(.67*volume,now,.012)
    reset=false
  }
  function silence() {
    master.gain.cancelScheduledValues(ctx.currentTime)
    master.gain.value=0
    for(const source of playing.keys()) stop(source)
    voices.clear()
    // 停止请求后，下次比赛帧重新考虑当前需要预热的短音。
    warmed=false
    warmIndex=0
    warmAt=.35
    sirens.silence()
    nearby.silence()
    motor.silence()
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
    motor.dispose()
    wind.dispose()
    tire.dispose()
    weather?.dispose()
    master.disconnect()
  }
  function info() {
    return {short:playing.size,peakShort,...sirens.info(),sampleShortPlays,sampleEngineLayers:motor.count()}
  }
  function setVolume(level:number){
    volume=level
    if(!reset) master.gain.setTargetAtTime(.67*volume,ctx.currentTime,.012)
  }
  return {event,update,silence,dispose,info,setVolume}
}

function garageSound(ctx:AudioContext,bike:BikeId,samples:Samples,volume:number,onPlaying?:(active:boolean)=>void) {
  const master=ctx.createGain()
  master.gain.value=.67*volume
  master.connect(ctx.destination)
  const motor=createEngine(ctx,bike,master,samples)
  const start=performance.now()
  let timer:ReturnType<typeof setInterval>|undefined
  let playing=false

  function stop(){
    if(timer===undefined)return
    clearInterval(timer)
    timer=undefined
    motor.dispose()
    master.disconnect()
    samples.pause()
    if(playing) onPlaying?.(false)
  }
  function tick(){
    const t=(performance.now()-start)/1000
    if(t>=2.9) return stop()
    if(ctx.state!=='running')return
    const rise=Math.max(0,Math.min(1,(t-.34)/1.03))
    const release=Math.max(0,Math.min(1,(2.52-t)/1.15))
    const rev=Math.min(rise,release)
    const load=t<1.37 ? .12+.79*rise : .046
    motor.update(1200+7200*rev,load,false,(.25+.16*rev)*Math.min(1,(2.9-t)*3.2))
    if(!playing) {
      playing=true
      onPlaying?.(true)
    }
  }
  for(const band of ['idle','low-on','mid-on','high-on','mid-off','low-off']) motor.prepare(band)
  timer=setInterval(tick,32)
  try { tick() }
  catch (error) { stop(); throw error }
  return {
    stop,count:()=>timer===undefined?0:motor.count(),
    setVolume(level:number) { master.gain.setTargetAtTime(.67*level,ctx.currentTime,.012) }
  }
}

export function createAudio(road?:Road) {
  const consume=feedbackCursor()
  let ctx:AudioContext|undefined
  let samples:Samples|undefined
  let graph:ReturnType<typeof engineSound>|undefined
  let trial:ReturnType<typeof garageSound>|undefined
  let muted=false, paused=true, disposed=false
  let lastStars=0,volume=1,terminalRace:number|undefined
  const motion:Motion={speed:0,rpm:1200}

  function stopTrial() {
    trial?.stop()
    trial=undefined
  }
  function close() {
    stopTrial()
    graph?.dispose()
    graph=undefined
    samples?.pause()
    samples=undefined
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
        samples=createSamples(ctx)
      }
      void ctx.resume().catch(()=>{})
    } catch {
      // 部分浏览器或系统会拒绝构造音频图，允许继续无声比赛。
      close()
    }
  }
  function silence() {
    stopTrial()
    graph?.silence()
    samples?.pause()
    void ctx?.suspend().catch(()=>{})
  }
  const audible=()=>!paused && !muted && ctx?.state==='running' ? graph : undefined
  return {
    unlock,
    info:()=>({
      ...(graph?.info()??emptyInfo),
      ...(trial?{sampleEngineLayers:trial.count()}:{}),
      ...(samples?.info()??{sampleLoads:0,sampleFailures:0})
    }),
    update(state:Snapshot,events:readonly RaceEvent[]) {
      if(disposed) return
      const p=state.riders[PLAYER]
      if(state.phase==='racing'&&!p.recovery) {
        motion.speed=Math.abs(p.speed)
        motion.rpm=p.rpm
      }
      // 首个快照确定本局车型与赛道，音频上下文仍在玩家手势内解锁。
      if(ctx && samples && !graph && !paused && !muted){
        stopTrial()
        try { graph=engineSound(ctx,state,volume,samples,motion,road) }
        catch { close() }
      }
      const sound=audible()
      // 包括静音、暂停和解锁失败期间的事件也要消费，恢复时不能补播。
      consume(state.raceId,events,e=>{
        sound?.event(e,lastStars,state)
        if(e.type==='stars') lastStars=e.value??lastStars
      })
      lastStars=state.pursuit.stars
      if(!state.result) sound?.update(state)
      else if(terminalRace!==state.raceId) {
        terminalRace=state.raceId
        sound?.update(state,0)
      }
    },
    finish(state:Snapshot,elapsed:number){
      audible()?.update(state,elapsed)
    },
    garage(bike:BikeId,onPlaying?:(active:boolean)=>void){
      if(disposed||muted)return
      stopTrial()
      unlock()
      if(ctx && samples && !graph) {
        try { trial=garageSound(ctx,bike,samples,volume,onPlaying) }
        catch { close() }
      }
    },
    pause(){
      paused=true
      silence()
    },
    setVolume(percent:number){
      volume=Math.max(0,Math.min(1,percent/100))
      graph?.setVolume(volume)
      trial?.setVolume(volume)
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
