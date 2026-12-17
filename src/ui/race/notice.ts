import { PLAYER, type Item, type RaceEvent, type Snapshot } from '../../core/types'
import { sprintDistance } from '../../core/modes/race'
import { feedbackCursor } from '../../audio/feedback'

const recoveryLabels = { roll: '摔车', rise: '起身', run: '跑回机车', mount: '重新上车' }
const points = {distance:'里程', nearMiss:'惊险超车', rider:'击倒车手', police:'击倒警摩'}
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
    if (s.config.mode==='race' && remaining <= sprintDistance(s.config.length)) sprintAt ??= s.time
    if (p.hits > hits && (s.time >= flashUntil || flash === '命中')) {
      flash = '命中'
      flashUntil = s.time + .55
    }
    hits = p.hits
    // 一击可以同时触发连击、反击和击倒。补给和惊险超车在仪表旁单独显示。
    let priority = 0
    let comboHit: RaceEvent | undefined
    const streak = s.endless ? ' 连中' : ' 连击'
    const prefix = (e: RaceEvent) => comboHit && comboHit.actionId === e.actionId && comboHit.target === e.target
      ? comboHit.combo + streak + ' · ' : ''
    function show(message: string, level: number) {
      if (level < priority) return
      priority = level
      flash = message
      flashUntil = s.time + 1.25
    }
    consume(s.raceId, events, e => {
      if (e.source !== PLAYER) return
      switch (e.type) {
        case 'hit':
          if (e.combo && e.combo >= 2) {
            comboHit = e
            show(e.combo + streak, 2)
          }
          break
        case 'counter': {
          const combo = prefix(e)
          if (e.success && e.item) show((combo ? combo + '夺得' : '反击成功 · 获得') + itemNames[e.item], 5)
          else show(combo + (e.item && !combo ? '反击命中 · 未夺取' : '反击命中'), 3)
          break
        }
        case 'pickup':
          if (e.item) show('获得' + itemNames[e.item], 3)
          break
        case 'knockdown': show(prefix(e) + '击倒 ' + (s.riders[e.target!]?.name ?? '警摩'), 4); break
        case 'stars': if (e.value) show('通缉 ' + e.value + ' 星', 1); break
        case 'escape': show('已摆脱追捕', 1); break
        case 'nearMiss':
          if (s.endless) break
          pass = '惊险超车'
          passUntil = s.time + 1.15
          break
        case 'repairPickup':
          pass = e.value ? '维修 · 耐久 +' + e.value : '耐久已满'
          passUntil = s.time + 1.5
          break
        case 'nitroPickup': {
          const gain = Math.round((e.value ?? 0) * 10) / 10
          pass = gain > 0 ? '氮气 +' + gain : '氮气已满'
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
    const wrench = s.phase === 'racing' && !p.recovery && s.repairs.find(point =>
      point.s > p.s && point.s - p.s <= 180 && !point.claimed.includes(PLAYER))
    const hint = wrench ? (wrench.d > 0 ? '右侧' : '左侧') + '扳手 · ' + Math.ceil(wrench.s - p.s) + ' m' : ''
    const gain = s.endless?.last
    const award = gain && s.time - gain.at < 1.15 && !p.recovery ? points[gain.kind] + ' +' + gain.points : ''
    return { text, countdown: countdown || go, sprint: sprintAt !== undefined,
      pass: hint || (s.time < passUntil && !p.recovery ? pass : award) }
  }
}
