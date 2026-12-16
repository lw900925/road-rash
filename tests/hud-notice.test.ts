import { expect, it } from 'vitest'
import { configFor, initialRace } from '../src/config/race'
import { createNotice } from '../src/ui/race/notice'
import type { RaceEvent } from '../src/core/types'

it('发车、普通路段、800 米冲刺与重开分别显示正确提示', () => {
  const s = initialRace(1, configFor(13))
  const read = createNotice()
  s.phase = 'countdown'
  expect(read(s, 8000).text).toBe('3')
  s.phase = 'racing'
  expect(read(s, 8000).text).toBe('出发')
  s.time = 43
  expect(read(s, 6070)).toEqual({ text: '', countdown: false, sprint: false, pass: '' })
  s.time = 200
  expect(read(s, 801).text).toBe('')
  expect(read(s, 800).text).toBe('最后冲刺')
  s.time += 2
  expect(read(s, 720)).toEqual({ text: '', countdown: false, sprint: true, pass: '' })
  s.raceId++
  s.time = 3
  expect(read(s, 7980).sprint).toBe(false)
})

it('连续帧与暂停不重复播报命中，保护提示优先', () => {
  const s = initialRace(1, configFor(13))
  const read = createNotice()
  s.phase = 'racing'
  s.time = 5
  s.riders[0].hits = 1
  expect(read(s, 3500).text).toBe('命中')
  expect(read(s, 3500).text).toBe('命中')
  s.time += 1
  expect(read(s, 3490).text).toBe('')
  s.riders[0].protection = 1.98
  expect(read(s, 800).text).toBe('恢复保护 2.0 s')
})

it('连续补步只消费本局的玩家事件，装备和惊险超车各自显示一次', () => {
  const s = initialRace(1, configFor(42)), read = createNotice()
  s.phase = 'racing'
  s.time = 2
  s.riders[0].hits++
  const events: RaceEvent[] = [
    {raceId:1, step:10, seq:0, type:'counter', source:0, target:2, at:0, item:'baton', success:true},
    {raceId:1, step:10, seq:1, type:'knockdown', source:0, target:2, at:.2},
    {raceId:1, step:11, seq:0, type:'nearMiss', source:0, target:1000, value:4.23, at:0}
  ]
  const first = read(s, 4300, events)
  expect(first.text).toBe('反击成功 · 获得警棍')
  expect(first.pass).toBe('惊险超车')
  expect(read(s, 4300)).toEqual(first)
  s.time += 2
  expect(read(s, 4000, events)).toMatchObject({ text:'', pass:'' })
  expect(read(s, 4000, [{...events[0], step:12, type:'pickup', source:2}]).text).toBe('')
  expect(read(s, 4000, [{...events[2], step:13, value:0}]).pass).toBe('惊险超车')
  s.raceId++
  expect(read(s, 8000, events).pass).toBe('')
})

it('拾取、未转移的反击、击倒和追捕提示不在重开后保留', () => {
  const s = initialRace(5, configFor(42)), read = createNotice()
  s.phase = 'racing'
  s.time = 20
  const show = (type:RaceEvent['type'], extra:Partial<RaceEvent> = {}) =>
    read(s, 3200, [{raceId:s.raceId, step:++s.step, seq:0, source:0, at:1, type, ...extra}]).text
  expect(show('pickup', {item:'chain'})).toBe('获得铁链')
  expect(show('counter', {item:'bat', success:false})).toBe('反击命中 · 未夺取')
  expect(show('knockdown', {target:2})).toBe('击倒 ' + s.riders[2].name)
  expect(show('knockdown', {target:100})).toBe('击倒 警摩')
  expect(show('stars', {value:2})).toBe('通缉 2 星')
  expect(show('escape')).toBe('已摆脱追捕')
  s.raceId++
  expect(read(s, 7000).text).toBe('')
})

it('氮气只提示本人本次实际拾取量，满瓶、补足和暂停分别处理', () => {
  const s = initialRace(1, configFor(42)), read = createNotice()
  s.phase = 'racing'
  s.time = 9
  const pickup = (value: number, source = 0) => read(s, 4200, [
    {raceId:s.raceId, step:++s.step, seq:0, source, target:4, value, at:.5, type:'nitroPickup'}
  ]).pass
  expect(pickup(40, 4)).toBe('')
  expect(pickup(40)).toBe('氮气 +40')
  expect(read(s, 4200).pass).toBe('氮气 +40')
  expect(pickup(4.23)).toBe('氮气 +4.2')
  expect(pickup(0)).toBe('氮气已满')
  s.time += 1.2
  expect(read(s, 4200).pass).toBe('')
})

it('显示真实连击数，空手反击不会误报夺取失败，扣血不触发连击', () => {
  const s = initialRace(1, configFor(42)), read = createNotice()
  s.phase = 'racing'
  s.time = 5
  const event = (combo: number, source = 0): RaceEvent => ({
    raceId:1, step:++s.step, seq:0, source, at:.2, target:source ? 0 : 2, type:'hit', combo
  })
  expect(read(s, 1500, [event(2, 3)]).text).toBe('')
  expect(read(s, 1500, [event(2)]).text).toBe('2 连击')
  expect(read(s, 1500, [event(3)]).text).toBe('3 连击')
  expect(read(s, 1500, [{...event(1), type:'counter', item:null, success:false}]).text).toBe('反击命中')
})

it('同一脚触发连击和击倒或夺取时保留连击反馈', () => {
  const s = initialRace(1, configFor(42)), read = createNotice()
  s.phase = 'racing'
  s.time = 20
  const hit: RaceEvent = {raceId:1, step:1, seq:0, at:.1, source:0, type:'hit', target:100, combo:3, actionId:8}
  const knockdown: RaceEvent = {...hit, seq:1, type:'knockdown'}
  expect(read(s, 1500, [hit, knockdown]).text).toBe('3 连击 · 击倒 警摩')
  const counter: RaceEvent = {...hit, step:2, seq:1, type:'counter', item:'chain', success:true}
  expect(read(s, 1500, [{...hit, step:2}, counter]).text).toBe('3 连击 · 夺得铁链')
})

it('扳手提前 180 米指示方向，错过没有成功提示，下一处独立预告',()=>{
  const s=initialRace(1,configFor(42,'standard',true,{track:'snow',course:'long',bike:'aurora'}))
  const read=createNotice(), p=s.riders[0]
  s.phase='racing'
  s.time=100
  s.repairs=[{id:40001,s:9333,d:4,claimed:[1]},{id:40002,s:18667,d:-4,claimed:[]}]
  function at(m:number){
    p.s=m
    return read(s,s.config.length-m).pass
  }
  expect(at(9152)).toBe('')
  expect(at(9153)).toBe('右侧扳手 · 180 m')
  expect(at(9332.7)).toBe('右侧扳手 · 1 m')
  expect(at(9334)).toBe('')
  expect(at(18617)).toBe('左侧扳手 · 50 m')
})
