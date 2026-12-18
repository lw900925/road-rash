import { afterEach, expect, it, vi } from 'vitest'
import { type InstancedMesh, Scene } from 'three'
import { createAudio } from '../src/audio'
import { createEffects } from '../src/render/effects'
import type { RaceEvent, EventKind, RoadSample, TrackId } from '../src/core/types'
import { poseSample, straight } from './fixtures/race'

function event(type:EventKind,step:number,seq=0):RaceEvent {
  return {type,raceId:1,step,seq,at:0,source:0,side:'left'}
}

class Param {
  value=0
  setTargetAtTime(n:number){this.value=n}
  setValueAtTime(n:number){this.value=n}
  cancelScheduledValues(){}
}
class AudioUnit {
  buffer?:AudioBuffer
  gain=new Param()
  delayTime=new Param()
  Q=new Param()
  pan=new Param()
  playbackRate=new Param()
  frequency=new Param()
  disconnected=false
  running=false
  onended:(()=>void)|null=null
  connect(node:AudioUnit) {return node}
  disconnect(){this.disconnected=true}
  start(){this.running=true}
  stop(){this.running=false}
}
class FakeAudio {
  static instance:FakeAudio
  sampleRate=44100
  currentTime=0
  state='suspended'
  destination=new AudioUnit()
  sources:AudioUnit[]=[]
  gains:AudioUnit[]=[]
  pans:AudioUnit[]=[]
  filters:AudioUnit[]=[]
  delays:AudioUnit[]=[]
  constructor(){FakeAudio.instance=this}
  createBuffer(channels:number,n:number){
    const data=new Float32Array(channels*n)
    return {getChannelData:()=>data}
  }
  createBiquadFilter(){const filter=new AudioUnit();this.filters.push(filter);return filter}
  createDelay(){const delay=new AudioUnit();this.delays.push(delay);return delay}
  createGain(){const gain=new AudioUnit();this.gains.push(gain);return gain}
  createBufferSource(){const src=new AudioUnit();this.sources.push(src);return src}
  createStereoPanner(){const pan=new AudioUnit();this.pans.push(pan);return pan}
  async decodeAudioData(data:ArrayBuffer){
    const marker=new Uint8Array(data)[0]
    return {duration:1,marker}
  }
  async resume(){this.state='running'}
  async suspend(){this.state='suspended'}
  async close(){this.state='closed'}
}
const audioUrl=vi.hoisted(()=>vi.fn<(id:string)=>string|undefined>())
vi.mock('../src/audio/catalog',()=>({audioUrl}))

afterEach(()=>{
  vi.unstubAllGlobals()
  vi.useRealTimers()
  audioUrl.mockReset()
})

it('系统音频缺失或被拒绝时允许无声运行',()=>{
  for(const backend of [undefined,class {constructor(){throw new Error('disabled')}}]) {
    vi.stubGlobal('AudioContext',backend)
    const sound=createAudio()
    sound.unlock()
    sound.update(poseSample(),[event('start',1)])
    const playing=vi.fn()
    sound.garage('eagle',playing)
    expect(playing).not.toHaveBeenCalled()
    sound.pause()
    sound.dispose()
  }
})

it('一次动作只发一次音，补算多步保持时序，他人冲线不播报，声源有上限且能释放',()=>{
  vi.stubGlobal('AudioContext',FakeAudio)
  const sound=createAudio()
  const s=poseSample()
  sound.unlock()
  const ctx=FakeAudio.instance
  const batch=[event('action',1),event('miss',2),{...event('finish',2,1),source:1},event('warning',2,2)]
  sound.update(s,batch)
  sound.update(s,batch)
  expect(ctx.sources).toHaveLength(6) // 3 个循环，3 个短音
  expect(ctx.pans[0].pan.value).toBeLessThan(0)
  expect(ctx.sources[3].buffer).not.toBe(ctx.sources[4].buffer)
  sound.update(s,[{...event('hit',3),source:1,target:0}])
  expect(ctx.pans.at(-1)!.pan.value).toBeGreaterThan(0)
  sound.update(s,Array.from({length:30},(_,i)=>event('hit',i+4)))
  expect(ctx.sources.filter(x=>x.running)).toHaveLength(13)
  expect(sound.info()).toMatchObject({short:10,peakShort:10,sirens:0,peakSirens:0})
  const last=ctx.sources.at(-1)!
  last.running=false
  last.onended!()
  expect(last.disconnected).toBe(true)
  expect(sound.info()).toMatchObject({short:9,peakShort:10})
  const motor=ctx.sources[0]
  expect(motor.playbackRate.value).toBeCloseTo(.4)
  s.riders[0].rpm=6000
  sound.update(s,[])
  expect(motor.playbackRate.value).toBeCloseTo(2)
  const cruising=ctx.gains[2].gain.value
  s.traffic.push({id:17,kind:'sedan',s:50,d:2,yaw:0,h:0,speed:-20,width:1.8,length:4.2,height:1.5,color:0})
  sound.update(s,[])
  expect(ctx.gains[2].gain.value).toBeGreaterThan(cruising)
  s.traffic[0].speed=s.riders[0].speed
  sound.update(s,[])
  expect(ctx.gains[2].gain.value).toBeCloseTo(cruising)
  sound.dispose()
  sound.dispose()
  expect(ctx.state).toBe('closed')
  expect(ctx.sources.every(source=>!source.running&&source.disconnected)).toBe(true)
  expect(ctx.pans.every(pan=>pan.disconnected)).toBe(true)
  sound.unlock()
  expect(FakeAudio.instance).toBe(ctx)
})

it('暂停立即切断短音，恢复后还原当前发动机且不补播，不自动关闭静音',()=>{
  vi.stubGlobal('AudioContext',FakeAudio)
  const sound=createAudio()
  const s=poseSample()
  sound.unlock()
  const ctx=FakeAudio.instance
  sound.update(s,[event('countdown',1)])
  sound.pause()
  expect(ctx.state).toBe('suspended')
  expect(ctx.gains[0].gain.value).toBe(0)
  expect(ctx.sources[3].running).toBe(false)
  sound.setMuted(true)
  sound.unlock()
  sound.update(s,[event('start',2)])
  expect(ctx.state).toBe('suspended')
  sound.setMuted(false)
  s.riders[0].rpm=3600
  sound.update(s,[event('start',2)])
  expect(ctx.state).toBe('running')
  expect(ctx.sources).toHaveLength(4)
  expect(ctx.sources[0].playbackRate.value).toBeCloseTo(1.2)
  sound.dispose()
})

it('音量按百分比控制总增益，暂停静音和恢复都沿用新值',()=>{
  vi.stubGlobal('AudioContext',FakeAudio)
  const audio=createAudio(), s=poseSample()
  audio.setVolume(60)
  audio.unlock()
  audio.update(s,[])
  const master=FakeAudio.instance.gains[0].gain
  expect(master.value).toBeCloseTo(.67*.6)
  audio.setVolume(0)
  expect(master.value).toBe(0)
  audio.pause()
  audio.setVolume(35)
  expect(master.value).toBe(0)
  audio.unlock()
  audio.update(s,[])
  expect(master.value).toBeCloseTo(.67*.35)
  audio.dispose()
})

it('落空不产生火花，碰撞重复事件去重，冻结期间不推进，重开不积累资源',()=>{
  const scene=new Scene()
  for(let i=0;i<5;i++) {
    const effects=createEffects(scene,straight)
    const s=poseSample()
    const mesh=scene.getObjectByName('比赛轨迹') as InstancedMesh
    const disposed=vi.fn()
    mesh.geometry.addEventListener('dispose',disposed)
    effects.update(s,[event('miss',1),{...event('hit',2),raceId:2}])
    expect(mesh.count).toBe(0)
    effects.update(s,[event('hit',3)])
    const matrix=Array.from(mesh.instanceMatrix.array)
    expect(mesh.count).toBe(13)
    effects.update(s,[event('hit',3)])
    expect(Array.from(mesh.instanceMatrix.array)).toEqual(matrix)
    expect(mesh.count).toBe(13)
    effects.update(s,Array.from({length:10},(_,i)=>event('crash',4+i)))
    expect(mesh.count).toBe(64)
    s.time+=1
    effects.update(s,[])
    expect(mesh.count).toBe(0)
    s.riders[0].boosting=true
    effects.update(s,[])
    expect(mesh.count).toBeGreaterThan(2)
    Object.assign(s.riders[0],{boosting:false,brake:1,h:0})
    effects.update(s,[])
    expect(scene.getObjectByName('刹车反光')!.visible).toBe(true)
    effects.dispose()
    effects.dispose()
    expect(disposed).toHaveBeenCalledTimes(1)
    expect(scene.children).toHaveLength(0)
  }
})

it('按锁定的道具区分挥动和命中，持有道具长按仍为同一侧踢，来袭预警按玩家侧别播放',()=>{
  vi.stubGlobal('AudioContext',FakeAudio)
  const sound=createAudio(), s=poseSample()
  sound.unlock()
  const ctx=FakeAudio.instance
  s.riders[0].item=null // 最后一次动作启动时已扣完次数
  const batch:RaceEvent[]=[]
  for(const item of ['bat','baton','chain'] as const) {
    batch.push({...event('action',1,batch.length),kind:'short',item})
    batch.push({...event('hit',1,batch.length),kind:'short',item,target:1})
    batch.push({...event('action',1,batch.length),kind:'long',item})
  }
  batch.push({...event('warning',2),source:1,target:0})
  sound.update(s,batch)
  sound.update(s,batch)
  const clips=ctx.sources.slice(3).map(source=>source.buffer!.getChannelData(0))
  expect(clips).toHaveLength(10)
  expect(new Set(clips.slice(0,9)).size).toBe(7)
  expect(clips[2]).toBe(clips[5])
  expect(clips[2]).toBe(clips[8])
  expect(ctx.pans.at(-1)!.pan.value).toBeLessThan(0)
  for(const data of clips) {
    expect(data.every(Number.isFinite)).toBe(true)
    expect(data.some(value=>Math.abs(value)>.08)).toBe(true)
  }
  sound.dispose()
})

it('补给、反击成功与失败、惊险通过、击倒和三种终局各有单独反馈，其他选手退赛不播报',()=>{
  vi.stubGlobal('AudioContext',FakeAudio)
  const sound=createAudio(), s=poseSample()
  sound.unlock()
  const ctx=FakeAudio.instance
  const batch=[
    event('pickup',1), {...event('counter',2),success:true}, {...event('counter',3),success:false},
    event('nearMiss',4), {...event('knockdown',5),target:1},
    {...event('broken',6),source:1}, {...event('knockdown',7),source:1,target:0},
    event('broken',8),event('arrested',9),event('finish',10)
  ]
  sound.update(s,batch)
  sound.update(s,batch)
  expect(sound.info().short).toBe(8)
  expect(new Set(ctx.sources.slice(3).map(n=>n.buffer)).size).toBe(8)
  sound.dispose()
})

it('连续热度变化与增派警摩不叠加短音，升降星不同，降至零星只播脱离音',()=>{
  vi.stubGlobal('AudioContext',FakeAudio)
  const sound=createAudio(), s=poseSample()
  sound.unlock()
  const ctx=FakeAudio.instance
  s.pursuit.stars=2
  sound.update(s,[event('heat',1),{...event('stars',1,1),value:2},
    {...event('chase',2),source:100,target:0},event('heat',3)])
  expect(sound.info().short).toBe(1)
  s.pursuit.stars=1
  sound.update(s,[{...event('stars',4),value:1}])
  expect(ctx.sources[3].buffer).not.toBe(ctx.sources[4].buffer)
  s.pursuit.stars=0
  const end=[{...event('stars',5),value:0},event('escape',5,1)]
  sound.update(s,end)
  sound.update(s,end)
  expect(sound.info().short).toBe(3)
  sound.setMuted(true)
  s.pursuit.stars=3
  sound.update(s,[{...event('stars',6),value:3}])
  sound.setMuted(false)
  s.pursuit.stars=2
  sound.update(s,[{...event('stars',7),value:2}])
  expect(sound.info().short).toBe(1)
  expect(ctx.sources.at(-1)!.buffer).toBe(ctx.sources[4].buffer)
  sound.dispose()
})

it('警笛最多两路，随警摩靠近、换侧和撤离衰减与转向，暂停和结算后无残留',()=>{
  vi.stubGlobal('AudioContext',FakeAudio)
  const sound=createAudio(), s=poseSample(), p=s.riders[0]
  sound.unlock()
  const ctx=FakeAudio.instance
  const unit=(id:number,delta:number,offset:number)=>({...p,id,style:'police' as const,
    duty:'pursuit' as const,s:p.s+delta,d:p.d+offset})
  const a=unit(100,-72,-2), b=unit(101,28,2), c=unit(102,-200,-1)
  s.police=[a,c]
  sound.update(s,[])
  expect(sound.info().sirens).toBe(1)
  const far=ctx.gains[4].gain.value
  expect(far).toBeGreaterThan(0)
  expect(ctx.pans[0].pan.value).toBeLessThan(0)
  a.s=p.s-4
  a.d=p.d+2
  sound.update(s,[])
  expect(ctx.gains[4].gain.value).toBeGreaterThan(3*far)
  expect(ctx.pans[0].pan.value).toBeGreaterThan(0)
  s.police.push(b)
  c.s=p.s-12
  for(let i=0;i<90;i++) {
    b.s=p.s+(i%2===0?3:22)
    sound.update(s,[])
  }
  expect(ctx.sources).toHaveLength(5)
  expect(sound.info()).toMatchObject({short:0,peakShort:0,sirens:2,peakSirens:2})
  s.police[0].duty='leaving'
  c.retired='broken'
  sound.update(s,[])
  expect(sound.info().sirens).toBe(1)
  expect(ctx.sources[4].disconnected).toBe(true)
  sound.pause()
  expect(sound.info()).toMatchObject({sirens:0,peakSirens:2})
  expect(ctx.sources[3].running).toBe(false)
  sound.unlock()
  sound.update(s,[])
  expect(sound.info().sirens).toBe(1)
  sound.setMuted(true)
  sound.update(s,[event('nearMiss',5)])
  expect(sound.info()).toMatchObject({sirens:0,short:0})
  sound.setMuted(false)
  sound.update(s,[event('nearMiss',5)])
  expect(sound.info()).toMatchObject({sirens:1,short:0})
  s.phase='finished'
  sound.update(s,[event('arrested',6)])
  expect(sound.info()).toMatchObject({sirens:0,short:1,peakSirens:2})
  sound.dispose()
  expect(ctx.sources.every(src=>!src.running&&src.disconnected)).toBe(true)
  expect(ctx.pans.every(pan=>pan.disconnected)).toBe(true)
  expect(ctx.gains.every(gain=>gain.disconnected)).toBe(true)
  expect(sound.info()).toMatchObject({short:0,peakShort:0,sirens:0,peakSirens:0})
})

it('五台车在相同转速有不同的排气波形，挂挡和转速仍由模拟决定',()=>{
  vi.stubGlobal('AudioContext',FakeAudio)
  const signatures=new Set<string>()
  for(const bike of ['flame','storm','shadow','eagle','aurora'] as const) {
    const s=poseSample(), p=s.riders[0], sound=createAudio(straight)
    p.bike=bike
    p.rpm=3000
    sound.unlock()
    sound.update(s,[])
    const ctx=FakeAudio.instance, motor=ctx.sources[0]
    const data=motor.buffer!.getChannelData(0)
    expect(data.every(Number.isFinite)).toBe(true)
    expect(data.some(n=>Math.abs(n)>.3)).toBe(true)
    signatures.add(Array.from(data.slice(0,1000).filter((_,i)=>i%31===0)).join(','))
    expect(motor.playbackRate.value).toBeCloseTo(1)
    p.rpm=4800
    p.gear++
    sound.update(s,[])
    expect(motor.playbackRate.value).toBeCloseTo(1.6*.94)
    ctx.currentTime=.1
    sound.update(s,[])
    expect(motor.playbackRate.value).toBeCloseTo(1.6)
    sound.dispose()
    expect(ctx.sources.every(src=>!src.running&&src.disconnected)).toBe(true)
  }
  expect(signatures.size).toBe(5)
})

function weatherScene(track:TrackId){
  vi.stubGlobal('AudioContext',FakeAudio)
  const s=poseSample(), p=s.riders[0]
  s.config={...s.config,track}
  p.h=0
  const conditions:Partial<RoadSample>={}
  const sample=vi.fn((meters:number)=>({...straight.sample(meters),...conditions}))
  const sound=createAudio({...straight,track,sample})
  sound.unlock()
  sound.update(s,[])
  const ctx=FakeAudio.instance
  return {s,p,ctx,sound,sample,conditions}
}

it('城市降雨和湿路独立变化，进隧道降低雨声并产生短反射，退出后只保留原有声源',()=>{
  const {s,p,sound,ctx,sample,conditions}=weatherScene('neon')
  const [, ,wind,tire,rain,echo]=ctx.gains
  const dry=tire.gain.value
  const outside=wind.gain.value
  expect(rain.gain.value).toBe(0)
  expect(echo.gain.value).toBe(0)
  expect(ctx.delays[0].delayTime.value).toBeGreaterThan(0)
  Object.assign(conditions,{surface:'wet',weather:1})
  p.s=812
  sound.update(s,[])
  expect(sample).toHaveBeenLastCalledWith(812)
  expect(tire.gain.value).toBeGreaterThan(dry)
  const rainfall=rain.gain.value
  expect(rainfall).toBeGreaterThan(0)
  expect(ctx.sources[3].buffer!.getChannelData(0).every(Number.isFinite)).toBe(true)
  conditions.tunnel=true
  sound.update(s,[])
  expect(echo.gain.value).toBeGreaterThan(0)
  expect(wind.gain.value).toBeLessThan(outside)
  expect(rain.gain.value).toBeLessThan(rainfall)
  conditions.tunnel=false
  for(let i=0;i<60;i++)sound.update(s,[])
  expect(echo.gain.value).toBe(0)
  expect(rain.gain.value).toBe(rainfall)
  expect(ctx.sources).toHaveLength(4)
  sound.dispose()
  expect([...ctx.delays,...ctx.filters,...ctx.gains,...ctx.sources].every(node=>node.disconnected)).toBe(true)
})

it('高原桥面风声增强，雪山风随风雪变化，冰上转向胎噪更清楚，离地时消失',()=>{
  const mountain=weatherScene('highland')
  const breeze=mountain.ctx.gains[4].gain.value
  mountain.conditions.bridge=true
  mountain.sound.update(mountain.s,[])
  expect(mountain.ctx.gains[4].gain.value).toBeGreaterThan(breeze)
  mountain.sound.dispose()
  expect(mountain.ctx.sources.every(src=>!src.running&&src.disconnected)).toBe(true)
  const {s,p,sound,ctx,conditions}=weatherScene('snow')
  const storm=ctx.gains[4], tire=ctx.gains[3]
  const calm=storm.gain.value, dryFrequency=ctx.filters[2].frequency.value
  Object.assign(conditions,{weather:.95,surface:'ice'})
  p.lean=0
  sound.update(s,[])
  const straightLine=tire.gain.value
  expect(storm.gain.value).toBeGreaterThan(calm)
  expect(ctx.filters[2].frequency.value).toBeGreaterThan(dryFrequency)
  p.lean=.5
  sound.update(s,[])
  expect(tire.gain.value).toBeGreaterThan(straightLine)
  p.h=.5
  sound.update(s,[])
  expect(tire.gain.value).toBe(0)
  const repair=[event('repairPickup',1)]
  sound.update(s,repair)
  sound.update(s,repair)
  expect(sound.info().short).toBe(1)
  sound.pause()
  expect(ctx.state).toBe('suspended')
  expect(ctx.gains[0].gain.value).toBe(0)
  sound.unlock()
  sound.update(s,repair)
  expect(sound.info().short).toBe(0)
  expect(ctx.sources.filter(src=>src.running)).toHaveLength(4)
  s.phase='finished'
  sound.update(s,[])
  expect(storm.gain.value).toBe(0)
  sound.dispose()
  expect(ctx.sources.every(src=>!src.running&&src.disconnected)).toBe(true)
})


function localSamples(ids:Record<string,number>) {
  vi.stubGlobal('AudioContext',FakeAudio)
  audioUrl.mockImplementation(id=>Object.hasOwn(ids,id)?'/audio/'+id:undefined)
  const fetch=vi.fn(async (url:string)=>new Response(Uint8Array.of(ids[url.slice('/audio/'.length)])))
  vi.stubGlobal('fetch',fetch)
  return fetch
}

function marker(node:AudioUnit) {
  return (node.buffer as (AudioBuffer & {marker?:number})|undefined)?.marker
}

it('山鹰从怠速录音过渡到给油和收油，重复渲染复用声源，冲线后收油滑行',async()=>{
  const fetch=localSamples({
    'engines/eagle/idle':1,'engines/eagle/low-on':2,'engines/eagle/mid-on':3,
    'engines/eagle/mid-off':4,'engines/eagle/low-off':5
  })
  const s=poseSample(), p=s.riders[0], sound=createAudio(straight)
  p.bike='eagle'
  sound.unlock()
  const ctx=FakeAudio.instance
  sound.update(s,[])
  await vi.waitFor(()=>expect(sound.info().sampleLoads).toBe(1))
  sound.update(s,[])
  expect(ctx.sources.filter(x=>x.running).map(marker)).toContain(1)
  p.rpm=5500
  p.throttle=1
  sound.update(s,[])
  await vi.waitFor(()=>expect(sound.info().sampleLoads).toBe(2))
  ctx.currentTime=.29
  sound.update(s,[])
  expect(sound.info().sampleEngineLayers).toBe(1)
  expect(ctx.sources.filter(x=>x.running).map(marker)).toContain(3)
  const prev=ctx.sources.length
  for(let i=0;i<90;i++) sound.update(s,[])
  expect(ctx.sources).toHaveLength(prev)
  p.throttle=0
  sound.update(s,[])
  await vi.waitFor(()=>expect(sound.info().sampleLoads).toBe(3))
  ctx.currentTime=.58
  sound.update(s,[])
  expect(ctx.sources.filter(x=>x.running).map(marker)).toContain(4)
  s.phase='finished'
  s.result={...result,reason:'finish'}
  sound.update(s,[event('finish',8)])
  sound.finish(s,1)
  expect(ctx.gains[2].gain.value).toBeGreaterThan(0)
  sound.finish(s,11.2)
  expect(ctx.gains[2].gain.value).toBe(0)
  expect(sound.info().short).toBe(1)
  expect(fetch.mock.calls.every(([url])=>url.includes('/eagle/'))).toBe(true)
  sound.dispose()
})

const result={
  raceId:1,time:500,distance:10000,rank:1,hits:0,crashes:0,maxSpeed:40,knockdowns:0,
  nearMisses:0,maxStars:0,bestCombo:0,policeKnockdowns:0,retirements:[]
}

it('短音只在新事件起播，解码失败使用合成，静音期间取消请求且不会追播',async()=>{
  const fetch=localSamples({'sfx/combat/punch-hit':5,'sfx/combat/punch-swing':6,'sfx/voices/grunt':7})
  const s=poseSample(), sound=createAudio()
  sound.unlock()
  const ctx=FakeAudio.instance
  const press={...event('action',1),kind:'short' as const,actionId:1}
  const miss={...event('miss',2),kind:'short' as const,actionId:1}
  sound.update(s,[press,miss])
  await vi.waitFor(()=>expect(sound.info().sampleLoads).toBe(1))
  sound.update(s,[press,miss])
  expect(sound.info()).toMatchObject({short:1,sampleShortPlays:0})
  sound.update(s,[{...press,step:3,actionId:2}])
  expect(marker(ctx.sources.at(-1)!)).toBe(6)
  fetch.mockImplementationOnce(async()=>new Response(null,{status:404}))
  sound.update(s,[{...event('hit',4),target:1}])
  await vi.waitFor(()=>expect(sound.info()).toMatchObject({sampleFailures:1,sampleLoads:2}))
  sound.update(s,[{...event('hit',5),target:1}])
  expect(marker(ctx.sources.at(-1)!)).toBe(7)
  sound.update(s,[{...event('hit',6),target:1}])
  expect(marker(ctx.sources.at(-1)!)).toBeUndefined()
  expect(sound.info().sampleShortPlays).toBe(2)
  sound.setMuted(true)
  sound.update(s,[{...press,step:7}])
  const before=fetch.mock.calls.length
  sound.setMuted(false)
  sound.update(s,[{...press,step:7}])
  expect(fetch.mock.calls).toHaveLength(before)
  expect(sound.info().short).toBe(0)
  sound.dispose()
})

it('静音取消尚未完成的请求，重新开启允许按需读取，废弃请求不会写入缓冲',async()=>{
  const fetch=localSamples({'engines/eagle/idle':8})
  let pending:AbortSignal|undefined
  let resolve:((response:Response)=>void)|undefined
  const blocked=vi.fn((_url:string,init:RequestInit)=>{
    pending=init.signal??undefined
    return new Promise<Response>(done=>{resolve=done})
  })
  vi.stubGlobal('fetch',blocked)
  const s=poseSample(), sound=createAudio()
  s.riders[0].bike='eagle'
  sound.setMuted(true)
  sound.unlock()
  sound.update(s,[])
  expect(blocked).not.toHaveBeenCalled()
  sound.setMuted(false)
  sound.update(s,[])
  expect(blocked).toHaveBeenCalledTimes(1)
  sound.pause()
  expect(pending?.aborted).toBe(true)
  resolve?.(new Response(Uint8Array.of(9)))
  vi.stubGlobal('fetch',fetch)
  sound.unlock()
  sound.update(s,[])
  await vi.waitFor(()=>expect(sound.info().sampleLoads).toBe(1))
  expect(sound.info().sampleFailures).toBe(0)
  sound.update(s,[])
  expect(marker(FakeAudio.instance.sources.at(-1)!)).toBe(8)
  sound.dispose()
})

it('实录警笛按相对速度变调，最多两路，第三辆可以接替且秒切静音',async()=>{
  localSamples({'sfx/police/siren':9})
  const s=poseSample(), p=s.riders[0], sound=createAudio(straight)
  const units=[[-36,-2,55],[-48,2,30],[-150,2,60]]
  s.pursuit.stars=3
  s.police=units.map(([distance,offset,speed],i)=>({...p,id:100+i,style:'police',duty:'pursuit',
    s:p.s+distance,d:p.d+offset,speed}))
  sound.unlock()
  const ctx=FakeAudio.instance
  sound.update(s,[])
  await vi.waitFor(()=>expect(sound.info().sampleLoads).toBe(1))
  ctx.currentTime=.06
  sound.update(s,[])
  ctx.currentTime=.14
  sound.update(s,[])
  expect(sound.info()).toMatchObject({sirens:2,sampleSirens:2})
  // 同距离、左右对称时只有一主一辅，第三辆不叠加第三路。
  s.police[1].s=p.s-36
  sound.update(s,[])
  const [main,secondary]=[ctx.gains[4].gain.value,ctx.gains[5].gain.value]
  expect(20*Math.log10(main/secondary)).toBeCloseTo(10,1)
  s.police[1].s=p.s-48
  sound.update(s,[])
  const [first,second]=ctx.sources.filter(x=>marker(x)===9)
  expect(first.playbackRate.value).toBeGreaterThan(1)
  expect(second.playbackRate.value).toBeLessThan(1)
  s.police[2].s=p.s-2
  sound.update(s,[])
  expect(ctx.pans[0].pan.value).toBeGreaterThan(0)
  expect(ctx.sources.filter(x=>x.running&&marker(x)===9)).toHaveLength(2)
  sound.setMuted(true)
  expect(sound.info()).toMatchObject({sirens:0,sampleSirens:0})
  expect([first,second].every(x=>!x.running&&x.disconnected)).toBe(true)
  sound.dispose()
})

it('车库连续切车时立即释放前一车型，怠速到收油后自行停止',async()=>{
  vi.useFakeTimers({toFake:['setInterval','clearInterval','performance']})
  localSamples({'engines/eagle/idle':10,'engines/storm/idle':11,'engines/storm/mid-on':12})
  const sound=createAudio()
  const mode=vi.fn()
  sound.garage('eagle',mode)
  const ctx=FakeAudio.instance
  const eagle=ctx.sources[0]
  sound.garage('storm',mode)
  expect(mode.mock.calls).toEqual([[true],[false],[true]])
  expect(eagle.running).toBe(false)
  expect(eagle.disconnected).toBe(true)
  await vi.waitFor(()=>expect(sound.info().sampleLoads).toBe(2))
  vi.advanceTimersByTime(100)
  expect(ctx.sources.filter(x=>x.running).map(marker)).toContain(11)
  vi.advanceTimersByTime(1000)
  expect(ctx.sources[1].playbackRate.value).toBeGreaterThan(2)
  vi.advanceTimersByTime(2100)
  expect(ctx.sources.every(x=>!x.running&&x.disconnected)).toBe(true)
  expect(sound.info().sampleEngineLayers).toBe(0)
  expect(mode.mock.calls).toEqual([[true],[false],[true],[false]])
  sound.garage('eagle',mode)
  sound.setMuted(true)
  sound.dispose()
  expect(mode.mock.calls.slice(4)).toEqual([[true],[false]])
})


it('浏览器拒绝运行音频上下文时不报告试车已经开始',()=>{
  class BlockedAudio extends FakeAudio {
    async resume(){throw new Error('blocked')}
  }
  vi.stubGlobal('AudioContext',BlockedAudio)
  vi.useFakeTimers({toFake:['setInterval','clearInterval','performance']})
  const sound=createAudio(), mode=vi.fn()
  sound.garage('eagle',mode)
  vi.advanceTimersByTime(3300)
  expect(mode).not.toHaveBeenCalled()
  expect(FakeAudio.instance.sources.every(x=>x.disconnected)).toBe(true)
  sound.dispose()
})

it.each([
  ['finish',5,11],
  ['broken',1.5,2.98],
  ['arrested',.4,.85]
] as const)('终局 %s 首帧延续警笛与引擎，随后按镜头时钟滑停', (reason,midpoint,stopTime)=>{
  vi.stubGlobal('AudioContext',FakeAudio)
  const s=poseSample(), p=s.riders[0]
  const sample=vi.fn(straight.sample)
  const sound=createAudio({...straight,sample})
  p.h=0
  p.rpm=6300
  s.police=[{...p,id:100,style:'police',duty:'pursuit',s:p.s-8,d:p.d+1}]
  sound.unlock()
  sound.update(s,[])
  const ctx=FakeAudio.instance
  const [,motor,wind,tire,siren]=ctx.gains
  const police=ctx.sources[3]
  const sirenLevel=siren.gain.value
  s.phase='finished'
  s.result={...result,reason}
  if(reason!=='finish')p.speed=0
  const outcome=event(reason,1)
  sound.update(s,[outcome])
  expect(police.running).toBe(true)
  expect(siren.gain.value).toBeCloseTo(sirenLevel)
  expect(wind.gain.value).toBeGreaterThan(0)
  expect(motor.gain.value).toBeGreaterThan(0)
  expect(tire.gain.value).toBeGreaterThan(0)
  const short=sound.info().short
  expect(short).toBe(reason==='broken'?2:1)
  const initialWind=wind.gain.value
  sound.finish(s,.25)
  expect(police.running).toBe(true)
  expect(siren.gain.value).toBeLessThan(sirenLevel)
  sound.finish(s,midpoint)
  expect(wind.gain.value).toBeGreaterThan(0)
  expect(wind.gain.value).toBeLessThan(initialWind)
  const currentWind=wind.gain.value
  sound.update(s,[outcome])
  expect(wind.gain.value).toBe(currentWind)
  expect(sound.info().short).toBe(short)
  if(reason==='broken'){
    // 镜头时钟在 2.55 秒正式时间点仍因慢放而在滑行。
    sound.finish(s,2.55)
    expect(motor.gain.value).toBeGreaterThan(0)
  }
  sound.finish(s,stopTime)
  expect(wind.gain.value).toBe(0)
  expect(motor.gain.value).toBe(0)
  expect(tire.gain.value).toBe(0)
  const duration=reason==='broken'?2.55:stopTime
  const speed=reason==='broken'?39:40
  expect(sample).toHaveBeenLastCalledWith(p.s+speed*duration/2)
  sound.finish(s,12)
  expect(police.running).toBe(false)
  expect(sound.info().sirens).toBe(0)
  sound.dispose()
})
