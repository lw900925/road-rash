import { PLAYER, type Side, type Snapshot } from '../../core/types'
import { createNotice } from './notice'
import { arrow, badge, bars, bike, bolt, flag, heart, title } from './art'
import './race.css'

type Hooks = { start: () => void; home: () => void }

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
      <div class="sr-brand">${badge}<span>公路摩托竞速</span></div>
      <section class="sr-home">
        <div class="sr-headline">
          <h1 aria-label="夕阳公路">${title}</h1>
          <div class="sr-english" aria-hidden="true">SUNSET HIGHWAY</div>
        </div>
        <div class="sr-spec">
          <span>${flag}<b data-label="length"></b></span>
          <span>${bike}烈焰街车</span>
          <span>${bars}标准难度</span>
        </div>
        ${action('开始比赛')}
      </section>
      <div class="sr-tips">
        <div class="sr-keyboard">
          <div><kbd>W</kbd>油门 <kbd>S</kbd>刹车 <kbd>A</kbd><kbd>D</kbd>转向 <kbd>空格</kbd>氮气</div>
          <div><kbd>J</kbd>左攻 <kbd>K</kbd>右攻 <span>点按出拳，按住连踢</span></div>
        </div>
        <div class="sr-touch">左手滑动摇杆，或点按、按住箭头转向<br>默认自动油门，右手点按出拳、按住连踢</div>
      </div>
      <section class="sr-result">
        <h2>${flag} 夕阳公路 · 完赛</h2>
        <div class="sr-result-rank">第 <b data-label="place"></b> 名 <span data-label="time"></span></div>
        <div class="sr-summary">
          <span>平均时速 <b data-label="average"></b> km/h</span>
          <span>最高时速 <b data-label="max"></b> km/h</span>
          <span>命中 <b data-label="hits"></b> 次</span>
          <span>摔车 <b data-label="crashes"></b> 次</span>
        </div>
        <div class="sr-buttons">${action('再来一局')}<button type="button" class="sr-back">返回首页</button></div>
      </section>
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
        <b data-label="elapsed"></b>
        <div>${heart}<small>体力</small>${strip('stamina')}</div>
      </div>
      <div class="sr-speed">
        <div><b data-label="speed"></b><i>KM/H</i></div>
        <div class="sr-nitro">${bolt}<small>氮气</small>${strip('nitro')}</div>
      </div>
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
  const start = () => {
    if (view.dataset.page === 'home' || view.dataset.page === 'result') hooks.start()
  }
  view.querySelectorAll('.sr-primary').forEach(b => b.addEventListener('click', start, options))
  view.querySelector('.sr-back')!.addEventListener('click', hooks.home, options)

  let lastId = -1
  const readNotice = createNotice()
  function update(s: Snapshot, mobile: boolean) {
    const page = s.phase === 'ready' || s.phase === 'abandoned' ? 'home' : s.phase === 'finished' ? 'result' : 'race'
    const changed = page !== view.dataset.page || lastId !== s.raceId
    if (changed) {
      view.dataset.page = page
      lastId = s.raceId
    }
    view.classList.toggle('sr-mobile', mobile)
    if (page === 'home') {
      if (changed) set('length', s.config.length / 1000 + ' KM')
      return
    }
    if (page === 'result') {
      if (changed && s.result) {
        const r = s.result
        set('place', r.rank ?? '—')
        set('time', clock(r.time))
        set('average', Math.round(r.time > 0 ? r.distance / r.time * 3.6 : 0))
        set('max', Math.round(r.maxSpeed * 3.6))
        set('hits', r.hits)
        set('crashes', r.crashes)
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
    bar('nitro', p.nitro / 100)
    view.classList.toggle('sr-boost', p.boosting)
    view.classList.toggle('sr-low', p.stamina < 30)

    for (const side of ['left', 'right'] as Side[]) {
      const left = side === 'left'
      const warning = p.warning === side
      const available = p.targets[side] !== null
      const show = s.phase === 'racing' && !p.recovery && (warning || available)
      const el = labels.get(side)!.parentElement!
      el.classList.toggle('sr-visible', show)
      el.classList.toggle('sr-warning', warning)
      if (show) {
        const name = left ? '左' : '右'
        const key = left ? 'J' : 'K'
        set(side, warning ? name + '侧来袭' : (mobile ? '' : key + '  ') + name + '攻')
      }
    }
    const notice = readNotice(s, remaining)
    view.classList.toggle('sr-sprint', notice.sprint)
    view.classList.toggle('sr-countdown', notice.countdown)
    set('notice', notice.text)
  }
  return {
    update,
    dispose() {
      listeners.abort()
      view.remove()
    }
  }
}
