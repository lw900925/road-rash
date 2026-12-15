import { afterEach, expect, it, vi } from 'vitest'
import { type InstancedMesh, Scene } from 'three'
import { createAudio } from '../src/audio'
import { createEffects } from '../src/render/effects'
import { type RaceEvent, type EventKind } from '../src/core/types'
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
  Q=new Param()
  pan=new Param()
  playbackRate=new Param()
  frequency=new Param()
  disconnected=false
  running=false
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
  constructor(){FakeAudio.instance=this}
  createBuffer(channels:number,n:number){
    const data=new Float32Array(channels*n)
    return {getChannelData:()=>data}
  }
  createBiquadFilter(){return new AudioUnit()}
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
