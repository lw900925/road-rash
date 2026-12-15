/** 比赛能否接收新的恢复点击。只控制进入条件，环境改善本身不会恢复比赛。 */
export interface Surface {
  mobile:boolean
  portrait:boolean
  focused:boolean
  visible:boolean
}

export function canResume(surface:Surface) {
  return surface.focused && surface.visible && !(surface.mobile && surface.portrait)
}

export function surfaceNow():Surface {
  const mobile=matchMedia('(pointer: coarse)').matches ||
    /Android|iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.maxTouchPoints>1&&/Macintosh/.test(navigator.userAgent))
  return {mobile,portrait:innerHeight>innerWidth,focused:document.hasFocus(),visible:!document.hidden}
}

export type PauseReason='manual'|'background'|'turn'

/**
 * 驾驶输入由 Pointer Events 处理。即使双指分别在转向、连点，浏览器也不应
 * 将这组触点解释为页面缩放。只绑定驾驶区和它下面的画布，保留菜单的原生点击。
 */
export function guardDrivingGestures(target:HTMLElement, signal:AbortSignal) {
  const cancel=(event:Event)=>{if(event.cancelable) event.preventDefault()}
  for(const type of ['touchstart','touchmove','touchend','gesturestart','gesturechange','dblclick']) {
    target.addEventListener(type,cancel,{capture:true,passive:false,signal})
  }
}

export function interruption(before:Surface, after:Surface):PauseReason|undefined {
  if(!after.visible||!after.focused) return 'background'
  if(after.mobile&&(before.portrait!==after.portrait||after.portrait)) return 'turn'
}

/** 历史缓存恢复、后台旋转及分屏都需要重读方向，不依赖某个浏览器专属的旋转事件。 */
export function watchSurface(signal:AbortSignal, onChange:(next:Surface)=>void) {
  const refresh=()=>onChange(surfaceNow())
  const blur=()=>onChange({...surfaceNow(),focused:false})
  const leave=()=>onChange({...surfaceNow(),visible:false})
  window.addEventListener('blur',blur,{signal})
  window.addEventListener('pagehide',leave,{signal})
  for(const event of ['focus','pageshow','resize','orientationchange']){
    window.addEventListener(event,refresh,{signal})
  }
  document.addEventListener('visibilitychange',refresh,{signal})
  screen.orientation?.addEventListener?.('change',refresh,{signal})
  matchMedia('(orientation: portrait)').addEventListener?.('change',refresh,{signal})
}
