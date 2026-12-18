import {PerspectiveCamera, Scene, WebGLRenderer} from 'three'
import {createActors} from '../render/actors'
import {createCameraRig} from '../render/camera'
import {createCinematic} from '../render/camera/cinematic'
import {createDrawCadence, createQuality, renderBudgets, type RenderQuality} from '../render/quality'
import {createWorld} from '../render/world'
import {createEffects} from '../render/effects'
import {createGarage} from '../render/garage'
import {createRepairMarkers} from '../render/actors/repair'
import type {Road, Snapshot, RaceEvent, Selection} from '../core/types'
import {initialRace, configFor} from '../config/race'
import {defaults, type Preferences} from '../platform/profile'

export function createStage(canvas:HTMLCanvasElement,road:Road,garageWidth?:()=>number) {
  const renderer=new WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'})
  const scene=new Scene()
  const camera=new PerspectiveCamera(58,1,.06,1200)
  const coarse=matchMedia('(pointer: coarse)').matches
  const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)')
  const automatic=createQuality(coarse), cadence=createDrawCadence()
  let settings:Readonly<Preferences>=defaults, quality=automatic.current()
  let world=createWorld(scene,road,quality)
  let crew=createActors(scene,road,quality==='light')
  let repairs=createRepairMarkers(scene,road)
  let rig=createCameraRig(camera,road)
  let effects=createEffects(scene,road,quality!=='full')
  let garage:ReturnType<typeof createGarage>|undefined
  let cinematic:ReturnType<typeof createCinematic>|undefined
  let previousSpeed=0, lastRace=-1, draws=0
  const pending:RaceEvent[]=[]
  let angle=0, page:'home'|'tracks'|'garage'='home'
  let intro=initialRace(0,configFor(0))
  function disposeRoad(){
    effects.dispose();rig.dispose();crew.dispose();repairs.dispose();world.dispose()
  }
  function preview(next:Road,choice:Selection,screen:typeof page,spin:number){
    if(road!==next){
      clearPresentation()
      disposeRoad()
      road=next
      world=createWorld(scene,road,quality)
      crew=createActors(scene,road,quality==='light')
      repairs=createRepairMarkers(scene,road)
      rig=createCameraRig(camera,road)
      effects=createEffects(scene,road,quality!=='full')
    }
    if(garage && (screen!=='garage' || garage.id!==choice.bike)){
      garage.dispose()
      garage=undefined
    }
    page=screen
    if(page==='garage'){
      garage??=createGarage(choice.bike)
      angle=spin
      return
    }
    intro=initialRace(0,configFor(0,'standard',true,choice))
    intro.riders.length=1
    // 选路时从真实赛段取景，镜头移到车手前方，避免车身被说明栏切断。
    const landmark={sunset:'红岩峡谷',highland:'峡谷桥',snow:'山脚林地',neon:'滨水大道'}[choice.track]
    const entry=road.landmarks?.find(m=>m.zone===landmark)?.s??0
    const meters=page==='tracks'?entry+(choice.track==='neon'?10:46):0
    Object.assign(intro.riders[0],{s:meters,d:1.1,lean:-.06})
  }
  let width=0,height=0,forceDraw=true
  function resize(){
    width=canvas.clientWidth
    height=canvas.clientHeight
    forceDraw=true
    if(width<=0||height<=0)return
    camera.aspect=width/height
    camera.updateProjectionMatrix()
    const {pixels,ratio}=renderBudgets[quality]
    const density=Math.min(window.devicePixelRatio||1,Math.sqrt(pixels/(width*height)),ratio)
    renderer.setDrawingBufferSize(width,height,density)
  }
  function setQuality(next:RenderQuality){
    if(next===quality)return
    quality=next
    world.setQuality(quality)
    crew.setLight(quality==='light')
    effects.setLight(quality!=='full')
    resize()
  }
  function configure(next:Readonly<Preferences>){
    settings={...next}
    setQuality(automatic.configure(next.quality))
  }
  function clearPresentation(){
    cinematic=undefined
    pending.length=0
    cadence.reset()
    automatic.clear()
    previousSpeed=0
    lastRace=-1
    forceDraw=true
  }
  function draw(s:Snapshot,events:readonly RaceEvent[],dt:number):boolean{
    if(width!==canvas.clientWidth||height!==canvas.clientHeight)resize()
    if(!width||!height)return false
    if(lastRace!==s.raceId){
      clearPresentation()
      lastRace=s.raceId
    }
    const menu=s.phase==='ready'
    if(menu&&garage){
      garage.draw(renderer,camera.aspect,angle,(garageWidth?.()||width*.52)/width)
      draws++
      return true
    }
    const ended=!!s.result && s.result.reason!=='abandon'
    const firstResult=ended&&!cinematic
    if(firstResult)cinematic=createCinematic(camera,road,s,previousSpeed)
    if(s.phase==='racing'){
      previousSpeed=s.riders[0].speed
      if(s.time>4)setQuality(automatic.observe(dt))
    }
    // 事件在下一次画布提交时按原顺序消费。首帧终局和暂停画面立即绘制。
    pending.push(...events)
    const elapsed=cadence.sample(dt,renderBudgets[quality].fps,forceDraw||firstResult)
    if(elapsed===null)return false
    forceDraw=false
    const frameTime=Math.min(elapsed,.1)
    const view=cinematic?cinematic.update(firstResult?0:elapsed,settings,reducedMotion.matches):menu?intro:s
    world.update(view,frameTime)
    crew.update(view,pending,settings.lowFlash)
    effects.update(view,pending,settings.lowFlash)
    pending.length=0
    repairs.update(view)
    if(menu){
      // 路线上真实的车手和第一段公路，给左侧字标留出空间。
      camera.fov=Math.max(40,2*Math.atan(.50/camera.aspect)*180/Math.PI)
      if(page==='tracks'){
        const here=road.sample(view.riders[0].s+4), ahead=road.sample(here.s+32)
        camera.position.copy(here.center).addScaledVector(here.right,-1.54)
        camera.position.y+=3.4
        const side=road.track==='neon'?-24:-9
        camera.lookAt(ahead.center.x+side*ahead.right.x,ahead.center.y+(road.track==='neon'?6:2.7),
          ahead.center.z+side*ahead.right.z)
      }else{
        camera.position.set(-.65,.91,3.54)
        camera.lookAt(.04,.91,0)
      }
      camera.updateProjectionMatrix()
    }else if(!cinematic)rig.update(view,frameTime,settings)
    renderer.render(scene,camera)
    draws++
    return true
  }
  function reset(){
    // 完赛直接重开时不会先画首页。释放上局驶近过的对手骨架和道具，再按新发车位加载。
    crew.dispose()
    crew=createActors(scene,road,quality==='light')
    effects.dispose()
    rig.dispose()
    effects=createEffects(scene,road,quality!=='full')
    camera.fov=58
    camera.updateProjectionMatrix()
    rig=createCameraRig(camera,road)
    clearPresentation()
  }
  return {draw,reset,resize,preview,configure,
    info:()=>({quality,targetFps:renderBudgets[quality].fps,draws,
      ...(cinematic?.info()??{cinematicShot:null,cinematicTime:0}),fov:camera.fov,blocks:world.stats().blocks,...renderer.info.memory,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
      width:canvas.width,height:canvas.height}),
    dispose(){clearPresentation();garage?.dispose();disposeRoad();renderer.dispose()}
  }
}
