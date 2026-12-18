import type { Preferences, Profile } from '../../platform/profile'
import { surfaceNow } from '../../platform/play-surface'
import { drawHelp } from './help'
import { drawRecords } from './records'
import { drawSettings } from './settings'
import './profile.css'

export type Page = 'settings' | 'records' | 'help'
interface Hooks {
  read(): Profile
  change(patch: Partial<Preferences>): void
  close(): void
  temporary(): boolean
}

const headings = {settings: '游戏设置', records: '个人纪录', help: '操作说明'}
const categories = {
  settings: ['操作', '画面', '声音'],
  records: ['经典竞速', '无尽乱斗', '最近比赛'],
  help: ['电脑', '手机和平板']
}
const icons = {
  settings: [
    'M3 9h7m-3-4v8m8-5h.1m3 4h.1M7 15l-2 3a2 2 0 0 1-4-1L3 7c.4-2 2-3 4-3h10c2 0 3.5 1 4 3l2 10a2 2 0 0 1-4 1l-2-3Z',
    'M2 4h20v14H2zM8 21h8M12 18v3M2 14l6-6 6 7 3-4 5 5',
    'M3 9h4l5-5v16l-5-5H3ZM16 8q4 4 0 8M19 5q7 7 0 14'
  ],
  records: [
    'M4 22V3q4-2 8 0t8 0v12q-4 2-8 0t-8 0M4 9q4-2 8 0t8 0M12 3v12',
    'M12 12C6 2 1 6 1 12s6 9 11 0 11-6 11 0-5 10-11 0Z',
    'M3 11a9 9 0 1 1 2 7M2 5l1 6 6-1M12 7v5l3 2'
  ],
  help: [
    'M2 4h20v14H2zM8 21h8M12 18v3',
    'M7 2h10v20H7zM11 18h2'
  ]
}

/** 模态对话框让背景控件暂时失效。关闭时通知菜单或暂停页，始终由玩家另行恢复。 */
export function createPanels(root: HTMLElement, hooks: Hooks) {
  const dialog = document.createElement('dialog')
  dialog.className = 'rp-panel'
  dialog.setAttribute('aria-labelledby', 'rp-heading')
  dialog.innerHTML = `
    <header>
      <h2 id="rp-heading"></h2>
      <span class="rp-status" role="status"></span>
      <button type="button" class="rp-close" autofocus>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M5 19L19 5"/></svg>
      </button>
    </header>
    <div class="rp-body">
      <nav></nav>
      <section class="rp-list" tabindex="0"></section>
    </div>`
  root.append(dialog)
  const heading = dialog.querySelector('h2')!
  const close = dialog.querySelector<HTMLButtonElement>('.rp-close')!
  const status = dialog.querySelector<HTMLElement>('.rp-status')!
  const nav = dialog.querySelector('nav')!
  const list = dialog.querySelector<HTMLElement>('.rp-list')!

  let current: Page | undefined
  function hide() {
    if (dialog.open) dialog.close()
    current = undefined
    list.replaceChildren()
    nav.replaceChildren()
  }
  function dismiss() {
    if (!dialog.open) return
    hide()
    hooks.close()
  }
  close.onclick = dismiss
  dialog.oncancel = event => {
    event.preventDefault()
    dismiss()
  }
  // 输入层绑定了方向键、空格和 Esc。焦点在面板里时让滑杆、按钮优先处理。
  dialog.onkeydown = event => {
    event.stopPropagation()
    if (event.key === 'Escape') {
      event.preventDefault()
      if (!event.repeat) dismiss()
    }
  }

  function open(page: Page) {
    current = page
    heading.textContent = headings[page]
    close.setAttribute('aria-label', page === 'settings' ? '关闭设置' : '关闭' + headings[page])
    nav.setAttribute('aria-label', headings[page] + '分类')
    dialog.dataset.page = page
    const profile = hooks.read()
    function showStatus() {
      const temporary = hooks.temporary()
      status.classList.toggle('rp-warning', temporary)
      const totals = '累计 ' + profile.count + ' 场 · ' + (profile.distance / 1000).toFixed(2) + ' km'
      const message = page === 'settings'
        ? temporary ? '设置仅在当前页面保留' : '更改自动保存到本机'
        : temporary ? totals + '\n本次成绩仅在当前页面保留' : totals
      if (status.textContent !== message) status.textContent = message
    }
    if (page === 'help') status.textContent = ''
    else showStatus()
    function select(index: number) {
      Array.from(nav.children).forEach((item, i) => item.setAttribute('aria-pressed', String(index === i)))
      list.setAttribute('aria-label', categories[page][index])
      list.replaceChildren()
      if (page === 'settings') {
        drawSettings(list, hooks.read().settings, index, patch => {
          hooks.change(patch)
          showStatus()
        })
      } else if (page === 'help') {
        drawHelp(list, hooks.read().settings, index === 1)
      } else {
        drawRecords(list, profile, index)
      }
      list.scrollTop = 0
    }
    nav.replaceChildren(...categories[page].map((label, index) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[page][index]}"/></svg>`
      button.append(label)
      button.onclick = () => select(index)
      return button
    }))
    select(page === 'help' ? Number(surfaceNow().mobile) : Number(page === 'records' && profile.settings.mode === 'endless'))
    if (!dialog.open) dialog.showModal()
  }
  return {open, hide, page: () => current, dispose() { hide(); dialog.remove() }}
}
