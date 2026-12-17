import { bikes, courses, courseLength, DEFAULT_SELECTION, tracks } from '../../config/catalog'
import type { BikeId, Course, Selection, TrackId } from '../../core/types'
import { bike, flag, infinity, title, trophy } from './art'
import './selection.css'

type Page = 'home' | 'tracks' | 'garage'
export type Preview = (choice: Selection, page: Page, angle: number) => void
const trackIds = Object.keys(tracks) as TrackId[]
const bikeIds = Object.keys(bikes) as BikeId[]
const courseIds = Object.keys(courses) as Course[]
const ratingNames = ['极速', '加速', '操控', '耐撞', '氮气']
const chevron = '<svg viewBox="0 0 10 16" aria-hidden="true"><path d="m2 2 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.5"/></svg>'
const close = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 3l14 14M3 17 17 3" stroke="currentColor" stroke-width="2.2"/></svg>'

// 路线缩略图使用独立的风景剪影。右侧始终留给真实场景。
const scenery: Record<TrackId, string> = {
  sunset: `<circle cx="147" cy="32" r="23" fill="#ffe998"/>
    <path fill="#cc5538" d="M0 41 58 28 98 39 124 31 138 37 169 34 200 24V80H0Z"/>
    <path fill="#773344" d="M0 31 30 24 38 39 81 48 114 40 141 46 164 42 169 20 187 18 193 39 200 39V80H0Z"/>
    <path fill="#422436" d="M128 64V34h5v14q5 0 5-5v-3h4v6q0 7-9 7v11ZM129 49q-8 0-8-6v-6h4v4q0 4 4 4Z"/>`,
  neon: `<path fill="#493377" d="M0 33H102V18h14v22h39V12h13v22h32v46H0Z"/>
    <path fill="#21183e" d="M0 56h114V30h11V16h13v34h8V27h9v24h11V21h7v-8h11v30h16v37H0Z"/>
    <path stroke="#5ff4fc" stroke-width="2" d="M114 33h11v13m24-17v17m31-29h-6v18"/>
    <path stroke="#ff56bc" stroke-width="2" d="M116 48h66m-54-27h7m-7 6h7m31-2v18m24-11v29"/>
    <path stroke="#6cf9fc" d="M151 55h34m-60 4h42m5 4h6"/>`,
  highland: `<path fill="#fcc68b" d="m0 38 78-30 38 26 20-16 35 25 19-9 10 7v39H0Z"/>
    <path fill="#a44635" d="m0 54 106-8 24-31 13-2 9 3 6 18 8 6 3 9 31-20v51H0Z"/>
    <path fill="#ee8347" d="m127 38 4-22 12-3-9 7-2 18Zm11-4 5-14 2 15Zm17 8-6-27 7 17 6 11Z"/>
    <path fill="#153c3b" d="M0 65h117l9-27 10 27h16l12-36 13 36h2l8-25 9 25h4v15H0Z"/>`,
  snow: `<path fill="#dbf3ff" d="m0 54 74-28 21 11 21-15 13 8 26-25 25 24 16-7 4 2v56H0Z"/>
    <path fill="#6c91bd" d="M93 60l24-27 8 4 15-13 3 4 12-23-2 16 8 12 1-6 16 13 19-9 3 5v44H90Z"/>
    <path fill="#2e587c" d="m100 76 24-23 3-6 12 5 8-11 3 7 6-11 10 13 14-3 20-9v42H100Z"/>
    <path stroke="#f4fcff" stroke-width="2" d="M108 14h2m36 29h3m34-29h2m5 25h2m-67-13h2m40-9h2"/>`
}
const artwork = (id: TrackId) => `<svg viewBox="0 0 200 80" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">${scenery[id]}</svg>`
export const homeChoices = `
  <div class="sr-headline">
    <h1></h1><div class="sr-english" aria-hidden="true"></div>
  </div>
  <div class="sr-picker sr-modes" role="group" aria-label="比赛模式">
    <button type="button" data-mode="race">${flag}经典竞速</button>
    <button type="button" data-mode="endless">${infinity}无尽乱斗</button>
  </div>
  <div class="sr-spec">
    <button type="button" data-open="tracks" aria-label="选择赛道">${flag}<span>选路<b></b></span></button>
    <button type="button" data-open="garage" aria-label="选择机车">${bike}<span>车库<b></b></span></button>
  </div>`

export const selectionPanel = `
  <section class="sr-select" aria-label="赛前选择">
    <div class="sr-options">
      <nav aria-label="赛前选择">
        <button type="button" data-open="tracks">${flag}赛道</button>
        <button type="button" data-open="garage">${bike}车库</button>
        <button type="button" class="sr-cancel" aria-label="取消选择">${close}</button>
      </nav>
      <div class="sr-track-panel">
        <div class="sr-landscapes" role="group" aria-label="赛道选择">
          ${trackIds.map(id => `<button type="button" data-track="${id}">${artwork(id)}<strong>${tracks[id].name}</strong></button>`).join('')}
        </div>
        <div class="sr-courses" role="group" aria-label="赛程">
          ${courseIds.map(id => `<button type="button" data-course="${id}" aria-label="${courses[id]}">${courses[id]}<strong></strong></button>`).join('')}
        </div>
        <div class="sr-personal-best">${trophy}<span></span><b></b></div>
      </div>
      <div class="sr-bike-panel">
        <div class="sr-bikes" role="group" aria-label="机车选择">
          ${bikeIds.map(id => `<button type="button" data-bike="${id}" aria-label="${bikes[id].name}" style="--paint:#${bikes[id].color.toString(16).padStart(6, '0')}">${bikes[id].name}</button>`).join('')}
        </div>
        <div class="sr-ratings">
          ${ratingNames.map(label => `<div><span>${label}</span><i><b></b></i><strong></strong></div>`).join('')}
        </div>
      </div>
      <div class="sr-accept-row">
        <button type="button" class="sr-primary sr-accept"><strong>确认选择</strong>${flag}</button>
        <span class="sr-duration"></span>
      </div>
    </div>
    <div class="sr-spin" tabindex="0" role="slider" aria-label="旋转机车" aria-valuemin="0" aria-valuemax="359">
      <span><i>${chevron}</i>拖动旋转${chevron}</span>
    </div>
    <div class="sr-route-note" aria-live="polite">
      <strong></strong><span></span><b></b><small></small>
      <div class="sr-rules">
        <div>每 100 米 <em>+10</em>　惊险超车 <em>+20</em></div>
        <div>击倒车手 <em>+50</em>　击倒警摩 <em>+80</em></div>
        <div>惊险超车或击倒，5 秒内连击</div>
        <div>每次加 0.25 倍，最高 ×2</div>
        <div>车辆损坏或被捕时结算</div>
      </div>
    </div>
    <div class="sr-bike-note" aria-live="polite"><strong></strong><span></span></div>
  </section>`

// 延续夕阳公路的斜切字标，其他主题换用同样的底线与速度线。
function wordmark(id: TrackId) {
  if (id === 'sunset') return title
  return `<svg viewBox="0 0 482 119" aria-hidden="true" class="sr-wordmark">
    <path fill="var(--track-color)" d="M4 67H44L42 72H1ZM12 80H40L37 84H9ZM0 92H24L22 95H0ZM447 11H481L477 16H444ZM449 25H470L467 28H448ZM10 111L432 107L428 112L6 118Z"/>
    <g transform="translate(42 0) skewX(-12)" font-size="100" font-weight="1000" stroke-width="3">
      <text y="96" textLength="410" lengthAdjust="spacingAndGlyphs" fill="var(--track-color)" stroke="var(--track-color)">${tracks[id].name}</text>
      <text y="88" textLength="410" lengthAdjust="spacingAndGlyphs" fill="#fff7e4" stroke="#fff7e4">${tracks[id].name}</text>
    </g></svg>`
}

export function createSelection(view: HTMLElement, preview: Preview | undefined, signal: AbortSignal,
  optionsFor: {confirm: (choice: Selection) => void; record: (track: TrackId) => string}) {
  const get = (name: string) => view.querySelector<HTMLElement>(name)!
  const options = { signal }
  const panel = get('.sr-select')
  const spin = get('.sr-spin')
  let confirmed: Selection = {...DEFAULT_SELECTION}
  let draft: Selection = {...confirmed}
  let page: Page = 'home', angle = 0
  let pointer: {id: number; x: number; angle: number} | undefined

  function reflect() {
    const { track, course, bike } = confirmed
    const heading = get('.sr-headline h1')
    heading.innerHTML = wordmark(track)
    heading.setAttribute('aria-label', tracks[track].name)
    get('.sr-english').textContent = tracks[track].english
    get('[data-open=tracks] b').textContent = view.dataset.game === 'endless' ? '无固定终点' :
      courses[course] + ' ' + courseLength(track, course) / 1000 + ' KM'
    get('[data-open=garage] b').textContent = bikes[bike].name
  }
  function render() {
    const { track, course, bike } = draft
    const road = tracks[track], model = bikes[bike]
    view.dataset.selection = page
    view.dataset.theme = track
    if (page === 'home') reflect()
    else {
      for (const button of panel.querySelectorAll<HTMLButtonElement>('button[data-open]'))
        button.setAttribute('aria-pressed', String(button.dataset.open === page))
      for (const key of ['track', 'course', 'bike'] as const) {
        for (const button of panel.querySelectorAll<HTMLButtonElement>('[data-' + key + ']')) {
          button.setAttribute('aria-pressed', String(button.dataset[key] === draft[key]))
          if (key === 'course') button.querySelector('strong')!.textContent =
            courseLength(track, button.dataset.course as Course) / 1000 + ' KM'
        }
      }
      const endless = view.dataset.game === 'endless'
      const km = courseLength(track, course) / 1000
      // 按设计参考均速 135～155 km/h 估算，极速体验也保留一分钟的区间。
      const to = Math.ceil(km * 60 / 135)
      const from = Math.min(to - 1, Math.round(km * 60 / 155))
      get('.sr-duration').textContent = page !== 'tracks' ? '' : endless ? '无固定终点' : '预计 ' + from + '～' + to + ' 分钟'
      if (endless) {
        get('.sr-personal-best span').textContent = road.name + ' · 个人最高分'
        get('.sr-personal-best b').textContent = optionsFor.record(track)
      }
      get('.sr-route-note strong').textContent = road.landmarks
      get('.sr-route-note span').textContent = road.feature
      get('.sr-route-note b').textContent = '推荐机车 · ' + bikes[road.recommend].name
      get('.sr-route-note small').textContent = endless ? '约每 8 公里一把扳手 · 最多 +25' :
        course === 'long' ? '两处扳手 · 每次耐久最多 +25' : ''
      get('.sr-bike-note strong').textContent = model.name
      get('.sr-bike-note span').textContent = model.note
      get('.sr-ratings').querySelectorAll('div').forEach((row, i) => {
        row.querySelector('b')!.style.width = model.ratings[i] + '%'
        row.querySelector('strong')!.textContent = String(model.ratings[i])
      })
    }
    preview?.({...draft}, page, angle)
  }
  function stop() {
    const id = pointer?.id
    pointer = undefined
    if (id !== undefined && spin.hasPointerCapture(id)) spin.releasePointerCapture(id)
  }
  function show(next: Page) {
    stop()
    if (next === 'home' || page === 'home') draft = {...confirmed}
    page = next
    angle = 0
    spin.setAttribute('aria-valuenow', '0')
    render()
  }
  function closePanel(accept: boolean) {
    const old = page
    if (accept) {
      confirmed = {...draft}
      optionsFor.confirm({...confirmed})
    }
    show('home')
    get('.sr-home [data-open=' + old + ']').focus({preventScroll:true})
  }
  for (const button of view.querySelectorAll<HTMLButtonElement>('[data-open]')) {
    button.addEventListener('click', () => {
      if (view.dataset.page !== 'home') return
      show(button.dataset.open as Page)
    }, options)
  }
  for (const key of ['track','bike','course'] as const) {
    for (const button of panel.querySelectorAll<HTMLButtonElement>('[data-' + key + ']')) {
      button.addEventListener('click', () => {
        draft = {...draft, [key]:button.dataset[key]}
        render()
      }, options)
    }
  }
  get('.sr-accept').addEventListener('click', () => closePanel(true), options)
  get('.sr-cancel').addEventListener('click', () => closePanel(false), options)
  window.addEventListener('keydown', e => {
    if (view.dataset.page === 'home' && page !== 'home' && e.key === 'Escape' && !e.repeat) {
      e.preventDefault()
      closePanel(false)
    }
  }, options)

  function rotate(radians: number) {
    angle = radians % (2 * Math.PI)
    spin.setAttribute('aria-valuenow', String((Math.round(angle * 180 / Math.PI) + 360) % 360))
    preview?.({...draft}, page, angle)
  }
  spin.addEventListener('pointerdown', e => {
    if (pointer || e.button !== 0 || !e.isPrimary) return
    pointer = {id:e.pointerId, x:e.clientX, angle}
    spin.setPointerCapture(e.pointerId)
  }, options)
  spin.addEventListener('pointermove', e => {
    if (pointer?.id === e.pointerId)
      rotate(pointer.angle + (e.clientX - pointer.x) * 2 * Math.PI / spin.clientWidth)
  }, options)
  spin.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home') {
      e.preventDefault()
      rotate(e.key === 'Home' ? 0 : angle + (e.key === 'ArrowRight' ? 1 : -1) * Math.PI / 12)
    }
  }, options)
  for (const event of ['pointerup','pointercancel','lostpointercapture'] as const)
    spin.addEventListener(event, e => { if (pointer?.id === e.pointerId) stop() }, options)
  for (const event of ['blur','resize','pagehide']) window.addEventListener(event, stop, options)
  document.addEventListener('visibilitychange', stop, options)
  signal.addEventListener('abort', stop, {once:true})

  return {
    show,
    reflect,
    current: () => ({...confirmed}),
    restore({track, course, bike}: Selection) {
      confirmed = {track, course, bike}
    }
  }
}
