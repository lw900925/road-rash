import './base.css'
import { createStage } from './app/scene'
import { createControls } from './input'
import { guardDrivingGestures } from './platform/play-surface'
import { createHud } from './ui/race'
import { createSound } from './app/sound'
import { Engine } from './core/engine'
import { Session } from './app/session'
import { createRoad } from './core/road'
import { createEndlessRoad } from './core/road/endless'
import { createPanels } from './ui/profile'
import { createProfileStore } from './platform/storage'
import type { Preferences, SaveStatus } from './platform/profile'
import { raceUpdate } from './core/simulate'
import { configFor, endlessConfig, initialRace } from './config/race'
import { interpolate } from './app/interpolate'
import { Metrics } from './app/metrics'
import { DEFAULT_SELECTION, tracks, bikes } from './config/catalog'
import type { Difficulty, GameMode, RaceEvent, Snapshot, SteeringMode, Selection } from './core/types'

const root=document.getElementById('app')!
function fail(message:string){
  const panel=document.createElement('div')
  panel.id='failure'
  panel.textContent=message
  const retry=document.createElement('button')
  retry.textContent='重新加载'
  retry.onclick=()=>location.reload()
  panel.append(retry)
  root.replaceChildren(panel)
}

// 标签页只保存进行中的标记。浏览器释放了页面时不把中断写成成绩。
function running(active:boolean){
  try {
    const key='moto.active'
    const previous=sessionStorage.getItem(key)==='1'
    if(active) sessionStorage.setItem(key,'1')
    else sessionStorage.removeItem(key)
    return previous
  } catch { return false }
}

function boot(){
  root.innerHTML='<canvas id="view" aria-label="夕阳公路三维赛道"></canvas><div class="game-overlay" id="ui"></div><div class="game-overlay" id="controls"></div><div class="game-overlay" id="panels"></div>'
  const canvas=root.querySelector<HTMLCanvasElement>('#view')!
  if(!canvas.getContext('webgl2',{antialias:true,alpha:false,powerPreference:'high-performance'})){
    fail('无法启动三维画面。请启用浏览器硬件加速，或改用支持 WebGL 2 的浏览器。')
    return
  }
  const originalTitle=document.title
  const store=createProfileStore()
  const initial=store.read().settings
  let menuSettings=initial
  let road=initial.mode==='endless'?createEndlessRoad(initial.track,1):createRoad(initial)
  let inPreview=true
  const stage=createStage(canvas,road,()=>root.querySelector<HTMLElement>('.sr-spin')?.clientWidth??0)
  let ready=initialRace(0,configFor(1,initial.difficulty,true,initial))
  let session:Session|undefined
  const sound=createSound(initial)
  let inBackground=false, cinemaTime=0, sinceDraw=0
  let metrics=new Metrics()
  let ticker=0, last:number|undefined
  let redraw=true, reported=false, panelOpen=false
  let runId='', saved:SaveStatus|undefined, nextSample=0
  const reports:unknown[]=[]
  const log:RaceEvent[]=[]
  const resources:unknown[]=[]
  function preview(choice:Selection,page:'home'|'tracks'|'garage',angle:number,launching=false){
    const {mode,difficulty}=menuSettings
    const endless=mode==='endless'
    // 无尽首页也要显示无限标识。离开实赛后用固定预览种子，重新从起点生成。
    if(endless){
      if(!inPreview||!road.endless||road.track!==choice.track)road=createEndlessRoad(choice.track,1)
    }else if(road.endless||road.track!==choice.track||road.course!==choice.course)road=createRoad(choice)
    inPreview=true
    const shown=ready.config
    if(shown.mode!==mode||shown.track!==choice.track||(!endless&&shown.course!==choice.course)||
       shown.bike!==choice.bike||shown.difficulty!==difficulty){
      ready=initialRace(0,endless?endlessConfig(1,difficulty,choice):configFor(1,difficulty,true,choice))
    }
    stage.preview(road,choice,page,angle)
    if(!launching)sound.menu(page==='garage'?choice.bike:undefined)
    const track=tracks[choice.track].name
    const label=page==='garage'?bikes[choice.bike].name+'三维车库':track+'三维赛道'
    if(canvas.getAttribute('aria-label')!==label)canvas.setAttribute('aria-label',label)
    const title=originalTitle.replace('夕阳公路',track)
    if(document.title!==title)document.title=title
    redraw=true
  }
  const profile=()=>store.read()
  const hud=createHud(root.querySelector<HTMLElement>('#ui')!,{start,home,preview,profile,change,open,testBike:sound.testBike})
  const panels=createPanels(root.querySelector<HTMLElement>('#panels')!,{
    read:profile,change,close:closePanel,temporary:()=>store.temporary
  })
  function open(page:'settings'|'records'|'help'){
    if(panelOpen || (session && !session.paused))return
    panelOpen=true
    controls.setPanel(true)
    panels.open(page)
  }
  function closePanel(){
    panelOpen=false
    controls.setPanel(false)
    redraw=true
  }
  function configure(settings:Preferences){
    menuSettings=settings
    controls.configure(settings)
    stage.configure(settings)
    sound.configure(settings)
    redraw=true
  }
  function change(patch:Partial<Preferences>){
    const status=store.preferences(patch)
    configure(store.read().settings)
    hud.refresh(status)
  }
  const controls=createControls(root.querySelector<HTMLElement>('#controls')!,{
    pause, resume, abandon(){
      if(!session?.paused)return
      session.abandon()
      running(false)
      home()
    },
    mute(flag){sound.configure({...menuSettings,muted:flag})},
    settings:()=>open('settings'),change
  })
  configure(initial)
  hud.refresh({temporary:store.temporary,improvements:[]},running(false))
  function sync(events:readonly RaceEvent[]=[]){
    const s=session?.current??ready
    controls.sync(session && s.phase==='ready'?'countdown':s.phase,!!session?.paused,!s.riders[0].recovery,s.riders[0].nitro)
    hud.update(s,controls.isMobile(),events,saved)
  }
  function release(){
    controls.clear()
    if(session){session.dispose();stage.reset()}
    session=undefined
    cinemaTime=sinceDraw=0
    last=undefined
    reported=false
    saved=undefined
    redraw=true
  }
  function start(difficulty:Difficulty,steering:SteeringMode='buttons',choice:Selection=DEFAULT_SELECTION,mode:GameMode='race'){
    if(panelOpen || (controls.isMobile()&&controls.isPortrait()))return
    if(session&&!session.current.result)return
    release()
    const seed=crypto.getRandomValues(new Uint32Array(1))[0]
    const config=mode==='endless'?endlessConfig(seed,difficulty,choice):configFor(seed,difficulty,true,choice)
    if(mode==='endless'){
      road=createEndlessRoad(choice.track,seed)
      stage.preview(road,choice,'home',0)
    }else preview(choice,'home',0,true)
    inPreview=false
    controls.setSteering(steering)
    session=new Session(new Engine(config,raceUpdate(road)))
    // 引擎序号只在当前页面内递增。跨刷新存档另用随机编号，重放种子不受影响。
    runId=Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16).padStart(8,'0')).join('')
    running(true)
    const settings=store.read().settings
    if(!settings.seenHelp)store.preferences({seenHelp:true})
    nextSample=0
    metrics=new Metrics()
    log.length=0
    resources.length=0
    sound.start(road,config)
    // 在同一个手势里进入倒计时，防止首页在下一帧重新出现。
    const now=performance.now()
    session.frame(now-1000/60,controls.read)
    const events=session.frame(now,controls.read)
    sound.update(session.current,events)
    sync(events)
  }
  function home(){
    release()
    sound.home()
    hud.refresh({temporary:store.temporary,improvements:[]})
    sync()
  }
  function pause(){
    if(!session||session.current.result||session.paused)return
    session.freeze()
    metrics.clearInput()
    sound.pause()
    sinceDraw=0
    controls.clear()
    last=undefined
    sync()
  }
  function resume(){
    if(panelOpen||!session?.paused||document.hidden||!document.hasFocus()||
       (controls.isMobile()&&controls.isPortrait()))return
    session.resume()
    sound.resume()
    last=undefined
    sync()
  }
  function report(s:Snapshot){
    const {track,course,bike,length}=s.config
    const data={mode:s.config.mode,track,course,bike,length,resources:resources.slice(),seed:s.config.seed,version:s.config.version,difficulty:s.config.difficulty,result:s.result,audio:sound.info(),music:sound.musicInfo(),
      ...metrics.report(),render:stage.info(),dropped:session?.droppedMs,caps:session?.cappedFrames}
    if(reports.length>=4)reports.shift()
    reports.push(data)
    if(new URLSearchParams(location.search).has('metrics'))console.info('比赛帧耗时与接近机会',JSON.stringify(data))
    reported=true
  }
  function frame(now:number){
    const dt=last===undefined?0:Math.max(0,(now-last)/1000)
    last=now
    if(session?.current.result){
      // 只推进展示时钟，比赛终局、得分和里程保持不变。
      if(!inBackground){
        const elapsed=Math.min(dt,.1)
        cinemaTime+=elapsed
        stage.draw(session.current,[],elapsed)
        sound.finish(session.current,cinemaTime)
        redraw=false
      }
    }else if(!session||session.paused){
      if(redraw){
        stage.draw(session?.current??ready,[],0)
        sync()
        redraw=false
      }
    }else{
      const events=session.frame(now,controls.read,s=>metrics.observe(s))
      if(session.paused){ticker=requestAnimationFrame(frame);return}
      const s=session.current
      if(events.some(e=>e.source===0&&(e.type==='crash'||e.type==='recover'))||s.result)controls.clear()
      if(s.result && !saved){
        saved=store.record(runId,s.config,s.result)
        running(false)
      }
      sync(events)
      sinceDraw+=dt
      const drew=stage.draw(interpolate(session.previous,s,session.alpha),events,dt)
      sound.update(s,events)
      if(s.phase==='racing'||s.result){
        const distance=s.result?.distance??s.riders[0].s
        metrics.sample(s,drew?sinceDraw*1000:0,events,road.sample(distance),drew)
        if(distance>=nextSample){
          nextSample=(Math.floor(distance/1000)+1)*1000
          if(resources.length>=128)resources.shift()
          const memory=(performance as Performance & {memory?:{usedJSHeapSize:number}}).memory
          resources.push({s:Math.floor(distance),time:s.time,...stage.info(),heap:memory?.usedJSHeapSize??null})
        }
      }
      if(drew)sinceDraw=0
      if(import.meta.env.DEV && events.length){
        log.push(...events)
        if(log.length>200)log.splice(0,log.length-200)
      }
      if(s.result&&!reported)report(s)
      redraw=false
    }
    ticker=requestAnimationFrame(frame)
  }
  const ac=new AbortController(), opts={signal:ac.signal}
  // 两个圆形按钮之间和边缘的空隙会点到画布。
  guardDrivingGestures(canvas,ac.signal)
  function resize(){
    if(panelOpen && panels.page()!=='help' && controls.isMobile() && controls.isPortrait()){
      panels.hide()
      closePanel()
    }
    stage.resize()
    redraw=true
    sync()
  }
  function input(e:Event){
    if(session?.current.phase==='racing'&&!session.paused)metrics.recordInput(e.timeStamp)
  }
  window.addEventListener('resize',resize,opts)
  window.visualViewport?.addEventListener('resize',resize,opts)
  window.addEventListener('pointerdown',input,{...opts,capture:true})
  window.addEventListener('keydown',input,{...opts,capture:true})
  // 菜单与结算没有驾驶暂停按钮。后台停止试听与运镜，比赛仍由玩家手动恢复。
  function background(){
    if(inBackground)return
    inBackground=true
    last=undefined
    if(session&&!session.current.result)pause()
    else sound.pause()
  }
  function foreground(){
    if(!inBackground||document.hidden||!document.hasFocus())return
    inBackground=false
    last=undefined
    if(!session?.paused)sound.resume()
  }
  function interact(){
    if(inBackground)foreground()
    if(!inBackground&&!session)sound.interact()
  }
  window.addEventListener('click',interact,opts)
  window.addEventListener('keydown',e=>{if(!e.repeat&&!e.metaKey&&!e.ctrlKey)interact()},opts)
  window.addEventListener('blur',background,opts)
  window.addEventListener('focus',foreground,opts)
  document.addEventListener('visibilitychange',()=>document.hidden?background():foreground(),opts)
  window.addEventListener('pagehide',background,opts)
  window.addEventListener('pageshow',foreground,opts)
  window.addEventListener('pageshow',resize,opts)
  function dispose(){
    cancelAnimationFrame(ticker)
    ac.abort()
    panels.dispose()
    controls.dispose()
    hud.dispose()
    session?.dispose()
    sound.dispose()
    stage.dispose()
  }
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault()
    dispose()
    fail('图形设备连接中断，本局未完成。请重新加载。')
  },opts)
  if(import.meta.env.DEV){
    // 回归测试只读观察，生产构建由 Vite 移除。
    Object.defineProperty(window,'__moto',{configurable:true,get:()=>structuredClone({
      state:session?.current??ready,paused:!!session?.paused,caps:session?.cappedFrames,dropped:session?.droppedMs,events:log,render:stage.info(),audio:sound.info(),music:sound.musicInfo(),reports,
      ahead:road.sample((session?.current.riders[0].s??0)+7),
      future:[25,50,80,120].map(m=>road.sample((session?.current.riders[0].s??0)+m))
    })})
    import.meta.hot?.dispose(dispose)
  }
  resize()
  frame(performance.now())
}
try {boot()} catch(error) {
  console.error(error)
  fail('游戏初始化失败，当前比赛没有开始。请检查图形环境后重试。')
}
