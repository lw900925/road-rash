import { PLAYER, type Snapshot } from '../../core/types'
import { sprintDistance } from '../../core/modes/race'

const recoveryLabels = { roll: '摔车', rise: '起身', run: '跑回机车', mount: '重新上车' }

/** 使用有效比赛时间，暂停时连短提示也保留在原进度。 */
export function createNotice() {
  let raceId: number | undefined
  let sprintAt: number | undefined
  let hitAt: number | undefined
  let hits = 0
  return (s: Snapshot, remaining: number) => {
    if (raceId !== s.raceId) {
      raceId = s.raceId
      hits = 0
      hitAt = undefined
      sprintAt = undefined
    }
    const p = s.riders[PLAYER]
    const countdown = s.phase === 'countdown'
    const go = s.phase === 'racing' && s.time < 0.7
    if (remaining <= sprintDistance(s.config.length)) sprintAt ??= s.time
    if (p.hits > hits) hitAt = s.time
    hits = p.hits

    let text = ''
    if (countdown) text = String(Math.ceil(s.countdown))
    else if (go) text = '出发'
    else if (p.recovery) text = recoveryLabels[p.recovery.phase]
    else if (p.protection > 0) text = '恢复保护 ' + p.protection.toFixed(1) + ' s'
    else if (hitAt !== undefined && s.time - hitAt < 0.55) text = '命中'
    else if (sprintAt !== undefined && s.time - sprintAt < 1.6) text = '最后冲刺'
    return { text, countdown: countdown || go, sprint: sprintAt !== undefined }
  }
}
