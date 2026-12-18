import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createMusic } from '../src/audio/music'
import { musicPlan } from '../src/audio/music-plan'
import type { CircuitConfig, RaceConfig, RaceState, Result, TrackId } from '../src/core/types'
import { poseSample } from './fixtures/race'

class FakeMedia extends EventTarget {
  static all:FakeMedia[]=[]
  src=''
  currentTime=0
  readyState=4
  paused=true
  ended=false
  seeking=false
  error:MediaError|null=null
  rejectPlay=false
  playCount=0
  preload=''
  volume=1
  muted=false
  constructor(){super();FakeMedia.all.push(this)}
  getAttribute(){return this.src || null}
  removeAttribute(){this.src=''}
  load(){this.currentTime=0}
  async play(){
    this.playCount++
    if(this.rejectPlay) throw new DOMException('手势限制','NotAllowedError')
    this.paused=false
  }
  pause(){this.paused=true}
}

class FakeContext {
  static instance:FakeContext
  currentTime=1
  destination={}
  levels:number[]=[]
  closed=false
  constructor(){FakeContext.instance=this}
  createMediaElementSource(){return {connect:(node:unknown)=>node,disconnect(){}}}
  createGain(){
    const index=this.levels.push(0)-1
    return {gain:{
      setTargetAtTime:(value:number)=>{this.levels[index]=value},cancelScheduledValues(){}
    },connect(){},disconnect(){}}
  }
  async resume(){}
  async close(){this.closed=true}
}

function race(track:TrackId,course:CircuitConfig['course']='long') {
  const s=poseSample()
  s.config={...(s.config as CircuitConfig),track,course,length:20_000}
  return s
}
function end(s:RaceState,reason:Result['reason']) {
  s.phase=reason==='abandon'?'abandoned':'finished'
  s.result={raceId:s.raceId,reason,rank:1,time:s.time,distance:s.config.length,hits:0,crashes:0,maxSpeed:40,
    knockdowns:0,nearMisses:0,maxStars:0,bestCombo:0,policeKnockdowns:0,retirements:[]}
}
function media(track:string) {
  const el=FakeMedia.all.find(el=>el.src.includes(track))
  if(!el) throw new Error(track+' 未加载')
  return el
}

beforeEach(()=>{
  FakeMedia.all=[]
  vi.stubGlobal('Audio',FakeMedia)
  vi.stubGlobal('AudioContext',FakeContext)
})
afterEach(()=>{
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('先等待用户手势，关闭音乐不加载，车库试车压低主题曲而且保持进度',async()=>{
  const m=createMusic()
  m.menu(false)
  expect(FakeMedia.all).toHaveLength(0)
  m.configure(false,55)
  m.unlock()
  expect(FakeMedia.all).toHaveLength(0)
  m.configure(true,55)
  m.unlock()
  await Promise.resolve()
  const gearhead=media('gearhead.mp3')
  gearhead.currentTime=30
  gearhead.dispatchEvent(new Event('timeupdate'))
  const before=FakeContext.instance.levels[0]
  expect(before).toBeGreaterThan(0)
  m.menu(true)
  expect(FakeContext.instance.levels[0]).toBeCloseTo(.5*before)
  expect(gearhead.volume).toBe(1) // iOS 由 GainNode 调节音量。
  expect(m.info()).toMatchObject({state:'playing',time:30,garage:true})
  m.configure(false,55)
  expect(gearhead.src).toBe('')
  expect(m.info().state).toBe('off')
  m.configure(true,55)
  expect(m.info()).toMatchObject({current:'music/menu/gearhead',time:30})
  m.dispose()
})

it('四图按赛程选择倒计时前的起播位置',()=>{
  expect(musicPlan(race('sunset').config).first.from).toBe(0)
  expect(musicPlan(race('neon').config).first.from).toBeCloseTo(3.41)
  expect(musicPlan(race('snow').config).first.from).toBeCloseTo(9.76)
  expect(musicPlan(race('highland','quick').config)).toMatchObject({canRotate:true})
  expect(musicPlan(race('highland','quick').config).first.from).toBeCloseTo(11.28)
  expect(musicPlan(race('highland').config).first.from).toBe(0)
  const {course:_,...long}=race('highland').config as CircuitConfig
  const endless:RaceConfig={...long,mode:'endless',length:0}
  expect(musicPlan(endless)).toMatchObject({canRotate:true,first:{from:0}})
})

it('只在曲尾缓冲下一段，轮换雪山开场、循环、Apex 并回到主曲',()=>{
  const m=createMusic(),s=race('snow','quick')
  m.start(s.config)
  m.unlock()
  const snow=media('/snow.mp3')
  snow.currentTime=90
  m.update(s)
  expect(m.info().next).toBeNull()
  snow.currentTime=103
  m.update(s)
  const opening=media('boss-battle-9-opening')
  expect(opening.paused).toBe(true)
  expect(m.info().next).toBe('music/snow/boss-battle-9-opening')
  snow.currentTime=109
  m.update(s)
  expect(snow.src).toBe('')
  expect(opening.paused).toBe(false)
  for(const [file,time,next] of [
    ['boss-battle-9-opening',17,'music/snow/boss-battle-9-loop'],
    ['boss-battle-9-loop',43,'music/snow/apex'],
    ['/apex.mp3',316,'music/snow/snow'],
  ] as const) {
    media(file).currentTime=time
    m.update(s)
    expect(m.info().current).toBe(next)
  }
  expect(m.info().time).toBe(0)
  expect(FakeMedia.all.filter(el=>!el.paused)).toHaveLength(1)
  m.dispose()
})

it('短赛不轮换，长赛冲刺时取消已准备的下一曲',()=>{
  const m=createMusic(),s=race('sunset','express')
  m.start(s.config)
  m.unlock()
  const sunset=media('/sunset.mp3')
  sunset.currentTime=175
  m.update(s)
  expect(m.info().next).toBeNull()
  const long=race('sunset')
  m.start(long.config)
  media('/sunset.mp3').currentTime=175
  m.update(long)
  expect(m.info().next).toBe('music/sunset/super-wreck-roadway')
  long.riders[0].s=long.config.length-300
  long.sprintStarted=true
  m.update(long)
  expect(m.info().next).toBeNull()
  long.riders[0].s=200
  long.sprintStarted=false
  media('/sunset.mp3').currentTime=179.8
  m.update(long)
  const late=media('super-wreck-roadway')
  late.readyState=1
  long.riders[0].s=long.config.length-300
  m.update(long)
  expect(late.src).toBe('')
  expect(m.info().current).toBeNull()
  m.dispose()
})

it('高原正常换曲提前收尾，仅完赛播放欢呼且只播放一次',()=>{
  vi.useFakeTimers()
  const m=createMusic(),s=race('highland')
  m.start(s.config)
  m.unlock()
  media('/highland.mp3').currentTime=168.9
  m.update(s)
  expect(m.info().current).toBe('music/highland/construction')
  end(s,'finish')
  m.update(s)
  const cheer=media('/highland.mp3')
  expect(cheer.currentTime).toBeCloseTo(169.63)
  cheer.currentTime=170
  m.update(s)
  expect(cheer.currentTime).toBe(170)
  cheer.currentTime=172.95
  cheer.dispatchEvent(new Event('timeupdate'))
  expect(m.info()).toMatchObject({state:'finished',current:null})
  m.start(s.config)
  end(s,'arrested')
  m.update(s)
  expect(media('/highland.mp3').currentTime).toBe(0)
  vi.runAllTimers()
  expect(m.info().state).toBe('finished')
  m.dispose()
})

it('在暂停和连续开局时释放旧源，继续时保留曲目位置',async()=>{
  const m=createMusic(),s=race('highland')
  m.start(s.config)
  m.unlock()
  const media1=media('/highland.mp3')
  media1.currentTime=92
  m.pause()
  await Promise.resolve()
  expect(m.info()).toMatchObject({state:'paused',time:92})
  expect(media1.paused).toBe(true)
  m.resume()
  expect(media1.currentTime).toBe(92)
  expect(media1.paused).toBe(false)
  for(let i=0;i<10;i++) {
    const config=race(i%2===0?'neon':'sunset').config
    m.start(config)
    expect(m.info().current).toBe('music/'+config.track+'/'+config.track)
    expect(FakeMedia.all.filter(el=>!el.paused)).toHaveLength(1)
  }
  m.dispose()
  expect(FakeMedia.all).toHaveLength(2)
  expect(FakeMedia.all.every(el=>el.paused && !el.src)).toBe(true)
  expect(FakeContext.instance.closed).toBe(true)
})

it('媒体解码失败静音，手势拒绝只由下一次手势重试',async()=>{
  const m=createMusic(),s=race('neon')
  m.start(s.config)
  m.unlock()
  await Promise.resolve()
  const neon=media('/neon.mp3')
  m.pause()
  neon.rejectPlay=true
  m.resume()
  await Promise.resolve()
  expect(m.info().state).toBe('unavailable')
  const calls=neon.playCount
  m.update(s)
  expect(neon.playCount).toBe(calls)
  neon.rejectPlay=false
  m.unlock()
  await Promise.resolve()
  expect(m.info().state).toBe('playing')
  neon.error={code:3,message:'decode'} as MediaError
  neon.dispatchEvent(new Event('error'))
  expect(m.info().state).toBe('unavailable')
  end(s,'abandon')
  m.update(s)
  expect(m.info()).toMatchObject({state:'finished',current:null})
  m.dispose()
})
