import './base.css'
import { createStage } from './app/scene'
import { createControls } from './input'
import { guardDrivingGestures } from './platform/play-surface'
import { createHud } from './ui/race'
import { createAudio } from './audio'
import { Engine } from './core/engine'
import { Session } from './app/session'
import { createRoad } from './core/road'
import { raceUpdate } from './core/simulate'
import { configFor, initialRace } from './config/race'
import { interpolate } from './app/interpolate'
import { Metrics } from './app/metrics'
import { DEFAULT_SELECTION, tracks, bikes } from './config/catalog'
import type { Difficulty, RaceEvent, Snapshot, SteeringMode, Selection } from './core/types'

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

function boot(){
  root.innerHTML='<canvas id="view" aria-label="夕阳公路三维赛道"></canvas><div class="game-overlay" id="ui"></div><div class="game-overlay" id="controls"></div>'
  const canvas=root.querySelector<HTMLCanvasElement>('#view')!
  if(!canvas.getContext('webgl2',{antialias:true,alpha:false,powerPreference:'high-performance'})){
    fail('无法启动三维画面。请启用浏览器硬件加速，或改用支持 WebGL 2 的浏览器。')
    return
  }
  const originalTitle=document.title
  let road=createRoad()
  const stage=createStage(canvas,road,()=>root.querySelector<HTMLElement>('.sr-spin')?.clientWidth??0)
  let ready=initialRace(0,configFor(1))
  let session:Session|undefined
  let audio:ReturnType<typeof createAudio>|undefined
  let metrics=new Metrics()
  let ticker=0, last:number|undefined
  let muted=false, redraw=true, reported=false
  const reports:unknown[]=[]
  const log:RaceEvent[]=[]
  const resources:unknown[]=[]
  function preview(choice:Selection,page:'home'|'tracks'|'garage',angle:number){
    if(road.track!==choice.track||road.course!==choice.course)road=createRoad(choice)
    if(ready.config.track!==choice.track||ready.config.course!==choice.course||ready.config.bike!==choice.bike){
      ready=initialRace(0,configFor(1,'standard',true,choice))
    }
    stage.preview(road,choice,page,angle)
    const track=tracks[choice.track].name
    const label=page==='garage'?bikes[choice.bike].name+'三维车库':track+'三维赛道'
    if(canvas.getAttribute('aria-label')!==label)canvas.setAttribute('aria-label',label)
    const title=originalTitle.replace('夕阳公路',track)
    if(document.title!==title)document.title=title
    redraw=true
  }
  const hud=createHud(root.querySelector<HTMLElement>('#ui')!,{start,home,preview})
  const controls=createControls(root.querySelector<HTMLElement>('#controls')!,{
    pause, resume, abandon(){
      if(!session?.paused)return
      session.abandon()
      home()
    },
    mute(flag){muted=flag;audio?.setMuted(flag)}
  })
  function sync(events:readonly RaceEvent[]=[]){
    const s=session?.current??ready
    controls.sync(session && s.phase==='ready'?'countdown':s.phase,!!session?.paused,!s.riders[0].recovery,s.riders[0].nitro)
    hud.update(s,controls.isMobile(),events)
  }
  function release(){
    controls.clear()
    if(session){session.dispose();stage.reset()}
    session=undefined
    audio?.dispose()
    audio=undefined
    last=undefined
    reported=false
    redraw=true
  }
  function start(difficulty:Difficulty,steering:SteeringMode='buttons',choice:Selection=DEFAULT_SELECTION){
    if(controls.isMobile()&&controls.isPortrait())return
    if(session&&!session.current.result)return
    release()
    preview(choice,'home',0)
    controls.setSteering(steering)
    const seed=crypto.getRandomValues(new Uint32Array(1))[0]
    session=new Session(new Engine(configFor(seed,difficulty,true,choice),raceUpdate(road)))
    metrics=new Metrics()
    log.length=0
    resources.length=0
    audio=createAudio(road)
    audio.setMuted(muted)
    audio.unlock()
    // 在同一个手势里进入倒计时，防止首页在下一帧重新出现。
    const now=performance.now()
    session.frame(now-1000/60,controls.read)
    const events=session.frame(now,controls.read)
    audio.update(session.current,events)
    sync(events)
  }
  function home(){release();sync()}
  function pause(){
    if(!session||session.current.result||session.paused)return
    session.freeze()
    metrics.clearInput()
    audio?.pause()
    controls.clear()
    last=undefined
    sync()
  }
  function resume(){
    if(!session?.paused||document.hidden||!document.hasFocus()||
       (controls.isMobile()&&controls.isPortrait()))return
    session.resume()
    audio?.unlock()
    last=undefined
    sync()
  }
  function report(s:Snapshot){
    const {track,course,bike,length}=s.config
    const data={track,course,bike,length,resources:resources.slice(),seed:s.config.seed,version:s.config.version,difficulty:s.config.difficulty,result:s.result,audio:audio?.info(),
      ...metrics.report(),render:stage.info(),dropped:session?.droppedMs,caps:session?.cappedFrames}
    if(reports.length>=4)reports.shift()
    reports.push(data)
    if(new URLSearchParams(location.search).has('metrics'))console.info('比赛帧耗时与接近机会',JSON.stringify(data))
    reported=true
  }
  function frame(now:number){
    const dt=last===undefined?0:Math.max(0,(now-last)/1000)
    last=now
    if(!session||session.paused||session.current.result){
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
      sync(events)
      stage.draw(interpolate(session.previous,s,session.alpha),events,dt)
      audio?.update(s,events)
      if(s.phase==='racing'||s.result){
        const distance=s.result?.distance??s.riders[0].s
        metrics.sample(s,dt*1000,events,road.sample(distance))
        if(distance>=resources.length*1000){
          const memory=(performance as Performance & {memory?:{usedJSHeapSize:number}}).memory
          resources.push({s:Math.floor(distance),time:s.time,...stage.info(),heap:memory?.usedJSHeapSize??null})
        }
      }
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
  function resize(){stage.resize();redraw=true;sync()}
  function input(e:Event){
    if(session?.current.phase==='racing'&&!session.paused)metrics.recordInput(e.timeStamp)
  }
  window.addEventListener('resize',resize,opts)
  window.visualViewport?.addEventListener('resize',resize,opts)
  window.addEventListener('pointerdown',input,{...opts,capture:true})
  window.addEventListener('keydown',input,{...opts,capture:true})
  window.addEventListener('pagehide',pause,opts)
  window.addEventListener('pageshow',resize,opts)
  function dispose(){
    cancelAnimationFrame(ticker)
    ac.abort()
    controls.dispose()
    hud.dispose()
    session?.dispose()
    audio?.dispose()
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
      state:session?.current??ready,paused:!!session?.paused,events:log,render:stage.info(),audio:audio?.info(),reports,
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
