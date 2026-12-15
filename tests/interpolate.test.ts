import {expect,it} from 'vitest'
import {poseSample} from './fixtures/race'
import {interpolate} from '../src/app/interpolate'
import {Metrics,stats} from '../src/app/metrics'
it('渲染只插值相邻状态，传送、切局和暂停不混合',()=>{
  const a=poseSample(),b=poseSample()
  b.riders[0].s+=1
  b.riders[1].s+=15
  b.riders[0].nitro=0
  const x=interpolate(a,b,.25)
  expect(x.riders[0].s).toBe(50.25)
  expect(x.riders[1].s).toBe(65)
  expect(x.riders[0].nitro).toBe(0)
  expect(b.riders[0].s).toBe(51)
  expect(interpolate(a,b,1)).toBe(b)
  b.raceId++
  expect(interpolate(a,b,.5)).toBe(b)
})
it('性能数据分开记录冷启动，连续可互动只计一次',()=>{
  expect(stats([17,14,51])).toEqual({frames:3,median:17,p95:51,slow:1})
  const m=new Metrics(),s=poseSample()
  s.riders[0].targets.left=1
  for(let t=1;t<=6;t++){s.time=t;m.sample(s,16)}
  expect(m.report().sections[0].windows).toBe(1)
  expect(m.report().warmup.frames).toBe(4)
})
