import { expect, it } from 'vitest'
import { configFor, initialRace } from '../src/config/race'
import { createNotice } from '../src/ui/race/notice'

it('发车、普通路段、800 米冲刺与重开分别显示正确提示', () => {
  const s = initialRace(1, configFor(13))
  const read = createNotice()
  s.phase = 'countdown'
  expect(read(s, 8000).text).toBe('3')
  s.phase = 'racing'
  expect(read(s, 8000).text).toBe('出发')
  s.time = 43
  expect(read(s, 6070)).toEqual({ text: '', countdown: false, sprint: false })
  s.time = 200
  expect(read(s, 801).text).toBe('')
  expect(read(s, 800).text).toBe('最后冲刺')
  s.time += 2
  expect(read(s, 720)).toEqual({ text: '', countdown: false, sprint: true })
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
