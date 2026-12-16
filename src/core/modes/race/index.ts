import { DT, PLAYER, type RaceState, type RiderState, type Emit, type Contact } from '../../types'

/** 发车前每步调用一次。用剩余整步数避开逐次减秒引起的浮点偏差。 */
export function tickStart(s: RaceState, emit: Emit) {
  if (s.phase === 'ready') {
    s.phase = 'countdown'
    emit('countdown', PLAYER, { value: Math.ceil(s.countdown) })
  }
  if (s.phase !== 'countdown') return
  const previous = Math.ceil(s.countdown)
  const steps = Math.max(0, Math.round(s.countdown / DT) - 1)
  s.countdown = steps * DT
  if (!steps) {
    s.phase = 'racing'
    emit('start', PLAYER, { at: 1 })
  } else if (Math.ceil(s.countdown) < previous) {
    emit('countdown', PLAYER, { value: Math.ceil(s.countdown), at: 1 })
  }
}

export function sprintDistance(length: number) {
  return Math.min(length * 0.1, 2000)
}

function progress(r: RiderState) {
  // 脱离骑手的滑行车辆没有独立的竞速进度。
  return r.recovery?.start.s ?? r.s
}

function order(a: RiderState, b: RiderState) {
  if (a.finishTime !== null && b.finishTime !== null) {
    return a.finishTime - b.finishTime || a.id - b.id
  }
  if (a.finishTime !== null) return -1
  if (b.finishTime !== null) return 1
  return progress(b) - progress(a) || a.rank - b.rank || a.id - b.id
}

function end(s: RaceState, finish: boolean) {
  const p = s.riders[PLAYER]
  s.phase = finish ? 'finished' : 'abandoned'
  s.result = Object.freeze({
    raceId: s.raceId, reason: finish ? 'finish' : 'abandon',
    rank: finish ? p.rank : null, time: s.time,
    distance: finish ? s.config.length : Math.max(0, Math.min(progress(p), s.config.length)),
    knockdowns:p.knockdowns,nearMisses:p.nearMisses,maxStars:s.pursuit.maxStars,retirements:[],
    hits: p.hits, crashes: p.crashes, maxSpeed: p.maxSpeed
  })
}

/** 调用时 time 为步初时间。主循环只在仍在比赛时增加 DT。 */
export function rankAndFinish(s: RaceState & { sprintStarted?: boolean }, crossings: Contact[], emit: Emit) {
  if (s.phase !== 'racing' || s.result) return
  const p = s.riders[PLAYER]
  const remaining = s.config.length - progress(p)
  if (!s.sprintStarted && remaining > 0 && remaining <= sprintDistance(s.config.length)) {
    s.sprintStarted = true
    emit('sprint', PLAYER, { at: 1 })
  }

  // 接触候选的原始顺序不代表实际过线顺序。只接受骑行者首次合法冲线。
  const finishers = crossings.filter(c => c.type === 'finish').sort((a, b) => a.at - b.at || a.a - b.a)
  let count = s.riders.reduce((n, r) => n + Number(r.finishTime !== null), 0)
  for (const c of finishers) {
    const r = s.riders.find(rider => rider.id === c.a)
    if (!r || r.finishTime !== null || r.recovery) continue
    r.finishTime = s.time + c.at * DT
    emit('finish', r.id, { at: c.at, value: ++count })
    if (r.id === PLAYER) break
  }
  // 不改选手数组的顺序，避免其他模块按编号读取时错位。
  s.riders.slice().sort(order).forEach((r, i) => { r.rank = i + 1 })
  if (p.finishTime !== null) {
    s.time = p.finishTime
    end(s, true)
  }
}

export function abandonRace(s: RaceState, emit: Emit) {
  if (s.result || (s.phase !== 'racing' && s.phase !== 'countdown')) return
  end(s, false)
  emit('abandon', PLAYER)
}
