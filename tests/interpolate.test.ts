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

it('短暂的受击间隔不把同一段并排拆成两次，警摩不计入车队密度',()=>{
  const m=new Metrics(),s=poseSample()
  const [p,r]=s.riders
  s.police.push({...r,id:101,style:'police',duty:'pursuit'})
  for(let i=1;i<=90;i++){
    s.time=i/60
    r.hitCooldown=i>=12&&i<30?.25:0
    p.targets.left=r.hitCooldown?null:r.id
    p.targets.right=101
    m.observe(s)
  }
  expect(m.report().sections[0]).toMatchObject({windows:1,meanNearby:2})
  r.s+=6;s.time+=.1;p.targets.left=null;m.observe(s)
  r.s-=6;s.time+=.1;p.targets.left=r.id;m.observe(s)
  expect(m.report().sections[0].windows).toBe(2)
})

it('冲线后的滑行距离不计入领先差距或超车次数',()=>{
  const m=new Metrics(),s=poseSample()
  const [player,winner]=s.riders
  player.s=7999.9
  winner.s=8010
  winner.finishTime=169
  s.time=170
  m.observe(s)
  player.s=8000.6
  player.finishTime=s.time+=1/60
  m.observe(s)
  expect(m.report().sections[2]).toMatchObject({leaderGap:0,passes:0})
})
