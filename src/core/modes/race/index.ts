import { DT, PLAYER, type RaceState, type RiderState, type Emit, type Contact, type Result, type Retirement } from '../../types'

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

// 名次从 1 开始，退赛车手保留原编号和退赛原因，0 代表不再参与排名。
function rank(s: RaceState) {
  const field = s.riders.filter(r => !r.retired)
  field.sort(order).forEach((r, i) => { r.rank = i + 1 })
}

function end(s: RaceState, reason: Result['reason']) {
  const p = s.riders[PLAYER]
  s.phase = reason === 'abandon' ? 'abandoned' : 'finished'
  const retirements = s.riders.flatMap(r =>
    r.retired ? [Object.freeze({ id: r.id, reason: r.retired })] : [])
  s.result = Object.freeze({
    raceId: s.raceId, reason, rank: reason === 'finish' ? p.rank : null, time: s.time,
    ...(s.endless ? {score:s.score,distance:s.endless.distance,bestCombo:s.endless.bestCombo} : {
      distance: reason === 'finish' ? s.config.length : Math.max(0, Math.min(progress(p), s.config.length)),
      bestCombo: p.bestCombo
    }),
    policeKnockdowns: p.policeKnockdowns,
    knockdowns: p.knockdowns, nearMisses: p.nearMisses, maxStars: s.pursuit.maxStars,
    retirements: Object.freeze(retirements), hits: p.hits, crashes: p.crashes, maxSpeed: p.maxSpeed
  })
}

function retire(s: RaceState, r: RiderState, reason: Retirement, at: number, emit: Emit, beforeS?: number) {
  if (s.phase !== 'racing' || s.result || r.retired || r.finishTime !== null || s.riders[r.id] !== r) return
  // 物理模块已预测至步末，退赛只记到触发时刻。对手退赛不改变全场时钟。
  if (r.id === PLAYER && beforeS !== undefined) r.s = beforeS + (r.s - beforeS) * at
  r.retired = reason
  r.rank = 0
  r.recovery = r.action = r.queued = null
  r.targets.left = r.targets.right = r.warning = r.telegraph = null
  r.speed = r.throttle = r.brake = r.skid = r.stun = 0
  r.boosting = false
  if(s.config.mode==='race')rank(s)
  emit(reason, r.id, { at })
  if (r.id === PLAYER) {
    s.time += at * DT
    end(s, reason)
  }
}

export function breakBike(s: RaceState, r: RiderState, at: number, emit: Emit, beforeS?: number) {
  if (r.durability <= 0) retire(s, r, 'broken', at, emit, beforeS)
}

/** 警摩在本步核对施压距离和速度。更早的摔车、保护、终局会使被捕候选失效。 */
export function arrestPlayer(s: RaceState, at: number, emit: Emit, beforeS?: number) {
  const p = s.riders[PLAYER]
  if (s.pursuit.arrest < 1 || p.recovery || p.protection > 0 || p.stun > 0 || p.durability <= 0) return
  if (!s.police.some(officer => officer.duty === 'pursuit' && !officer.recovery && !officer.protection)) return
  retire(s, p, 'arrested', at, emit, beforeS)
}

/** 调用时 time 为步初时间。主循环只在仍在比赛时增加 DT。 */
export function rankAndFinish(s: RaceState, crossings: Contact[], emit: Emit) {
  if (s.config.mode!=='race' || s.phase !== 'racing' || s.result) return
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
    const r = s.riders[c.a]
    if (!r || r.retired || r.finishTime !== null || r.recovery || r.durability <= 0) continue
    r.finishTime = s.time + c.at * DT
    emit('finish', r.id, { at: c.at, value: ++count })
    if (r.id === PLAYER) break
  }
  rank(s)
  if (p.finishTime !== null) {
    s.time = p.finishTime
    end(s, 'finish')
  }
}

export function abandonRace(s: RaceState, emit: Emit) {
  if (s.result || (s.phase !== 'racing' && s.phase !== 'countdown')) return
  end(s, 'abandon')
  emit('abandon', PLAYER)
}
