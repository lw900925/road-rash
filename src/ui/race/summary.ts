import { PLAYER, type Result, type Snapshot, type Side } from '../../core/types'

/** 一场只授予一个称号，综合条件优先。称号不参与名次或下一局的配置。 */
export function raceTitle(r: Readonly<Result>) {
  const finished = r.reason === 'finish'
  if (r.rank === 1 && r.knockdowns >= 3) return '公路霸主'
  if (r.policeKnockdowns >= 1) return '无法无天'
  if (r.knockdowns >= 3) return '公路恶霸'
  if (r.bestCombo >= 3) return '格斗专家'
  if (finished && r.crashes >= 3) return '不死骑士'
  if (finished && (r.rank === 1 || (r.time > 0 && r.distance / r.time * 3.6 >= 175))) return '极速车神'
  if (r.maxStars === 3) return '头号通缉犯'
  return finished ? '公路骑士' : '再战公路'
}

/** 每边分别检查来袭者，互斗中的车手和警摩不会干扰给玩家的预警。 */
export function incoming(s: Snapshot, side: Side) {
  const threatens = (r: Snapshot['riders'][number]) => r.attackTarget === PLAYER && r.telegraph !== null &&
    r.telegraph !== side && !r.recovery && !r.retired && r.finishTime === null
  if (s.police.some(threatens)) return '警摩来袭'
  return s.riders[PLAYER].warning === side || s.riders.some(threatens) ? '来袭' : ''
}

/** 追捕星级表示可出动的上限。车辆从后方赶来时就开始报告距离，驶离或摔车不计数。 */
export function pursuitStatus(s: Snapshot) {
  const {stars, unseen} = s.pursuit
  if (!stars) return null
  const p = s.riders[PLAYER]
  let count = 0, distance = Infinity, nearest: Snapshot['police'][number] | undefined
  for (const c of s.police) {
    if (c.duty !== 'pursuit' || c.recovery || c.retired || c.stamina <= 0 || c.durability <= 0) continue
    count++
    const delta = Math.hypot(c.s - p.s, c.d - p.d)
    if (delta < distance) {
      nearest = c
      distance = delta
    }
  }
  const side = nearest && nearest.d < p.d ? 'left' : 'right'
  if (unseen >= 5) return {side, text:'已脱离视野 · 热度下降'}
  if (unseen > 0) {
    const remaining = (Math.ceil((5 - unseen) * 10) / 10).toFixed(1)
    return {side, text:'脱离视野 · ' + remaining + ' s 后降温'}
  }
  if (!nearest) return {side, text:'追捕中 0/' + stars + ' · 等待增援'}
  const along = nearest.s - p.s
  const across = Math.abs(nearest.d - p.d) < .5 && Math.abs(along) > 1.5 ? '正' : side === 'left' ? '左' : '右'
  const direction = across + (Math.abs(along) <= 1.5 ? '侧' : along < 0 ? '后' : '前')
  return {side, text:'追捕中 ' + count + '/' + stars + ' · ' + direction + ' ' + Math.round(distance) + ' m'}
}
