import { expect, it } from 'vitest'
import { configFor, initialRace, rider } from '../src/config/race'
import type { PoliceState, Result } from '../src/core/types'
import { incoming, pursuitStatus, raceTitle } from '../src/ui/race/summary'

const result: Result = {
  raceId:1, reason:'finish', rank:8, time:200, distance:8000, hits:0, crashes:0, maxSpeed:52,
  knockdowns:0, nearMisses:0, maxStars:1, bestCombo:0, policeKnockdowns:0, retirements:[]
}
it('称号基于本局结果，混合夺冠、竞速、追捕与缠斗均能触发', () => {
  const title = (patch: Partial<Result>) => raceTitle({...result, ...patch})
  expect(title({})).toBe('公路骑士')
  expect(title({rank:1})).toBe('极速车神')
  expect(title({time:160})).toBe('极速车神')
  expect(title({rank:1, knockdowns:3, policeKnockdowns:1})).toBe('公路霸主')
  expect(title({knockdowns:3})).toBe('公路恶霸')
  expect(title({bestCombo:3})).toBe('格斗专家')
  expect(title({maxStars:3})).toBe('头号通缉犯')
  expect(title({policeKnockdowns:1, maxStars:3})).toBe('无法无天')
  expect(title({crashes:3})).toBe('不死骑士')
  expect(title({reason:'broken', rank:null, time:140, crashes:3})).toBe('再战公路')
})

it('只统计实际追捕车辆，按最近警摩报告前后及距离，区分增援、脱离视野和降温', () => {
  const s = initialRace(1, configFor(8)), p = s.riders[0]
  const patrol = (id:number, gap:number, d:number):PoliceState =>
    ({...rider(id), duty:'pursuit', s:p.s + gap, d:p.d + d})
  expect(pursuitStatus(s)).toBeNull()
  s.pursuit.stars = 3
  expect(pursuitStatus(s)?.text).toContain('0/3')
  const a = patrol(100, -12, -1.5), b = patrol(101, 4, 1.4), c = patrol(102, 1, -2)
  s.police = [a, b, c]
  expect(pursuitStatus(s)).toEqual({side:'left', text:'追捕中 3/3 · 左侧 2 m'})
  c.duty = 'leaving'
  expect(pursuitStatus(s)?.text).toBe('追捕中 2/3 · 右前 4 m')
  b.retired = 'broken'
  expect(pursuitStatus(s)?.text).toBe('追捕中 1/3 · 左后 12 m')
  c.duty = 'pursuit'
  c.recovery = {phase:'rise', elapsed:0, duration:1, start:p, bike:p, person:p}
  expect(pursuitStatus(s)?.text).toBe('追捕中 1/3 · 左后 12 m')
  s.pursuit.unseen = 3.25
  expect(pursuitStatus(s)?.text).toContain('1.8 s')
  s.pursuit.unseen = 5
  expect(pursuitStatus(s)?.text).toContain('热度下降')
})

it('同时显示左右出招预警，忽略对其他车手的动作', () => {
  const s = initialRace(1, configFor(8))
  s.police = [{...rider(100), duty:'pursuit', attackTarget:0, telegraph:'right'}]
  Object.assign(s.riders[1], {attackTarget:2, telegraph:'left'})
  expect(incoming(s,'left')).toBe('警摩来袭')
  expect(incoming(s,'right')).toBe('')
  s.riders[1].attackTarget = 0
  expect(incoming(s,'right')).toBe('来袭')
  s.police[0].attackTarget = null
  expect(incoming(s,'left')).toBe('')
})
