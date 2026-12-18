import { PLAYER, type RaceConfig, type Snapshot } from '../core/types'
import { audioUrl } from './catalog'
import { highlandFinish, menuClip, musicPlan, type MusicClip } from './music-plan'

type MusicState='off'|'locked'|'idle'|'paused'|'buffering'|'playing'|'unavailable'|'finished'
type Scene='idle'|'menu'|'race'|'outro'|'finished'
interface Request { clip:MusicClip; from:number }
interface Deck {
  el: HTMLAudioElement
  source?: MediaElementAudioSourceNode
  gain?: GainNode
  request?: Request
  version: number
  seeking: boolean
  starting: boolean
  blocked: boolean
  failed: boolean
  level: number
}

const PRELOAD_SECONDS=9
const FINISH_GUARD_SECONDS=12
const RETRY_DELAYS=[1000,3000] as const
const STALL_MS=10_000
const RECONNECT_COOLDOWN_MS=30_000
const BASE_GAIN=.28
const GARAGE_GAIN=.5
const SPRINT_GAIN=.72
// 本地 8 kHz PCM 静音帧，在同一次手势里解锁备用元素。
const SILENCE='data:audio/wav;base64,UklGRiwAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQgAAAAAAAAAAAAAAA=='

export function createMusic() {
  let context:AudioContext|undefined
  const decks:Deck[]=[]
  let active:Deck|undefined
  let prepared:Deck|undefined
  let desired:Request|undefined
  let scene:Scene='idle'
  let plan:ReturnType<typeof musicPlan>|undefined
  let index=0
  let mayRotate=false
  let sprint=false
  let garage=false
  let enabled=true
  let volume=1
  let paused=false
  let disposed=false
  let unlocked=false
  let unavailable=false
  const failures=new Map<string,number>()
  let retryDelay:number|undefined
  let retryDue=0
  let retryTimer:ReturnType<typeof setTimeout>|undefined
  let stallTimer:ReturnType<typeof setTimeout>|undefined
  let lastReconnect=-Infinity
  let outroTimer:ReturnType<typeof setTimeout>|undefined
  let outroUntil=0
  let outroLeft=0

  const allowed=()=>enabled && volume>0
  const canPlay=()=>allowed() && unlocked && !paused && !disposed
  const online=()=>globalThis.navigator?.onLine!==false
  const canRetry=()=>scene==='menu' || (scene==='race' && !sprint)
  const exhausted=(clip:MusicClip)=>(failures.get(clip.id)??0)>RETRY_DELAYS.length

  function stopStall() {
    if(stallTimer!==undefined) clearTimeout(stallTimer)
    stallTimer=undefined
  }

  function holdRetry() {
    if(retryTimer===undefined) return
    clearTimeout(retryTimer)
    retryTimer=undefined
    retryDelay=Math.max(0,retryDue-performance.now())
  }

  function clearRetry() {
    holdRetry()
    retryDelay=undefined
  }

  function scheduleRetry() {
    if(retryDelay===undefined || retryTimer!==undefined || !canPlay() || !canRetry() || !online()) return
    retryDue=performance.now()+retryDelay
    retryTimer=setTimeout(()=>{
      retryTimer=undefined
      retryDelay=undefined
      if(!desired || !canPlay() || !canRetry()) return
      if(!online()) {
        retryDelay=0
        return
      }
      if(!exhausted(desired.clip)) refresh()
      else if(scene==='race' && plan) {
        const next=nextIndex()
        if(next===undefined) return
        index=next
        choose(plan.clips[index])
      }
    },retryDelay)
  }

  function reconnected() {
    if(!desired || active || !unavailable || !canRetry()) return
    if(retryDelay===undefined && exhausted(desired.clip)) {
      // 网络状态反复变化时，单次连接恢复只开放一轮重试。
      const now=performance.now()
      if(now-lastReconnect<RECONNECT_COOLDOWN_MS) return
      lastReconnect=now
      failures.clear()
      if(scene==='race' && plan) {
        index=0
        desired={clip:plan.first,from:plan.first.from}
      }
      retryDelay=RETRY_DELAYS[0]
    }
    refresh()
  }

  function recover(request:Request,position:number) {
    stopStall()
    reset(active)
    active=undefined
    if(scene==='outro') {
      finish()
      return
    }
    unavailable=true
    if(!canRetry()) {
      desired=undefined
      return
    }
    const {clip,from}=request
    desired={clip,from:position>from && position<clip.until-.25 ? position : from}
    const count=(failures.get(clip.id)??0)+1
    failures.set(clip.id,count)
    // 每首最多两次重试；耗尽后只在有余程的比赛里尝试下一首。
    retryDelay=RETRY_DELAYS[count-1] ?? (scene==='race' ? RETRY_DELAYS[0] : undefined)
    scheduleRetry()
  }

  function failed(deck:Deck) {
    if(!deck.request || deck.failed) return
    deck.failed=true
    if(deck===active) recover(deck.request,deck.el.currentTime)
  }

  function watchStall(deck:Deck) {
    if(deck!==active || !deck.request || deck.blocked || stallTimer!==undefined ||
      !canPlay() || deck.el.readyState>=3) return
    const version=deck.version
    stallTimer=setTimeout(()=>{
      stallTimer=undefined
      if(deck===active && deck.version===version && deck.el.readyState<3) failed(deck)
    },STALL_MS)
  }

  function gain(deck:Deck,level:number) {
    if(deck.level===level) return
    deck.level=level
    if(deck.gain && context) {
      const now=context.currentTime
      deck.gain.gain.cancelScheduledValues(now)
      deck.gain.gain.setTargetAtTime(level,now,.025)
    } else {
      deck.el.volume=Math.min(1,level)
      deck.el.muted=level===0
    }
  }
  function level(deck:Deck) {
    const request=deck.request
    if(!request || deck!==active || deck.seeking || !canPlay()) return 0
    const {clip,from}=request
    const position=deck.el.currentTime
    const rampIn=clip.fadeIn ? (position-from)/clip.fadeIn : 1
    const rampOut=clip.fadeOut ? (clip.until-position)/clip.fadeOut : 1
    return Math.max(0,Math.min(1,rampIn,rampOut))*clip.gain*BASE_GAIN*volume*
      (scene==='menu' && garage ? GARAGE_GAIN : sprint ? SPRINT_GAIN : 1)
  }

  function reset(deck:Deck|undefined) {
    if(!deck) return
    deck.version++
    deck.el.pause()
    deck.el.removeAttribute('src')
    deck.el.preload='none'
    deck.el.load()
    deck.request=undefined
    deck.seeking=false
    deck.starting=false
    deck.blocked=false
    deck.failed=false
    gain(deck,0)
  }

  function cancelPrepared() {
    reset(prepared)
    prepared=undefined
  }

  function stopOutroTimer() {
    if(outroTimer!==undefined) clearTimeout(outroTimer)
    outroTimer=undefined
  }

  function finish() {
    stopOutroTimer()
    stopStall()
    clearRetry()
    scene='finished'
    desired=undefined
    reset(active)
    active=undefined
    cancelPrepared()
  }

  function armOutro() {
    if(scene!=='outro' || !canPlay()) return
    stopOutroTimer()
    outroUntil=performance.now()+outroLeft
    outroTimer=setTimeout(finish,outroLeft)
  }

  function seek(deck:Deck) {
    if(!deck.request || !deck.seeking) return
    try {
      deck.el.currentTime=deck.request.from
      // HAVE_NOTHING 时先保存目标，等浏览器确认元数据以及 seek。
      if(deck.el.readyState>0 && !deck.el.seeking) deck.seeking=false
    } catch {
      // 某些浏览器取得元数据之后才支持 seek。
    }
  }

  function install(deck:Deck,request:Request,url:string) {
    if(deck.el.getAttribute('src')!==url) {
      reset(deck)
      deck.el.preload='auto'
      deck.el.src=url
    }
    deck.request=request
    deck.seeking=request.from>0 || deck.el.currentTime>0
    seek(deck)
  }

  function play(deck:Deck) {
    if(!canPlay() || deck.starting || deck.failed || deck.blocked || !deck.el.paused) return
    const version=deck.version
    deck.starting=true
    void deck.el.play().then(()=>{
      if(version!==deck.version) return
      deck.starting=false
      if(deck===active && !canPlay()) deck.el.pause()
    },(error:DOMException)=>{
      if(version!==deck.version) return
      deck.starting=false
      // Safari 可能要求另一场有效手势。平时由下一次 unlock 重试。
      if(error.name==='NotAllowedError') {
        deck.blocked=true
        stopStall()
      } else if(error.name!=='AbortError') failed(deck)
    })
    watchStall(deck)
  }

  function refresh() {
    if(!canPlay() || !desired || !decks.length) return
    if(!active) {
      if(retryDelay!==undefined) {
        scheduleRetry()
        return
      }
      if(exhausted(desired.clip)) return
      if(!online()) {
        unavailable=true
        return
      }
      const url=audioUrl(desired.clip.id)
      if(!url) {
        failures.set(desired.clip.id,RETRY_DELAYS.length)
        recover(desired,desired.from)
        return
      }
      active=prepared?.request?.clip===desired.clip && prepared.request.from===desired.from ? prepared :
        decks.find(deck=>deck!==prepared)
      if(!active) return
      if(active===prepared) {
        prepared=undefined
        if(active.failed) {
          recover(desired,desired.from)
          return
        }
      } else {
        cancelPrepared()
        install(active,desired,url)
      }
      unavailable=false
    }
    gain(active,level(active))
    play(active)
  }

  function choose(clip:MusicClip) {
    stopStall()
    clearRetry()
    const old=active
    const request={clip,from:clip.from}
    const url=audioUrl(clip.id)
    desired=request
    if(old && url && (old.el.getAttribute('src')===url || scene==='menu')) {
      cancelPrepared()
      install(old,request,url)
    } else {
      reset(old)
      active=undefined
    }
    refresh()
  }

  function prepare(clip:MusicClip) {
    if(!active || !online() || prepared?.request?.clip===clip || active.request?.clip.id===clip.id) return
    const url=audioUrl(clip.id)
    if(!url) return
    cancelPrepared()
    prepared=decks.find(deck=>deck!==active)
    if(prepared) install(prepared,{clip,from:clip.from},url)
  }

  function nextIndex() {
    const clips=plan?.clips
    if(!clips) return
    for(let step=1;step<=clips.length;step++) {
      const candidate=(index+step)%clips.length
      if(!exhausted(clips[candidate])) return candidate
    }
  }

  function tick(deck:Deck,ended=false) {
    if(deck!==active || !deck.request || !canPlay() || deck.seeking) return
    gain(deck,level(deck))
    const remaining=deck.request.clip.until-deck.el.currentTime
    const next=mayRotate ? nextIndex() : undefined
    if(next!==undefined && plan && remaining>0 && remaining<=PRELOAD_SECONDS) prepare(plan.clips[next])
    if(!ended && remaining>0) return

    if(scene==='menu') choose(menuClip)
    else if(scene==='race' && next!==undefined && plan) {
      index=next
      choose(plan.clips[index])
    } else {
      if(scene==='outro') finish()
      else {
        desired=undefined
        stopStall()
        reset(active)
        active=undefined
      }
    }
  }

  function setup() {
    if(decks.length || typeof Audio==='undefined') return
    const AudioContextType=globalThis.AudioContext ??
      (globalThis as typeof globalThis & {webkitAudioContext?:typeof AudioContext}).webkitAudioContext
    try {
      if(AudioContextType) context=new AudioContextType()
    } catch {
      // 浏览器音频图不可用时仍可直接播放媒体。
    }
    for(let i=0;i<2;i++) {
      const el=new Audio()
      el.preload='none'
      const deck:Deck={el,version:0,seeking:false,starting:false,blocked:false,failed:false,level:-1}
      if(context) try {
        const node=context.createGain()
        const source=context.createMediaElementSource(el)
        source.connect(node).connect(context.destination)
        deck.gain=node
        deck.source=source
      } catch {
        // 某些浏览器可播放媒体，但限制把媒体元素接入 Web Audio。
      }
      gain(deck,0)
      el.addEventListener('loadedmetadata',()=>seek(deck))
      el.addEventListener('seeked',()=>{
        if(!deck.request) return
        deck.seeking=false
        tick(deck)
      })
      el.addEventListener('error',()=>{if(el.error) failed(deck)})
      el.addEventListener('waiting',()=>watchStall(deck))
      el.addEventListener('stalled',()=>watchStall(deck))
      el.addEventListener('playing',()=>{if(deck===active && el.readyState>=3) stopStall()})
      el.addEventListener('timeupdate',()=>tick(deck))
      el.addEventListener('ended',()=>{if(el.ended) tick(deck,true)})
      decks.push(deck)
    }
  }

  function unlock() {
    if(disposed || !allowed()) return
    setup()
    if(!decks.length) {
      unavailable=true
      return
    }
    const first=!unlocked
    unlocked=true
    void context?.resume().catch(()=>{})
    for(const deck of decks) deck.blocked=false
    // play 必须同步在用户手势内。已经绑定歌曲的元素直接播放。
    refresh()
    if(first) {
      globalThis.addEventListener?.('online',reconnected)
      for(const deck of decks) {
        if(deck.request) continue
        deck.el.src=SILENCE
        gain(deck,0)
        void deck.el.play().then(()=>{if(!deck.request) deck.el.pause()},()=>{})
      }
    }
  }

  function configure(value:boolean,percent:number) {
    enabled=value
    volume=Number.isFinite(percent) ? Math.max(0,Math.min(1,percent/100)) : 1
    if(!allowed()) {
      holdRetry()
      stopStall()
      if(scene==='outro') finish()
      else if(active) {
        if(desired && !active.seeking && !active.failed) {
          desired={clip:desired.clip,from:active.el.currentTime}
        }
        reset(active)
        active=undefined
      }
      cancelPrepared()
    } else refresh()
  }

  function enter(next:Scene) {
    clearRetry()
    stopStall()
    failures.clear()
    unavailable=false
    reset(active)
    active=undefined
    cancelPrepared()
    stopOutroTimer()
    scene=next
    paused=false
    sprint=false
    mayRotate=false
  }

  function menu(duck:boolean) {
    if(disposed) return
    garage=duck
    if(scene!=='menu') {
      enter('menu')
      choose(menuClip)
    } else if(active) gain(active,level(active))
  }

  function start(config:Readonly<RaceConfig>) {
    if(disposed) return
    enter('race')
    plan=musicPlan(config)
    index=0
    mayRotate=plan.canRotate
    choose(plan.first)
  }

  function wrapUp(s:Snapshot) {
    clearRetry()
    stopStall()
    if(s.result?.reason==='abandon' || !canPlay()) {
      finish()
      return
    }
    scene='outro'
    outroLeft=1600
    if(s.result?.reason==='finish' && s.config.track==='highland') {
      sprint=false
      outroLeft=4600
      choose(highlandFinish)
    } else if(active?.request && !active.el.paused && active.el.readyState>=2) {
      cancelPrepared()
      const position=active.el.currentTime
      const clip=active.request.clip
      active.request={...active.request,clip:{...clip,until:Math.min(clip.until,position+1.35),fadeOut:1.35}}
    } else {
      finish()
      return
    }
    armOutro()
  }

  function update(s:Snapshot) {
    if(scene!=='race' || disposed) return
    if(s.result) {
      wrapUp(s)
      return
    }
    const rider=s.riders[PLAYER]
    const remaining=s.config.length-rider.s
    const secondsLeft=remaining/Math.max(28,rider.speed)
    const nearFinish=s.config.mode==='race' &&
      (secondsLeft<=FINISH_GUARD_SECONDS || !!s.sprintStarted)
    sprint=nearFinish
    mayRotate=!!plan?.canRotate && !nearFinish
    if(nearFinish) {
      clearRetry()
      // 冲刺前仍未开播的请求可以取消，避免网络恢复后抢终点提示。
      const waiting=active?.request && (active.seeking || active.el.readyState<3) &&
        active.el.currentTime<=active.request.from+.025
      const pending=!active && desired && (unavailable || desired.from<=desired.clip.from+.025)
      if(waiting || pending) {
        desired=undefined
        stopStall()
        reset(active)
        active=undefined
      }
      if(prepared && prepared.request?.clip!==highlandFinish) cancelPrepared()
      if(canPlay() && s.config.track==='highland' && secondsLeft<=FINISH_GUARD_SECONDS) prepare(highlandFinish)
    }
    if(active) tick(active)
  }

  function pause() {
    if(paused) return
    paused=true
    holdRetry()
    stopStall()
    if(outroTimer!==undefined) {
      outroLeft=Math.max(0,outroUntil-performance.now())
      stopOutroTimer()
    }
    if(active) {
      active.version++
      active.starting=false
      active.el.pause()
      gain(active,0)
    }
  }

  function resume() {
    if(!paused) return
    paused=false
    refresh()
    armOutro()
  }

  function dispose() {
    if(disposed) return
    disposed=true
    if(unlocked) globalThis.removeEventListener?.('online',reconnected)
    clearRetry()
    stopStall()
    stopOutroTimer()
    for(const deck of decks) {
      reset(deck)
      deck.source?.disconnect()
      deck.gain?.disconnect()
    }
    decks.length=0
    active=undefined
    prepared=undefined
    desired=undefined
    void context?.close().catch(()=>{})
    context=undefined
  }

  function info() {
    const state:MusicState=disposed || scene==='finished' ? 'finished' : !allowed() ? 'off' :
      paused ? 'paused' : unavailable || active?.blocked || active?.failed ? 'unavailable' :
      !unlocked ? 'locked' : !active ? 'idle' :
      active.el.paused || active.el.readyState<3 || active.seeking ? 'buffering' : 'playing'
    return {
      state,current:active?.request?.clip.id??null,next:prepared?.request?.clip.id??null,
      time:active?.el.currentTime??0,garage:scene==='menu' && garage
    }
  }
  return {unlock,configure,menu,start,update,pause,resume,dispose,info}
}
