import {expect, it} from 'vitest'
import {configFor, endlessConfig, initialRace} from '../src/config/race'
import {createNotice} from '../src/ui/race/notice'

it('无尽不播冲刺，得分提示按比赛时间消失，与战斗连中分开', () => {
  const s = initialRace(1, endlessConfig(42)), read = createNotice()
  s.phase = 'racing'
  s.time = 8
  s.endless!.last = {kind:'rider', points:62, at:8}
  const first = read(s, 0, [{raceId:1, step:1, seq:0, type:'hit', source:0, at:0, combo:3}])
  expect(first).toMatchObject({text:'3 连中', pass:'击倒车手 +62', sprint:false})
  expect(read(s, 0)).toEqual(first)
  s.time += 2
  expect(read(s, 0)).toMatchObject({text:'',pass:'',sprint:false})
  const race = initialRace(2, configFor(42))
  race.phase = 'racing'
  race.time = 172
  expect(read(race, 500)).toMatchObject({text:'最后冲刺',pass:'',sprint:true})
})

it('无尽维修预告和实得耐久优先于里程分，换局不保留右侧扳手', () => {
  const s = initialRace(1, endlessConfig(42)), read = createNotice()
  s.phase = 'racing'
  s.time = 200
  s.riders[0].s = 7900
  s.endless!.last = {kind:'distance', points:10, at:200}
  expect(read(s,0).pass).toBe('里程 +10')
  s.repairs = [{id:1, s:8000, d:4, claimed:[]}]
  expect(read(s,0).pass).toBe('右侧扳手 · 100 m')
  s.riders[0].s = 8001
  expect(read(s,0,[{raceId:1, step:1, seq:1, type:'repairPickup', source:0, at:1, value:7}]).pass).toBe('维修 · 耐久 +7')
  expect(read(initialRace(2,endlessConfig(123)),0).pass).toBe('')
})
