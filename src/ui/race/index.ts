import { PLAYER, type Difficulty, type RaceEvent, type Snapshot, type SteeringMode, type Selection } from '../../core/types'
import { incoming, pursuitStatus, raceTitle } from './summary'
import { createNotice, itemNames } from './notice'
import { arrow, badge, bars, bolt, flag, heart, items, keys, shield, siren, star, stick } from './art'
import { bikes, courses, tracks } from '../../config/catalog'
import './race.css'
import { createSelection, homeChoices, selectionPanel, type Preview } from './selection'

type Hooks = {
  start: (difficulty: Difficulty, steering?: SteeringMode, choice?: Selection) => void
  home: () => void
  preview?: Preview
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
  const action = (text: string) => `<button type="button" class="sr-primary"><strong>${text}</strong>${arrow}</button>`
  return `
    <div class="sr-menu">
      <div class="sr-brand">${badge}<span>公路摩托竞速</span><small>${bars}<b data-label="grid"></b> 人竞速</small></div>
      <section class="sr-home">
        ${homeChoices}
        <div class="sr-picker sr-difficulty" role="group" aria-label="比赛难度">
          ${Object.entries(difficulties).map(([value, name]) =>
            `<button type="button" data-difficulty="${value}">${name}</button>`).join('')}
        </div>
        <div class="sr-picker sr-steering" role="group" aria-label="转向方式">
          <button type="button" data-steering="buttons">${keys}按键</button>
          <button type="button" data-steering="stick">${stick}摇杆</button>
        </div>
        ${action('开始比赛')}
      </section>
      ${selectionPanel}
      <div class="sr-tips">
        <div class="sr-keyboard">
          <div><kbd>W</kbd>油门 <kbd>S</kbd>刹车 <kbd>A</kbd><kbd>D</kbd>转向 <kbd>空格</kbd>氮气 / 加速</div>
          <div><kbd>J</kbd>左攻 <kbd>K</kbd>右攻 <span>点按出招，按住连踢 · 拾取闪电补氮气</span></div>
        </div>
        <div class="sr-touch">自动给油，按氮气或加速脱离缠斗<span>点按出招，按住连踢 · 拾取闪电补氮气</span></div>
      </div>
      <section class="sr-result">
        <h2>${flag} <span data-label="mode"></span><b class="sr-title" data-label="title"></b></h2>
        <div class="sr-result-selection" data-label="result-selection"></div>
        <div class="sr-result-rank">
          <span class="sr-place">第 <b data-label="place"></b> 名</span>
          <strong data-label="reason"></strong>
          <span class="sr-time" data-label="time"></span>
        </div>
        <div class="sr-summary">
          <span>行驶距离 <b data-label="distance"></b></span>
          <span>最高通缉 <b data-label="max-stars"></b> 星</span>
          <span>平均时速 <b data-label="average"></b> km/h</span>
          <span>最高时速 <b data-label="max"></b> km/h</span>
          <span>命中 <b data-label="hits"></b> 次</span>
          <span>击倒 <b data-label="knockdowns"></b> 次</span>
          <span>最高连击 <b data-label="combo"></b> 次</span>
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
  const selection = createSelection(view, hooks.preview, listeners.signal)
  let selected: Difficulty = 'standard'
  const choices = view.querySelectorAll<HTMLButtonElement>('[data-difficulty]')
  function choose(level: Difficulty) {
    selected = level
    choices.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.difficulty === level)))
  }
  choose(selected)
  choices.forEach(button => button.addEventListener('click', () => {
    if (view.dataset.page === 'home') choose(button.dataset.difficulty as Difficulty)
  }, options))
  let steering: SteeringMode = 'buttons'
  const modes = view.querySelectorAll<HTMLButtonElement>('[data-steering]')
  function steer(mode: SteeringMode) {
    steering = mode
    modes.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.steering === mode)))
  }
  steer(steering)
  modes.forEach(button => button.addEventListener('click', () => {
    if (view.dataset.page === 'home') steer(button.dataset.steering as SteeringMode)
  }, options))
  const start = () => {
    if (view.dataset.page === 'home' || view.dataset.page === 'result') hooks.start(selected, steering, selection.current())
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
  function update(s: Snapshot, mobile: boolean, events: readonly RaceEvent[] = []) {
    const page = s.phase === 'ready' || s.phase === 'abandoned' ? 'home' : s.phase === 'finished' ? 'result' : 'race'
    const pageChanged = page !== view.dataset.page
    const changed = pageChanged || lastId !== s.raceId
    if (changed) {
      view.dataset.page = page
      lastId = s.raceId
    }
    view.classList.toggle('sr-mobile', mobile)
    if (page === 'home') {
      if (pageChanged) {
        selection.show(nextHome)
        nextHome = 'home'
      }
      if (changed) {
        set('grid', s.riders.length)
        retired.hidden = true
      }
      return
    }
    if (page === 'result') {
      if (changed && s.result) {
        const r = s.result
        choose(s.config.difficulty)
        const finished = r.reason === 'finish'
        view.classList.toggle('sr-failed', !finished)
        if(s.config.mode!=='race') return
        selection.restore(s.config)
        set('mode', tracks[s.config.track].name + ' · ' + difficulties[selected] + (finished ? ' · 完赛' : ' · 退赛'))
        set('result-selection', courses[s.config.course] + ' · ' + s.config.length / 1000 + ' KM · ' + bikes[s.config.bike].name)
        set('title', raceTitle(r))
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
        list.replaceChildren()
        for (const {id, reason} of r.retirements) {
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
    set('rank', p.rank)
    set('field', s.riders.length)
    set('remaining', distance(remaining))
    set('elapsed', clock(s.time))
    set('speed', Math.max(0, Math.round(p.speed * 3.6)))
    bar('route', progress / s.config.length)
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
    update,
    dispose() {
      listeners.abort()
      view.remove()
    }
  }
}
