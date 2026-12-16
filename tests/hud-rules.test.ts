import { describe, expect, it, vi } from 'vitest'
import { configFor, initialRace, neutral } from '../src/config/race'
import { Session } from '../src/app/session'
import { Engine } from '../src/core/engine'
import { DT, type Contact } from '../src/core/types'
import { abandonRace, rankAndFinish, sprintDistance, tickStart } from '../src/core/modes/race'

const finish = (a: number, at: number): Contact => ({
  a, b: -1, type: 'finish', at, side: 'left', relativeSpeed: 0, normalSpeed: 0
})
function race() {
  const s = initialRace(1, configFor(42))
  s.phase = 'racing'
  s.time = 205
  return s
}

describe('发车、排名与结算', () => {
  it('180 步倒计时不移动、不走表，发车只触发一次', () => {
    const s = initialRace(1, configFor(42))
    const emit = vi.fn()
    const grid = structuredClone(s.riders)
    for (let i = 1; i < 180; i++) tickStart(s, emit)
    expect(s.phase).toBe('countdown')
    expect(s.countdown).toBeCloseTo(DT)
    expect(s.time).toBe(0)
    expect(s.riders).toEqual(grid)
    tickStart(s, emit)
    tickStart(s, emit)
    expect(s.phase).toBe('racing')
    expect(emit.mock.calls.map(([event, , data]) => [event, data?.value]))
      .toEqual([['countdown', 3], ['countdown', 2], ['countdown', 1], ['start', undefined]])
  })

  it('倒计时暂停后不跳秒，销毁重开分配新编号', () => {
    const make = () => new Session(new Engine(configFor(8), (s, _, emit) => tickStart(s, emit)))
    const a = make()
    a.frame(0, neutral)
    for (let i = 1; i <= 150; i++) a.frame(1000 * i / 60, neutral)
    a.freeze()
    a.frame(32500, neutral)
    a.resume()
    expect(a.frame(32700, neutral)).toEqual([])
    expect(a.current.countdown).toBeCloseTo(0.5)
    a.dispose()
    const b = make()
    expect(b.current.raceId).not.toBe(a.current.raceId)
    expect(b.current.phase).toBe('ready')
    expect(b.current.countdown).toBe(3)
  })

  it('社会车辆不入榜，未完赛同进度保持上一步名次和选手数组顺序', () => {
    const s = race()
    s.traffic.push({ id: 99, kind: 'sedan', s: 8001, d: 1, h: 0, yaw: 0, speed: 20, length: 4, width: 2, height: 2, color: 0 })
    const p = s.riders[0]
    const grid = s.riders.map(r => r.id)
    s.riders[1].s = 200
    p.s = s.riders[1].s
    rankAndFinish(s, [finish(99, 0)], vi.fn())
    expect(p.rank).toBe(2)
    p.s++
    rankAndFinish(s, [], vi.fn())
    expect(p.rank).toBe(1)
    p.s--
    rankAndFinish(s, [], vi.fn())
    expect(p.rank).toBe(1)
    expect(s.riders.map(r => r.id)).toEqual(grid)
  })

  it('其他车手先到不结束玩家比赛，重复冲线不重算', () => {
    const s = race()
    const emit = vi.fn()
    rankAndFinish(s, [finish(2, 0.4), finish(2, 0.1), finish(1, 0.1)], emit)
    expect(s.result).toBeNull()
    expect(s.riders[1].rank).toBe(1)
    expect(s.riders[2].rank).toBe(2)
    expect(s.riders[2].finishTime).toBeCloseTo(205 + DT * 0.1)
    s.time += DT
    rankAndFinish(s, [finish(2, 0.1), finish(0, 0.5)], emit)
    expect(s.result?.rank).toBe(3)
    expect(s.result?.time).toBeCloseTo(205 + DT * 1.5)
    expect(emit).toHaveBeenCalledTimes(3)
  })

  it('同一步按步内时间和编号决定名次，冲线后拒绝重复结算', () => {
    const s = race()
    const emit = vi.fn()
    s.riders[0].h = 1.1
    rankAndFinish(s, [finish(1, 0.8), finish(2, 0.6), finish(0, 0.6), finish(3, 0.4)], emit)
    expect(s.result).toMatchObject({ reason: 'finish', rank: 2, distance: 8000 })
    const result = s.result
    rankAndFinish(s, [finish(0, 0.95)], emit)
    abandonRace(s, emit)
    expect(s.result).toBe(result)
    expect(emit.mock.calls.map(([, id]) => id)).toEqual([3, 0])
  })

  it('分离的车辆不可单独冲线', () => {
    const s = race()
    const p = s.riders[0]
    const pose = {s: 7995, d: 0, h: 0, yaw: 0, speed: 0}
    p.recovery = { phase: 'run', elapsed: 0, duration: 3, person: pose, start: pose, bike: { ...pose, s: 8001 } }
    p.s = 8001
    rankAndFinish(s, [finish(0, 0.2)], vi.fn())
    expect(s.result).toBeNull()
    expect(p.finishTime).toBeNull()
  })

  it('冲刺点取赛程一成且最多 2 公里，反复进入不重复触发', () => {
    expect(sprintDistance(28000)).toBe(2000)
    const s = race()
    const emit = vi.fn()
    for (const distance of [7199, 7200, 7201, 7198, 7202]) {
      s.riders[0].s = distance
      rankAndFinish(s, [], emit)
    }
    expect(emit).toHaveBeenCalledExactlyOnceWith('sprint', 0, { at: 1 })
  })

  it('未发车菜单不能放弃，主动放弃不留正式名次', () => {
    const s = initialRace(1, configFor(2))
    const emit = vi.fn()
    abandonRace(s, emit)
    expect(s.result).toBeNull()
    s.phase = 'countdown'
    abandonRace(s, emit)
    abandonRace(s, emit)
    expect(s.result).toMatchObject({ reason: 'abandon', rank: null })
    expect(emit).toHaveBeenCalledTimes(1)
  })
})
