import type { Control } from '../../input/timeline'
import type { SteeringMode } from '../../core/types'
import { HOLD_MS, KICK_INTERVAL_MS } from '../../input/timeline'
import { canResume, type PauseReason, type Surface } from '../../platform/play-surface'
import './controls.css'

const icon=(paths:string)=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+paths+'</svg>'
const pauseIcon=icon('<path d="M7 4v16M17 4v16" stroke-width="4"/>')
const playIcon=icon('<path d="M6 4v16l14-8z" fill="currentColor"/>')
const leftIcon=icon('<path d="M20 12H5m7-7-7 7 7 7"/>')
const rightIcon=icon('<path d="M4 12h15m-7-7 7 7-7 7"/>')
const brakeIcon=icon('<circle cx="12" cy="12" r="7"/><path d="M4 5a11 11 0 0 0 0 14M20 5a11 11 0 0 1 0 14M9 12h6"/>')
const nitroIcon=icon('<path d="M4 14l8-8 8 8M4 21l8-8 8 8" stroke-width="3"/>')
const rotateIcon=icon('<rect x="7" y="2" width="10" height="20" rx="2" transform="rotate(45 12 12)"/><path d="M3 10V4h6M21 14v6h-6"/>')

function pad(control:Control,label:string,drawing:string) {
  return '<button type="button" tabindex="-1" data-control="'+control+'">'+drawing+'<span>'+label+'</span></button>'
}

interface ViewState {
  active:boolean
  paused:boolean
  surface:Surface
  reason:PauseReason
  muted:boolean
  automatic:boolean
  steering?:SteeringMode
  hasNitro?:boolean
  confirming:boolean
  panelOpen?:boolean
  driveable:boolean
}

export function createView(root:HTMLElement) {
  const layer=document.createElement('div')
  layer.className='ride-controls'
  layer.style.setProperty('--hold-time',HOLD_MS+'ms')
  layer.style.setProperty('--kick-interval',KICK_INTERVAL_MS+'ms')
  layer.innerHTML=`
    <div class="ride-controls__pads">
      <div class="ride-controls__steer">
        <div class="ride-controls__directions" role="group" aria-label="转向">
          <button data-control="steerLeft" aria-label="左转" type="button" tabindex="-1">${leftIcon}</button>
          <button data-control="turn" aria-label="横向滑动转向" type="button" tabindex="-1"><i></i></button>
          <button data-control="steerRight" aria-label="右转" type="button" tabindex="-1">${rightIcon}</button>
        </div>
        ${pad('gas','油门',nitroIcon)}
      </div>
      <div class="ride-controls__cluster">
        ${pad('left','左攻',leftIcon)}
        ${pad('right','右攻',rightIcon)}
        ${pad('brake','刹车',brakeIcon)}
        ${pad('nitro','氮气',nitroIcon)}
      </div>
    </div>
    <div class="ride-controls__keys" aria-hidden="true">
      <span data-side="left">J　左攻</span><span data-side="right">右攻　K</span>
    </div>
    <div class="ride-controls__shade">
      <div class="ride-controls__panel" role="dialog" aria-labelledby="ride-pause-heading">
        <h2 id="ride-pause-heading"></h2>
        <p></p>
        <div class="ride-controls__settings">
          <button type="button" class="ride-controls__sound" role="switch">声音</button>
          <button type="button" class="ride-controls__auto" role="switch">自动油门</button>
          <button type="button" class="ride-controls__options">设置</button>
          <button type="button" class="ride-controls__leave">放弃比赛</button>
        </div>
        <div class="ride-controls__confirmation">
          <button type="button" class="ride-controls__cancel">取消</button>
          <button type="button" class="ride-controls__abandon">确认放弃</button>
        </div>
      </div>
      <div class="ride-controls__rotation" role="status">
        ${rotateIcon}<h2>请旋转至横屏</h2><p></p>
      </div>
    </div>
    <button class="ride-controls__toggle" type="button" tabindex="-1">
      ${pauseIcon}${playIcon}<span>暂停</span>
    </button>`
  root.append(layer)
  const get=<T extends HTMLElement=HTMLElement>(suffix:string)=>layer.querySelector<T>('.ride-controls__'+suffix)!
  const toggle=get<HTMLButtonElement>('toggle')
  const shade=get('shade'), panel=get('panel'), rotation=get('rotation')
  const heading=panel.querySelector('h2')!, hint=panel.querySelector('p')!
  const rotateHint=rotation.querySelector('p')!
  const toggleText=toggle.querySelector('span')!
  const pads=get('pads'), keys=get('keys')
  const buttons=Array.from(pads.querySelectorAll<HTMLButtonElement>('[data-control]'))
  const arrows=pads.querySelectorAll<HTMLButtonElement>('[data-control=steerLeft],[data-control=steerRight]')
  const stick=pads.querySelector<HTMLButtonElement>('[data-control=turn]')!
  const nitro=pads.querySelector<HTMLButtonElement>('[data-control=nitro]')!
  const nitroText=nitro.querySelector('span')!
  const automatic=get('auto'),sound=get('sound'),gas=layer.querySelector<HTMLElement>('[data-control="gas"]')!
  const settings=get('settings'),confirmation=get('confirmation')
  function update(state:ViewState) {
    const {active,paused,surface,confirming}=state
    const rotate=surface.mobile&&surface.portrait
    const available=canResume(surface)
    pads.hidden=!active||paused||!surface.mobile
    keys.hidden=!active||paused||surface.mobile
    pads.classList.toggle('ride-controls__pads--off',!state.driveable)
    toggle.hidden=!active
    toggle.disabled=!!state.panelOpen||paused&&(!available||confirming)
    toggleText.textContent=paused?'恢复':'暂停'
    toggle.classList.toggle('ride-controls__toggle--resume',paused)
    shade.hidden=!rotate&&(!paused||!!state.panelOpen)
    panel.hidden=!paused||rotate||!!state.panelOpen
    rotation.hidden=!rotate
    rotateHint.textContent=paused?'比赛已暂停，转回横屏后请点上方恢复':'横屏使用双手操作'
    heading.textContent=confirming?'放弃本局比赛？':'比赛暂停'
    hint.textContent=confirming?'本局成绩将不予保留':!available?'回到游戏后，请点上方恢复':
      state.reason==='turn'?'屏幕方向已变化，点上方恢复继续比赛':
      state.reason==='background'?'离开时已自动暂停，点上方恢复继续比赛':'点上方恢复继续比赛'
    settings.hidden=confirming
    confirmation.hidden=!confirming
    automatic.hidden=!surface.mobile
    automatic.setAttribute('aria-checked',String(state.automatic))
    sound.setAttribute('aria-checked',String(!state.muted))
    gas.hidden=state.automatic
    stick.hidden=state.steering!=='stick'
    for(const arrow of arrows)arrow.hidden=!stick.hidden
    // 始终保留同一个按钮，让按住冲刺时耗尽氮气的手指继续加速。
    nitroText.textContent=state.hasNitro===false?'加速':'氮气'
    nitro.classList.toggle('empty',state.hasNitro===false)
  }
  function markKey(control:Control, pressed:boolean){
    if(control==='left'||control==='right'){
      keys.querySelector('[data-side="'+control+'"]')!.classList.toggle('pressed',pressed)
    }
  }
  return { layer,pads,markKey,buttons,toggle,automatic,sound,settings:get('options'),
    leave:get('leave'),cancel:get('cancel'),abandon:get('abandon'),update }
}
