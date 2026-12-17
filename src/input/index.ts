import type { InputFrame, Phase, SteeringMode } from '../core/types'
import type { Preferences } from '../platform/profile'
import { neutral } from '../config/race'
import { canResume, guardDrivingGestures, interruption, surfaceNow, watchSurface, type PauseReason } from '../platform/play-surface'
import { createView } from '../ui/controls/view'
import { InputTimeline, type Control } from './timeline'

interface Hooks {
  pause():void
  resume():void
  abandon():void
  mute(muted:boolean):void
  settings?():void
  change?(patch:Partial<Preferences>):void
}

const keys:Record<string,Control>={
  KeyW:'gas',ArrowUp:'gas',KeyS:'brake',ArrowDown:'brake',
  KeyA:'steerLeft',ArrowLeft:'steerLeft',KeyD:'steerRight',ArrowRight:'steerRight',
  KeyJ:'left',KeyK:'right',Space:'nitro'
}

// Safari 的旧事件时间可能使用 UNIX 毫秒。
function stamp(event:Event) {
  return event.timeStamp>1e12 ? event.timeStamp-performance.timeOrigin : event.timeStamp
}

interface Touch {
  button:HTMLButtonElement
  control:Control
  x:number
  travel:number
}

export function createControls(root:HTMLElement,hooks:Hooks) {
  const view=createView(root)
  view.settings.hidden=!hooks.settings
  const timeline=new InputTimeline()
  const controller=new AbortController()
  const {signal}=controller
  const pointers=new Map<number,Touch>()
  const pressedKeys=new Set<string>()
  let phase:Phase='ready',paused=false,driveable=false
  let surface=surfaceNow(),reason:PauseReason='manual'
  let muted=false,automatic=true,confirming=false,panelOpen=false
  let steering:SteeringMode='buttons',hasNitro=true
  let togglePress:number|null=null
  let pauseAllowedAt=0

  function active(){return phase==='racing'||phase==='countdown'}
  function canDrive(){return active()&&!paused&&!panelOpen&&(driveable||phase==='countdown')}
  function allowed(control:Control){
    return canDrive()&&(phase==='racing'||control==='gas')
  }

  function paint(){
    view.update({active:active(),paused,surface,reason,muted,automatic,steering,hasNitro,confirming,panelOpen,driveable:canDrive()})
  }

  function releaseToggle(){
    const id=togglePress
    togglePress=null
    if(id!==null&&view.toggle.hasPointerCapture(id)) view.toggle.releasePointerCapture(id)
  }

  function clear() {
    timeline.clear()
    pressedKeys.clear()
    view.markKey('left',false)
    view.markKey('right',false)
    releaseToggle()
    for(const [id,{button}] of pointers) {
      if(button.hasPointerCapture(id)) button.releasePointerCapture(id)
      button.classList.remove('pressed')
      button.style.removeProperty('--thumb')
    }
    pointers.clear()
  }

  function pause(cause:PauseReason) {
    if(!active()) return
    reason=cause
    if(!paused) {
      paused=true
      clear()
      hooks.pause()
    }
    paint()
  }

  function refresh(next:typeof surface){
    const cause=interruption(surface,next)
    surface=next
    if(cause&&active()){
      releaseToggle()
      pause(cause)
    } else paint()
  }

  watchSurface(signal,refresh)
  guardDrivingGestures(view.pads,signal)
  window.addEventListener('keydown',ev=>{
    if(!active()||panelOpen||ev.ctrlKey||ev.altKey||ev.metaKey||ev.isComposing) return
    if(ev.code==='Escape'||ev.code==='KeyP') {
      ev.preventDefault()
      if(!ev.repeat&&!paused) pause('manual')
      return
    }
    const control=keys[ev.code]
    if(!control) return
    ev.preventDefault()
    if(!allowed(control)||ev.repeat||pressedKeys.has(ev.code)) return
    pressedKeys.add(ev.code)
    view.markKey(control,true)
    timeline.push({type:'down',control,source:ev.code,time:stamp(ev)})
  },{signal})
  window.addEventListener('keyup',ev=>{
    if(!pressedKeys.delete(ev.code)) return
    view.markKey(keys[ev.code],false)
    ev.preventDefault()
    timeline.push({type:'up',source:ev.code,time:stamp(ev)})
  },{signal})

  for(const button of view.buttons) {
    const control=button.dataset.control as Control
    button.addEventListener('pointerdown',ev=>{
      ev.preventDefault()
      if(ev.button!==0||!surface.mobile||button.hidden||!allowed(control)||pointers.has(ev.pointerId)) return
      // 摇杆从落指处开始计算行程，手动油门也可按住后横向拖动。
      const turnWidth=control==='turn'?button.clientWidth:Math.min(window.innerWidth*.27,button.clientHeight*2.8)
      button.setPointerCapture(ev.pointerId)
      pointers.set(ev.pointerId,{button,control,x:ev.clientX,travel:Math.max(36,turnWidth*.35)})
      button.classList.add('pressed')
      timeline.push({type:'down',source:'p'+ev.pointerId,control,time:stamp(ev),pad:true})
    },{signal})
    button.addEventListener('pointermove',ev=>{
      const hold=pointers.get(ev.pointerId)
      if(!hold||hold.button!==button||(control!=='turn'&&control!=='gas')) return
      const raw=(ev.clientX-hold.x)/hold.travel
      const steer=Math.max(-1,Math.min(1,raw))
      timeline.push({type:'move',source:'p'+ev.pointerId,time:stamp(ev),steer})
      if(control==='turn') button.style.setProperty('--thumb',String(steer))
    },{signal})
    function finish(ev:PointerEvent) {
      if(pointers.get(ev.pointerId)?.button!==button) return
      pointers.delete(ev.pointerId)
      timeline.push({type:ev.type==='pointerup'?'up':'cancel',source:'p'+ev.pointerId,time:stamp(ev)})
      if(!Array.from(pointers.values()).some(p=>p.button===button)){
        button.classList.remove('pressed')
        button.style.removeProperty('--thumb')
      }
    }
    for(const event of ['pointerup','pointercancel','lostpointercapture'] as const) {
      button.addEventListener(event,finish,{signal})
    }
  }
  view.layer.addEventListener('contextmenu',ev=>ev.preventDefault(),{signal})

  // 第二个指针点设置时，WebKit 可能把兼容鼠标点击送给仍在捕获鼠标的恢复键。
  // 先作废旧按压，避免设置点不动或旧指针抬起后恢复。
  view.layer.addEventListener('pointerdown',ev=>{
    if(paused&&togglePress!==null&&ev.pointerId!==togglePress)releaseToggle()
  },{signal,capture:true})

  // 不监听 click。回车、空格、从按钮外滑入、旧触点和恢复后的双击都不能切换状态。
  view.toggle.addEventListener('pointerdown',ev=>{
    ev.preventDefault()
    if(!active()||ev.button!==0||togglePress!==null||confirming||panelOpen) return
    if(paused ? !canResume(surfaceNow()) : stamp(ev)<pauseAllowedAt) return
    togglePress=ev.pointerId
    view.toggle.setPointerCapture(ev.pointerId)
  },{signal})
  view.toggle.addEventListener('pointerup',ev=>{
    if(togglePress!==ev.pointerId) return
    releaseToggle()
    const rect=view.toggle.getBoundingClientRect()
    if(!active()||confirming||panelOpen||ev.clientX<rect.left||ev.clientX>rect.right||
       ev.clientY<rect.top||ev.clientY>rect.bottom) return
    if(!paused) {
      pause('manual')
      return
    }
    surface=surfaceNow()
    if(!canResume(surface)) {paint();return}
    pauseAllowedAt=stamp(ev)+400
    clear()
    paused=false
    hooks.resume()
    paint()
  },{signal})
  for(const event of ['lostpointercapture','pointercancel'] as const) {
    view.toggle.addEventListener(event,ev=>{
      if(togglePress===ev.pointerId) releaseToggle()
    },{signal})
  }

  view.sound.addEventListener('click',()=>{
    if(!paused||panelOpen||confirming) return
    muted=!muted
    hooks.mute(muted)
    hooks.change?.({muted})
    paint()
  },{signal})
  view.automatic.addEventListener('click',()=>{
    if(!paused||panelOpen||confirming||!surface.mobile) return
    automatic=!automatic
    hooks.change?.({automatic})
    paint()
  },{signal})
  view.settings.addEventListener('click',()=>{
    if(paused&&!panelOpen&&!confirming) hooks.settings?.()
  },{signal})
  view.leave.addEventListener('click',()=>{
    confirming=true
    releaseToggle()
    paint()
  },{signal})
  view.cancel.addEventListener('click',()=>{
    confirming=false
    paint()
  },{signal})
  view.abandon.addEventListener('click',()=>{
    if(!paused||!confirming) return
    confirming=false
    clear()
    hooks.abandon()
    paint()
  },{signal})

  function setSteering(mode:SteeringMode) {
    if(mode===steering)return
    clear()
    steering=mode
    paint()
  }

  function configure(settings:Readonly<Preferences>) {
    if(steering!==settings.steering||automatic!==settings.automatic) clear()
    steering=settings.steering
    automatic=settings.automatic
    muted=settings.muted
    view.pads.style.setProperty('--touch-size',String(settings.size/100))
    view.pads.style.opacity=String(settings.opacity/100)
    paint()
  }

  // 关闭设置只返回暂停层。打开面板前按下的恢复按钮也要作废。
  function setPanel(open:boolean) {
    if(panelOpen===open)return
    clear()
    panelOpen=open
    paint()
  }

  function sync(nextPhase:Phase,nextPaused:boolean,nextDriveable:boolean,nitro=50){
    if(phase===nextPhase&&paused===nextPaused&&driveable===nextDriveable&&hasNitro===(nitro>0)) return
    const wasActive=active(), wasDriving=canDrive(), wasPaused=paused
    phase=nextPhase
    paused=active()&&nextPaused
    driveable=nextDriveable
    hasNitro=nitro>0
    if(!active()||wasPaused!==paused||(wasDriving&&!canDrive())||!wasActive) clear()
    if(!paused) confirming=false
    if(!wasActive&&active()){
      pauseAllowedAt=0
      refresh(surfaceNow())
    } else paint()
  }

  function read(step:number,endMs:number):InputFrame {
    if(!canDrive()) return neutral(step)
    const frame=timeline.read(step,endMs,surface.mobile&&automatic)
    if(phase==='countdown'){
      frame.steer=0
      frame.actions.length=0
    }
    return frame
  }

  paint()
  return {
    read,sync,clear,setSteering,configure,setPanel,isMobile:()=>surface.mobile,isPortrait:()=>surface.portrait,
    dispose(){controller.abort();clear();view.layer.remove()}
  }
}
