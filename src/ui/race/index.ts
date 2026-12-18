import { PLAYER, type Difficulty, type RaceEvent, type Snapshot, type SteeringMode, type Selection, type GameMode, type BikeId } from '../../core/types'
import { defaults, type Preferences, type Profile, type SaveStatus } from '../../platform/profile'
import { incoming, pursuitStatus, raceTitle } from './summary'
import { createNotice, itemNames } from './notice'
import { arrow, badge, bars, bolt, flag, heart, items, keys, shield, siren, sliders, star, stick, trophy } from './art'
import { ENDLESS_VERSION, RACE_VERSION } from '../../config/race'
import type { Page as ProfilePage } from '../profile'
import { bikes, courses, tracks } from '../../config/catalog'
import './race.css'
import { createSelection, homeChoices, selectionPanel, type Preview } from './selection'
import './modes.css'

type Hooks = {
  start: (difficulty: Difficulty, steering?: SteeringMode, choice?: Selection, mode?: GameMode) => void
  home: () => void
  preview?: Preview
  profile?: () => Profile
  change?: (patch: Partial<Preferences>) => void
  open?: (page: ProfilePage) => void
  testBike?: (bike: BikeId) => void
}
const difficulties = { casual: '休闲', standard: '标准', challenge: '挑战' }
const reasons = { finish: '完赛', broken: '车辆损坏', arrested: '被捕', abandon: '放弃比赛' }

function clock(time: number) {
  const hundredths = Math.round(time * 100)
  const pad = (value: number) => String(value).padStart(2, '0')
  return pad(Math.floor(hundredths / 6000)) + ':' + pad(Math.floor(hundredths / 100) % 60) + '.' + pad(hundredths % 100)
}

function distance(meters: number) {
  return meters >= 1000 ? (meters / 1000).toFixed(2) + ' KM' : Math.ceil(meters) + ' M'
}

function content() {
  const strip = (key: string) => `<div class="sr-track"><b data-bar="${key}"></b></div>`
  const action = (text: string) => `<button type="button" class="sr-primary"><strong>${text}</strong>${flag}</button>`
  return `
    <div class="sr-menu">
      <div class="sr-brand">${badge}<span>亡命车手</span><small>${bars}<b data-label="grid"></b></small></div>
      <nav class="sr-tools" aria-label="个人菜单">
        <button type="button" data-panel="records">${trophy}个人纪录</button>
        <button type="button" data-panel="settings">${sliders}设置</button>
        <button type="button" data-panel="help" aria-label="操作说明" title="操作说明">?</button>
      </nav>
      <div class="sr-storage" role="status" data-label="storage"></div>
      <section class="sr-home">
        ${homeChoices}
        <div class="sr-handling">
          <div class="sr-picker sr-difficulty" role="group" aria-label="比赛难度">
            ${Object.entries(difficulties).map(([value, name]) =>
              `<button type="button" data-difficulty="${value}">${name}</button>`).join('')}
          </div>
          <div class="sr-picker sr-steering" role="group" aria-label="转向方式">
            <button type="button" data-steering="buttons">${keys}按键</button>
            <button type="button" data-steering="stick">${stick}摇杆</button>
          </div>
        </div>
        ${action('开始比赛')}
      </section>
      ${selectionPanel}
      <div class="sr-tips">
        <div class="sr-keyboard">
          <div><kbd>W</kbd>油门 <kbd>S</kbd>刹车 <kbd>A</kbd><kbd>D</kbd>转向 <kbd>空格</kbd>氮气 / 加速</div>
          <div><kbd>J</kbd>左攻 <kbd>K</kbd>右攻 <span data-label="key-help"></span></div>
        </div>
        <div class="sr-touch"><b data-label="drive-help"></b><span data-label="touch-help"></span></div>
      </div>
      <section class="sr-result">
        <h2>${flag} <span data-label="mode"></span><b class="sr-title" data-label="title"></b></h2>
        <div class="sr-result-selection" data-label="result-selection"></div>
        <div class="sr-result-rank">
          <span class="sr-place">第 <b data-label="place"></b> 名</span>
          <span class="sr-total"><b data-label="total"></b> 分</span>
          <strong data-label="reason"></strong>
          <span class="sr-time" data-label="time"></span>
        </div>
        <div class="sr-personal" data-label="improvements"></div>
        <div class="sr-summary">
          <span>行驶距离 <b data-label="distance"></b></span>
          <span>最高通缉 <b data-label="max-stars"></b> 星</span>
          <span>平均时速 <b data-label="average"></b> km/h</span>
          <span>最高时速 <b data-label="max"></b> km/h</span>
          <span>命中 <b data-label="hits"></b> 次</span>
          <span>击倒 <b data-label="knockdowns"></b> 次</span>
          <span><span data-label="combo-label"></span> <b data-label="combo"></b> 次</span>
          <span>击倒警摩 <b data-label="patrols"></b> 次</span>
          <span>惊险超车 <b data-label="passes"></b> 次</span>
          <span>摔车 <b data-label="crashes"></b> 次</span>
        </div>
        <div class="sr-buttons">
          ${action('再来一局')}
          <button type="button" class="sr-back sr-change">更换赛道或机车</button>
          <button type="button" class="sr-back sr-return">返回首页</button>
        </div>
      </section>
      <aside class="sr-retirements" hidden><h2>退赛车手</h2><ul></ul></aside>
    </div>
    <section class="sr-instrument">
      <div class="sr-position">
        <div class="sr-rank"><b data-label="rank"></b><i>/</i><span data-label="field"></span></div>
        <div class="sr-route">
          <span>${flag} 剩余 <b data-label="remaining"></b></span>
          ${strip('route')}
        </div>
        <div class="sr-score">
          <div><b data-label="score"></b> 分 <span data-label="mileage"></span></div>
          <div class="sr-chain" hidden><span data-label="chain"></span>${strip('window')}</div>
        </div>
      </div>
      <div class="sr-condition">
        <div class="sr-clock">
          <span class="sr-stars" role="img">${star.repeat(3)}</span>
          <b data-label="elapsed"></b>
        </div>
        <div>${heart}<small>体力</small>${strip('stamina')}</div>
        <div class="sr-durability">${shield}<small data-label="durability"></small>${strip('durability')}</div>
        <div class="sr-arrest" hidden>
          <span>被捕 <b data-label="arrest"></b> · 加速脱离</span>${strip('arrest')}
        </div>
      </div>
      <div class="sr-speed">
        <div><b data-label="speed"></b><i>KM/H</i></div>
        <div class="sr-nitro">${bolt}<small>氮气</small>${strip('nitro')}</div>
        <div class="sr-item" hidden>
          ${Object.entries(items).map(([value, icon]) => `<i data-icon="${value}">${icon}</i>`).join('')}
          <span data-label="uses"></span>
          <small data-label="item"></small>
        </div>
      </div>
      <div class="sr-pass" role="status" data-label="pass"></div>
      <div class="sr-pursuit" hidden>${siren}<span data-label="police"></span></div>
      <div class="sr-indicator sr-left"><span data-label="left"></span>${arrow}</div>
      <div class="sr-indicator sr-right"><span data-label="right"></span>${arrow}</div>
      <div class="sr-notice" role="status" data-label="notice"></div>
    </section>`
}

export function createHud(root: HTMLElement, hooks: Hooks) {
  const view = document.createElement('div')
  view.className = 'sr-hud'
  view.innerHTML = content()
  root.append(view)
  const labels = new Map<string, HTMLElement>()
  const meters = new Map<string, HTMLElement>()
  view.querySelectorAll<HTMLElement>('[data-label]').forEach(el => labels.set(el.dataset.label!, el))
  view.querySelectorAll<HTMLElement>('[data-bar]').forEach(el => meters.set(el.dataset.bar!, el))
  const set = (key: string, value: string | number) => {
    const el = labels.get(key)!
    if (el.textContent !== String(value)) el.textContent = String(value)
  }
  const bar = (key: string, ratio: number) => {
    const el = meters.get(key)!
    const scale = Math.max(0, Math.min(ratio, 1)).toFixed(4)
    if (el.dataset.scale !== scale) {
      el.dataset.scale = scale
      el.style.transform = 'scaleX(' + scale + ')'
    }
  }

  const listeners = new AbortController()
  const options = {signal: listeners.signal}
  const settings = {...defaults, ...hooks.profile?.().settings}
  let temporary = false, incomplete = false, grid = 29
  function record({track, course}: Selection) {
    const endless = settings.mode === 'endless'
    const best = hooks.profile?.().best.find(b => b.mode === settings.mode &&
      b.version === (endless ? ENDLESS_VERSION : RACE_VERSION) && !b.bike &&
      b.track === track && b.difficulty === settings.difficulty && b.course === (endless ? undefined : course))
    if (endless && best?.score !== undefined) return best.score + ' 分'
    if (!endless && best?.time !== undefined) return clock(best.time)
  }
  const selection = createSelection(view, hooks.preview, listeners.signal, {confirm: change, record, testBike:hooks.testBike})
  selection.restore(settings)
  const pickers = view.querySelectorAll<HTMLButtonElement>('.sr-picker button')
  function reflectMenu() {
    const endless = settings.mode === 'endless'
    view.dataset.game = settings.mode
    for (const button of pickers) {
      const {mode, difficulty, steering} = button.dataset
      button.setAttribute('aria-pressed', String(mode === settings.mode ||
        difficulty === settings.difficulty || steering === settings.steering))
    }
    const best = record(settings)
    set('grid', endless ? '最高分 · ' + (best ?? '暂无纪录') : best ? '最佳 · ' + best : grid + ' 人竞速')
    set('drive-help', settings.automatic ? '左手转向 · 自动给油' : '按住油门，左右拖动转向')
    const hint = !settings.seenHelp ? '点按出拳或用道具，按住连续侧踢' :
      endless ? '惊险超车或击倒，5 秒内接续得分' : '点按出招，按住连踢 · 拾取闪电补氮气'
    set('key-help', hint)
    set('touch-help', !settings.seenHelp ? '左攻或右攻，' + hint : hint)
    set('storage', [incomplete ? '上局未完成，未计入成绩' : '', temporary ? '设置仅在当前页面保留' : ''].filter(Boolean).join('\n'))
  }
  function change(patch: Partial<Preferences>) {
    Object.assign(settings, patch)
    hooks.change?.(patch)
    reflectMenu()
    if (patch.mode) selection.show('home')
  }
  // 设置弹窗关闭、存储降级时只更新已确认的选项，不覆盖车库或选路的草稿。
  function refresh(status?: SaveStatus, interrupted?: boolean) {
    temporary = status?.temporary ?? temporary
    incomplete = interrupted ?? incomplete
    Object.assign(settings, hooks.profile?.().settings)
    selection.restore(settings)
    if (view.dataset.page === 'home') {
      reflectMenu()
      if (view.dataset.selection === 'home') selection.reflect()
    }
  }
  for (const button of pickers) button.addEventListener('click', () => {
    if (view.dataset.page !== 'home') return
    const {mode, difficulty, steering} = button.dataset
    if (mode) change({mode:mode as GameMode})
    else if (difficulty) change({difficulty:difficulty as Difficulty})
    else if (steering) change({steering:steering as SteeringMode})
  }, options)
  for (const page of ['settings','records','help'] as const) {
    const button = view.querySelector<HTMLButtonElement>('[data-panel=' + page + ']')!
    button.addEventListener('click', () => {
      if (page === 'help') button.focus({preventScroll:true})
      hooks.open?.(page)
    }, options)
  }
  const start = () => {
    if (view.dataset.page === 'home' || view.dataset.page === 'result')
      hooks.start(settings.difficulty, settings.steering, selection.current(), settings.mode)
  }
  view.querySelectorAll('.sr-home .sr-primary, .sr-result .sr-primary').forEach(b => b.addEventListener('click', start, options))
  let nextHome: 'home' | 'tracks' = 'home'
  view.querySelector('.sr-return')!.addEventListener('click', hooks.home, options)
  view.querySelector('.sr-change')!.addEventListener('click', () => {
    nextHome = 'tracks'
    hooks.home()
  }, options)

  let lastId = -1
  const readNotice = createNotice()
  const stars = view.querySelector<HTMLElement>('.sr-stars')!
  const loadout = view.querySelector<HTMLElement>('.sr-item')!
  const pursuit = view.querySelector<HTMLElement>('.sr-pursuit')!
  const arrest = view.querySelector<HTMLElement>('.sr-arrest')!
  const retired = view.querySelector<HTMLElement>('.sr-retirements')!
  const list = retired.querySelector('ul')!
  const chain = view.querySelector<HTMLElement>('.sr-chain')!
  function update(s: Snapshot, mobile: boolean, events: readonly RaceEvent[] = [], saved?: SaveStatus) {
    const page = s.phase === 'ready' || s.phase === 'abandoned' ? 'home' : s.phase === 'finished' ? 'result' : 'race'
    const pageChanged = page !== view.dataset.page
    const changed = pageChanged || lastId !== s.raceId
    if (changed) {
      view.dataset.page = page
      grid = s.riders.length
      lastId = s.raceId
      if (page !== 'home') {
        incomplete = false
        view.dataset.game = s.config.mode
        set('grid', s.config.mode === 'endless' ? '无尽乱斗' : grid + ' 人竞速')
      }
    }
    view.classList.toggle('sr-mobile', mobile)
    if (page === 'home') {
      if (changed) {
        reflectMenu()
        retired.hidden = true
      }
      if (pageChanged) {
        selection.show(nextHome)
        nextHome = 'home'
      }
      return
    }
    if (page === 'result') {
      if (changed && s.result) {
        const r = s.result
        const {mode, track, bike, difficulty} = s.config
        Object.assign(settings, {mode, track, bike, difficulty})
        if (s.config.mode === 'race') settings.course = s.config.course
        selection.restore(settings)
        const finished = r.reason === 'finish'
        const endless = mode === 'endless'
        view.classList.toggle('sr-failed', !finished && !endless)
        set('mode', tracks[track].name + ' · ' + difficulties[difficulty] + (endless ? ' · 无尽乱斗' : finished ? ' · 完赛' : ' · 退赛'))
        set('result-selection', s.config.mode === 'race'
          ? courses[s.config.course] + ' · ' + s.config.length / 1000 + ' KM · ' + bikes[bike].name
          : bikes[bike].name + ' · ' + clock(r.time))
        set('title', endless ? '' : raceTitle(r))
        set('total', endless ? r.score ?? s.score : '')
        set('combo-label', endless ? '最长得分连击' : '最高连击')
        set('place', r.rank ?? '')
        set('reason', finished ? '' : reasons[r.reason])
        set('time', finished ? clock(r.time) : '')
        set('distance', distance(r.distance))
        set('average', Math.round(r.time > 0 ? r.distance / r.time * 3.6 : 0))
        set('max', Math.round(r.maxSpeed * 3.6))
        set('max-stars', r.maxStars)
        set('hits', r.hits)
        set('combo', r.bestCombo)
        set('patrols', r.policeKnockdowns)
        set('knockdowns', r.knockdowns)
        set('passes', r.nearMisses)
        set('crashes', r.crashes)
        temporary = saved?.temporary ?? temporary
        set('storage', temporary ? '本次成绩仅在当前页面保留' : '')
        set('improvements', saved?.improvements.length ? '新纪录 · ' + saved.improvements.join(' / ') : '')
        list.replaceChildren()
        if (!endless) for (const {id, reason} of r.retirements) {
          if (id === PLAYER) continue
          const row = document.createElement('li')
          const name = document.createElement('b')
          name.textContent = s.riders[id].name
          row.append(name, reasons[reason])
          list.append(row)
        }
        list.scrollTop = 0
        retired.hidden = !list.childElementCount
      }
      return
    }

    const p = s.riders[PLAYER]
    const progress = p.recovery?.start.s ?? p.s
    const remaining = Math.max(0, s.config.length - progress)
    if (s.endless) {
      const {combo, multiplier, until} = s.endless
      set('score', s.score)
      set('mileage', distance(Math.floor(s.endless.distance)))
      chain.hidden = !combo
      if (combo) {
        set('chain', combo + ' 连击 ×' + multiplier)
        bar('window', (until - s.time) / 5)
      }
    } else {
      set('rank', p.rank)
      set('field', s.riders.length)
      set('remaining', distance(remaining))
      bar('route', progress / s.config.length)
    }
    set('elapsed', clock(s.time))
    set('speed', Math.max(0, Math.round(p.speed * 3.6)))
    bar('stamina', p.stamina / 100)
    bar('durability', p.durability / 100)
    bar('nitro', p.nitro / 100)
    view.classList.toggle('sr-boost', p.boosting)
    view.classList.toggle('sr-low', p.stamina < 30)
    view.classList.toggle('sr-damaged', p.durability <= 25)
    set('durability', p.durability <= 25 ? '耐久低' : '耐久')

    const police = s.pursuit
    if (stars.dataset.count !== String(police.stars)) {
      stars.dataset.count = String(police.stars)
      stars.setAttribute('aria-label', '通缉 ' + police.stars + ' 星')
      Array.from(stars.children).forEach((star, i) => star.classList.toggle('sr-lit', i < police.stars))
    }
    const status = pursuitStatus(s)
    pursuit.hidden = !status
    if (status) {
      pursuit.classList.toggle('sr-left', status.side === 'left')
      pursuit.classList.toggle('sr-right', status.side === 'right')
      set('police', status.text)
    }
    arrest.hidden = !police.arrest
    if (police.arrest) {
      set('arrest', Math.floor(police.arrest * 100) + '%')
      bar('arrest', police.arrest)
    }
    loadout.hidden = !p.item
    if (p.item && loadout.dataset.item !== p.item) {
      loadout.dataset.item = p.item
      set('item', itemNames[p.item])
    }
    if (p.item) set('uses', '×' + p.uses)

    for (const side of ['left', 'right'] as const) {
      const left = side === 'left'
      const threat = incoming(s, side)
      const warning = !!threat
      const available = p.targets[side] !== null
      const matched = mobile && !warning && available && p.targets[side] === s.duel.target
      const show = s.phase === 'racing' && !p.recovery && (warning || available)
      const el = labels.get(side)!.parentElement!
      el.classList.toggle('sr-visible', show)
      el.classList.toggle('sr-warning', warning)
      el.classList.toggle('sr-matched', matched)
      if (show) {
        const name = left ? '左' : '右'
        const key = left ? 'J' : 'K'
        const attack = (mobile ? '' : key + '  ') + name + '攻' + (matched ? ' · 跟速' : '')
        set(side, warning ? name + '侧' + threat : attack)
      }
    }
    const notice = readNotice(s, remaining, events)
    view.classList.toggle('sr-sprint', notice.sprint)
    view.classList.toggle('sr-countdown', notice.countdown)
    set('notice', notice.text)
    set('pass', notice.pass)
  }
  return {
    update, refresh,
    dispose() {
      listeners.abort()
      view.remove()
    }
  }
}
