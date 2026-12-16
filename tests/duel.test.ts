import {expect,it} from 'vitest'
import {neutral,rider} from '../src/config/race'
import {assistDuel,incoming} from '../src/core/duel'
import {drive} from '../src/core/physics'
import {DT} from '../src/core/types'
import {poseSample,straight} from './fixtures/race'

function pair(){
  const s=poseSample(), [p,r,other]=s.riders
  Object.assign(p,{h:0,speed:51})
  Object.assign(r,{h:0,speed:49,s:p.s+.4})
  Object.assign(other,{h:0,s:p.s+40})
  const input={...neutral(1),automatic:true,throttle:1}
  return {s,p,r,other,input}
}

it('手机从车侧主动靠近，无需出招即可短暂跟速，油门输入和转向不被改写',()=>{
  const {s,input,p,r,other}=pair()
  input.steer=-.2
  const adjusted=assistDuel(s,input)
  expect(s.duel.target).toBe(1)
  expect(adjusted.throttle).toBeLessThan(1)
  expect(adjusted.steer).toBe(input.steer)
  expect(input.throttle).toBe(1)
  input.steer=0
  other.s=p.s
  for(let i=0;i<115;i++){
    drive(p,assistDuel(s,input),straight)
    r.s+=r.speed*DT
    s.time+=DT
    expect(s.duel.target).toBe(r.id)
    expect(Math.abs(p.s-r.s)).toBeLessThan(1.5)
  }
  expect(Math.abs(p.speed-r.speed)).toBeLessThan(1)
  expect(p.speed).toBeGreaterThan(51*.95-.1)
  s.time=2.3
  expect(assistDuel(s,input).throttle).toBe(1)
  expect(s.duel.target).toBeNull()
})

it('警摩主动靠近能跟速，连续动作有上限，主动远离和保护立刻退出',()=>{
  const {s,input,p,r}=pair()
  const c={...rider(100),d:1.4,s:p.s,h:0,speed:50,duty:'pursuit' as const,attackTarget:0}
  s.police.push(c)
  r.s-=30
  assistDuel(s,input)
  expect(s.duel.target).toBe(c.id)
  s.time=2.1
  assistDuel(s,input)
  expect(s.duel.until).toBeGreaterThan(2.2)
  s.time=2.7
  assistDuel(s,input)
  expect(s.duel.until).toBe(3)
  s.time=3
  assistDuel(s,input)
  expect(s.duel.target).toBeNull()
  s.time=4
  assistDuel(s,input)
  p.yaw=-.08
  expect(assistDuel(s,{...input,steer:-1}).throttle).toBe(1)
  expect(s.duel.target).toBeNull()
  s.time=5
  assistDuel(s,input)
  c.protection=1
  assistDuel(s,input)
  expect(s.duel.target).toBeNull()
})

it('明显速度差、车尾、手动油门及键盘不自动收油',()=>{
  const {s,input,p,r}=pair()
  expect(assistDuel(s,{...input,automatic:false,throttle:.6}).throttle).toBe(.6)
  expect(assistDuel(s,{...neutral(),throttle:1}).throttle).toBe(1)
  expect(s.duel.target).toBeNull()
  r.speed=15
  expect(assistDuel(s,input)).toBe(input)
  r.speed=50
  r.d=p.d
  expect(assistDuel(s,input)).toBe(input)
  expect(s.duel.target).toBeNull()
})

it('有气冲刺、耗尽继续全油门，松手后至少 1.5 秒不重新贴身，刹车始终优先',()=>{
  const {s,input,p}=pair()
  assistDuel(s,input)
  p.nitro=.2
  const boost={...input,nitro:true,throttle:0}
  const charged=assistDuel(s,boost)
  expect(charged.nitro).toBe(true)
  drive(p,charged,straight)
  expect(s.duel.target).toBeNull()
  expect(p.nitro).toBe(0)
  s.time=1
  expect(assistDuel(s,boost)).toMatchObject({nitro:false,throttle:1})
  s.time=2.49
  expect(assistDuel(s,input)).toBe(input)
  expect(s.duel.target).toBeNull()
  s.time=2.51
  assistDuel(s,input)
  expect(s.duel.target).toBe(1)
  p.nitro=40
  expect(assistDuel(s,{...boost,brake:1})).toMatchObject({nitro:false,throttle:0,brake:1})
  expect(s.duel.target).toBeNull()
})

it('空瓶连续按住的最高速度和轨迹与普通全油门完全相同',()=>{
  const {s,p}=pair()
  p.nitro=0
  const ref=structuredClone(p)
  for(let i=0;i<600;i++){
    s.time+=DT
    drive(p,assistDuel(s,{...neutral(i),nitro:true}),straight)
    drive(ref,{...neutral(i),throttle:1},straight)
    expect(p.boosting).toBe(false)
  }
  expect(p.speed).toBe(ref.speed)
  expect(p.s).toBe(ref.s)
})

it('反击撤销当前威胁后，仍显示另一侧的有效预警',()=>{
  const {s,r,p,other}=pair()
  Object.assign(r,{telegraph:'right',attackTarget:0})
  Object.assign(other,{telegraph:'left',attackTarget:0,s:p.s+1})
  incoming(s,s.riders)
  expect(p.warning).toBe('left')
  r.telegraph=null
  incoming(s,s.riders)
  expect(p.warning).toBe('right')
  other.attackTarget=r.id
  incoming(s,s.riders)
  expect(p.warning).toBeNull()
})
