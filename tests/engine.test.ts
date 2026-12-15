import {expect,it} from 'vitest'
import {Engine} from '../src/core/engine'
import {Session} from '../src/app/session'
import {inputs, sampleConfig, sampleUpdate, milestones} from './fixtures/race'
import {neutral} from '../src/config/race'
const make=()=>new Session(new Engine(sampleConfig,sampleUpdate))
it('30/60/120 帧回放同一组输入，补步不丢事件',()=>{
  for(const fps of [30,60,120]){
    const session=make(), events=[]
    for(let i=0;i<=fps*2;i++) events.push(...session.frame(i*1000/fps,n=>inputs[n-1]))
    expect(session.current.step).toBe(120)
    expect(session.current.riders[0].speed).toBeCloseTo(42)
    expect(events.map(e=>e.type)).toEqual(milestones)
    expect(events.map(e=>e.step)).toEqual([1,20,40,100,120])
  }
})
it('冻结 30 秒不补步，跨局销毁',()=>{
  const a=make()
  a.frame(0,neutral);a.frame(50,neutral);a.freeze()
  expect(a.frame(30050,neutral)).toEqual([])
  a.resume();a.frame(30100,neutral)
  expect(a.current.step).toBe(3)
  a.dispose()
  const b=make()
  b.frame(0,neutral)
  expect(b.frame(17,neutral)[0].raceId).not.toBe(a.current.raceId)
  expect(a.frame(30200,neutral)).toEqual([])
})
it('严重卡顿单帧最多补五步',()=>{
  const s=make();s.frame(0,neutral);s.frame(1000,neutral)
  expect(s.current.step).toBe(5);expect(s.cappedFrames).toBe(1);expect(s.droppedMs).toBeCloseTo(916.6667)
})
it('步内按时间排序，快照不暴露可写的核心状态',()=>{
  const engine=new Engine(sampleConfig,(_,__,emit)=>{emit('hit',0,{at:.5});emit('contact',1,{at:.25})})
  const snap=engine.snapshot()
  Object.assign(snap.riders[0],{nitro:0})
  expect(engine.snapshot().riders[0].nitro).toBe(50)
  expect(engine.advance(neutral(1)).map(e=>e.type)).toEqual(['contact','hit'])
})
