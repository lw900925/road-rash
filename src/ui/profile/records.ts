import { bikes, courses, courseLength, tracks } from '../../config/catalog'
import { ENDLESS_VERSION, RACE_VERSION } from '../../config/race'
import type { Best, HistoryEntry, Profile, RecordGroup } from '../../platform/profile'

const levels = {casual:'休闲', standard:'标准', challenge:'挑战'}
const reasons = {finish:'完赛', broken:'车辆损坏', arrested:'被捕'}

function time(seconds: number) {
  const n = Math.round(seconds * 100)
  const pad = (v: number) => String(v).padStart(2, '0')
  return pad(Math.floor(n / 6000)) + ':' + pad(Math.floor(n / 100) % 60) + '.' + pad(n % 100)
}
function distance(meters: number) {
  return meters < 1000 ? Math.floor(meters) + ' m' : (meters / 1000).toFixed(2) + ' km'
}
function course(record: RecordGroup) {
  return record.course ? courses[record.course] + ' ' + courseLength(record.track, record.course) / 1000 + ' km' : '无尽乱斗'
}
function element<K extends keyof HTMLElementTagNameMap>(tag: K, text: string) {
  const node = document.createElement(tag)
  node.textContent = text
  return node
}
function isCurrent({mode, version}: RecordGroup) {
  return version === (mode === 'endless' ? ENDLESS_VERSION : RACE_VERSION)
}

function heading(record: RecordGroup) {
  const h = element('h3', tracks[record.track].name)
  const current = isCurrent(record)
  const rule = element('small', (current ? '现行规则' : '历史规则') + ' v' + record.version)
  rule.classList.add('rp-rule')
  rule.classList.toggle('rp-rule-current', current)
  h.append(element('span', course(record) + ' · ' + levels[record.difficulty]), rule)
  return h
}

function bestTable(group: Best[]) {
  const article = document.createElement('article')
  const table = document.createElement('table')
  const endless = group[0].mode === 'endless'
  const columns = endless ? ['最高分','最远里程','最长连击'] : ['机车','最佳用时','最高名次']
  const header = table.createTHead().insertRow()
  for (const title of columns) header.append(element('th', title))
  const body = table.createTBody()
  // 全部机车与每个车型的时间和名次可来自不同场次。
  for (const best of group.sort((a, b) => Number(!!a.bike) - Number(!!b.bike))) {
    const row = body.insertRow()
    const values = endless ?
      [String(best.score ?? '—'), best.distance === undefined ? '—' : distance(best.distance),
        best.combo === undefined ? '—' : best.combo + ' 次'] :
      [best.bike ? bikes[best.bike].name : '全部机车', best.time === undefined ? '—' : time(best.time),
        best.rank === undefined ? '—' : '第 ' + best.rank + ' 名']
    for (const value of values) row.insertCell().textContent = value
  }
  article.append(heading(group[0]), table)
  return article
}
function history(entry: HistoryEntry) {
  const article = document.createElement('article')
  const race = entry.mode === 'race'
  const result = race ? entry.rank ? '第 ' + entry.rank + ' 名' : reasons[entry.reason] : entry.score + ' 分'
  const line = element('p', bikes[entry.bike].name + ' · ' + time(entry.time) +
    (!race ? ' · ' + reasons[entry.reason] : ''))
  line.append(element('b', result))
  const pace = entry.time > 0 ? entry.distance * 3.6 / entry.time : 0
  const details = document.createElement('div')
  for (const value of [
    distance(entry.distance), '平均 ' + Math.round(pace) + ' km/h', '最高 ' + Math.round(entry.maxSpeed * 3.6) + ' km/h',
    '摔车 ' + entry.crashes, '击倒 ' + entry.knockdowns, '惊险超车 ' + entry.nearMisses,
    '最高连击 ' + entry.bestCombo, '最高通缉 ' + entry.maxStars + ' 星'
  ]) details.append(element('span', value))
  article.append(heading(entry), line, details)
  return article
}

export function drawRecords(list: HTMLElement, profile: Profile, index: number) {
  const rows = document.createElement('div')
  rows.className = 'rp-records'
  list.append(rows)
  if (index === 2) {
    if (profile.recent.length) {
      rows.append(element('small', '保留最近 20 场，最新的比赛排在最前。'))
      rows.append(...profile.recent.slice(0, 20).map(history))
    }
  } else {
    const groups = new Map<string, Best[]>()
    for (const best of profile.best) {
      if (best.mode !== (index === 0 ? 'race' : 'endless')) continue
      const key = JSON.stringify([best.version, best.track, best.course, best.difficulty])
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key)!.push(best)
    }
    // 现行规则优先，同一规则下优先显示当前的赛道、难度和赛程。
    const order = ([first]: Best[]) => Number(first.track !== profile.settings.track) * 4 +
      Number(first.difficulty !== profile.settings.difficulty) * 2 +
      Number(first.mode === 'race' && first.course !== profile.settings.course)
    const sorted = [...groups.values()].sort((a, b) =>
      Number(isCurrent(b[0])) - Number(isCurrent(a[0])) ||
      b[0].version.localeCompare(a[0].version, undefined, {numeric:true}) ||
      order(a) - order(b))
    for (const group of sorted) rows.append(bestTable(group))
  }
  if (!rows.childElementCount) {
    rows.classList.add('rp-empty')
    rows.append(element('strong', index === 2 ? '暂无比赛记录' : '暂无个人纪录'), element('span', [
      '完成一次经典竞速，就能查看最佳用时和最高名次。',
      '无尽乱斗中被捕或车辆损坏后，会记下本局成绩。',
      '比赛结算后会保留最近 20 场。主动放弃不计入场次。'
    ][index]))
  }
}
