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
  async resume(){this.state='running'}
  async suspend(){this.state='suspended'}
  async close(){this.state='closed'}
}
afterEach(()=>vi.unstubAllGlobals())

it('系统音频缺失或被拒绝时允许无声运行',()=>{
  for(const backend of [undefined,class {constructor(){throw new Error('disabled')}}]) {
    vi.stubGlobal('AudioContext',backend)
    const sound=createAudio()
    sound.unlock()
    sound.update(poseSample(),[event('start',1)])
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
  expect(sound.info()).toEqual({short:10,peakShort:10,sirens:0,peakSirens:0})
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
  expect(sound.info()).toEqual({short:0,peakShort:0,sirens:2,peakSirens:2})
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
  expect(sound.info()).toEqual({short:0,peakShort:0,sirens:0,peakSirens:0})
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
