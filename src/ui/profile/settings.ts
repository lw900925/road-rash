import type { Preferences } from '../../platform/profile'

export function drawSettings(list: HTMLElement, settings: Preferences, index: number,
    change: (patch: Partial<Preferences>) => void) {
  const rows = document.createElement('div')
  rows.className = 'rp-settings'
  list.append(rows)

  function row(name: string, hint: string) {
    const item = document.createElement('div')
    const label = document.createElement('strong')
    const note = document.createElement('small')
    label.textContent = name
    note.textContent = hint
    label.append(note)
    item.append(label)
    rows.append(item)
    return item
  }
  function toggle(key: 'automatic' | 'dynamicFov' | 'shake' | 'lowFlash' | 'muted' | 'music' | 'effects', name: string, hint: string) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'rp-toggle'
    button.setAttribute('role', 'switch')
    button.setAttribute('aria-label', name)
    function set(value: boolean) {
      button.setAttribute('aria-checked', String(value))
      button.textContent = value ? '开' : '关'
    }
    set(settings[key])
    button.onclick = () => {
      const value = button.getAttribute('aria-checked') !== 'true'
      set(value)
      change({[key]:value})
    }
    row(name, hint).append(button)
  }
  function choose<K extends 'steering' | 'quality'>(key: K, name: string, hint: string, options: Record<Preferences[K], string>) {
    const group = document.createElement('div')
    group.className = 'rp-options'
    group.setAttribute('role', 'group')
    group.setAttribute('aria-label', name)
    for (const value of Object.keys(options) as Preferences[K][]) {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = options[value]
      button.setAttribute('aria-pressed', String(settings[key] === value))
      button.onclick = () => {
        if (button.getAttribute('aria-pressed') === 'true') return
        Array.from(group.children).forEach(el => el.setAttribute('aria-pressed', String(el === button)))
        change({[key]:value})
      }
      group.append(button)
    }
    row(name, hint).append(group)
  }
  function slider(key: 'size' | 'opacity' | 'volume', name: string, hint: string, min: number, max: number) {
    const group = document.createElement('div')
    group.className = 'rp-slider'
    const input = document.createElement('input')
    input.type = 'range'
    input.min = String(min)
    input.max = String(max)
    input.step = '1'
    input.value = String(settings[key])
    input.setAttribute('aria-label', name)
    const amount = document.createElement('b')
    function display() {
      amount.textContent = input.value + '%'
      input.setAttribute('aria-valuetext', amount.textContent)
      input.style.setProperty('--fill', (input.valueAsNumber - min) / (max - min) * 100 + '%')
    }
    display()
    input.oninput = () => {
      display()
      change({[key]:input.valueAsNumber})
    }
    group.append(input, amount)
    row(name, hint).append(group)
  }
  if (index === 0) {
    choose('steering', '触屏转向', '用左手控制行驶方向', {buttons:'按键', stick:'摇杆'})
    toggle('automatic', '自动油门', '仅触屏生效，刹车优先')
    slider('size', '按钮大小', '调整触屏驾驶按键', 80, 120)
    slider('opacity', '按钮透明度', '数值越低，按键越透明', 35, 100)
  } else if (index === 1) {
    choose('quality', '画质', '自动按设备选档并可随帧率调整', {auto:'自动',light:'轻量',balanced:'均衡',full:'高画质'})
    toggle('dynamicFov', '动态视野', '加速时拓宽视野')
    toggle('shake', '震屏', '严重事故时短暂晃动镜头')
    toggle('lowFlash', '低闪烁', '减少警灯和特效闪烁')
  } else {
    toggle('muted', '静音', '关闭全部游戏声音，保留音量设置')
    toggle('music', '音乐', '首页与比赛配乐')
    toggle('effects', '音效', '引擎、动作、警笛和环境声')
    slider('volume', '音量', '调整整体音量，不改变静音开关', 0, 100)
  }
}
