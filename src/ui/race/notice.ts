import { PLAYER, type Item, type RaceEvent, type Snapshot } from '../../core/types'
import { sprintDistance } from '../../core/modes/race'
import { feedbackCursor } from '../../audio/feedback'

const recoveryLabels = { roll: '摔车', rise: '起身', run: '跑回机车', mount: '重新上车' }
export const itemNames: Record<Item, string> = { bat: '棒球棍', baton: '警棍', chain: '铁链' }

/** 使用有效比赛时间，暂停时连短提示也保留在原进度。 */
export function createNotice() {
  let raceId: number | undefined
  let sprintAt: number | undefined
  const consume = feedbackCursor()
  let flash = '', pass = ''
  let flashUntil = 0, passUntil = 0
  let hits = 0
  return (s: Snapshot, remaining: number, events: readonly RaceEvent[] = []) => {
    if (raceId !== s.raceId) {
      raceId = s.raceId
      hits = 0
      flashUntil = passUntil = 0
      sprintAt = undefined
    }
    const p = s.riders[PLAYER]
    const countdown = s.phase === 'countdown'
    const go = s.phase === 'racing' && s.time < 0.7
    if (remaining <= sprintDistance(s.config.length)) sprintAt ??= s.time
    if (p.hits > hits && (s.time >= flashUntil || flash === '命中')) {
      flash = '命中'
      flashUntil = s.time + .55
    }
    hits = p.hits
    // 同一击可同时命中、反击和击倒。优先解释装备变化，惊险超车单独显示。
    let priority = 0
    function show(message: string, level: number) {
      if (level < priority) return
      priority = level
      flash = message
      flashUntil = s.time + 1.25
    }
    consume(s.raceId, events, e => {
      if (e.source !== PLAYER) return
      switch (e.type) {
        case 'counter':
          show(e.success && e.item ? '反击成功 · 获得' + itemNames[e.item] : '反击命中 · 未夺取', 4)
          break
        case 'pickup':
          if (e.item) show('获得' + itemNames[e.item], 3)
          break
        case 'knockdown': show('击倒 ' + (s.riders[e.target!]?.name ?? '警摩'), 2); break
        case 'stars': if (e.value) show('通缉 ' + e.value + ' 星', 1); break
        case 'escape': show('已摆脱追捕', 1); break
        case 'nearMiss': {
          const gain = Math.round((e.value ?? 0) * 10) / 10
          pass = '惊险超车' + (gain > 0 ? '  氮气 +' + gain : '')
          passUntil = s.time + 1.15
          break
        }
      }
    })

    let text = ''
    if (countdown) text = String(Math.ceil(s.countdown))
    else if (go) text = '出发'
    else if (p.recovery) text = recoveryLabels[p.recovery.phase]
    else if (p.protection > 0) text = '恢复保护 ' + p.protection.toFixed(1) + ' s'
    else if (s.time < flashUntil) text = flash
    else if (sprintAt !== undefined && s.time - sprintAt < 1.6) text = '最后冲刺'
    return { text, countdown: countdown || go, sprint: sprintAt !== undefined,
      pass: s.time < passUntil && !p.recovery ? pass : '' }
  }
}
