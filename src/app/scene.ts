import {PerspectiveCamera, Scene, WebGLRenderer} from 'three'
import {createActors} from '../render/actors'
import {createCameraRig} from '../render/camera'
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
  let settings=defaults, light=coarse
  let quality:'light'|'full'=light?'light':'full'
  let world=createWorld(scene,road,quality)
  let crew=createActors(scene,road,light)
  let repairs=createRepairMarkers(scene,road)
  let rig=createCameraRig(camera,road)
  let effects=createEffects(scene,road,light)
  let garage:ReturnType<typeof createGarage>|undefined
  let angle=0, page:'home'|'tracks'|'garage'='home'
  let intro=initialRace(0,configFor(0))
  function disposeRoad(){
    effects.dispose();rig.dispose();crew.dispose();repairs.dispose();world.dispose()
  }
  function preview(next:Road,choice:Selection,screen:typeof page,spin:number){
    if(road!==next){
      disposeRoad()
      road=next
      world=createWorld(scene,road,quality)
      crew=createActors(scene,road,light)
      repairs=createRepairMarkers(scene,road)
      rig=createCameraRig(camera,road)
      effects=createEffects(scene,road,light)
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
  let width=0,height=0,density=1
  let slow=0
  function resize(){
    width=canvas.clientWidth
    height=canvas.clientHeight
    if(width<=0||height<=0)return
    camera.aspect=width/height
    camera.updateProjectionMatrix()
    const cap=light?1_600_000:3_300_000
    const ratio=Math.min(window.devicePixelRatio||1,Math.sqrt(cap/(width*height)),2)
    renderer.setPixelRatio(ratio*density)
    renderer.setSize(width,height,false)
  }
  function configure(next:Readonly<Preferences>){
    const changed=next.quality!==settings.quality
    settings={...next}
    if(!changed)return
    const target=next.quality==='auto'?coarse:next.quality==='light'
    if(target!==light){
      // 保留当前路段、车手姿态、镜头和粒子时间。只重建依赖画质的场景网格。
      light=target
      quality=light?'light':'full'
      world.dispose()
      world=createWorld(scene,road,quality)
      crew.setLight(light)
      effects.setLight(light)
    }
    density=1
    slow=0
    resize()
  }
  function draw(s:Snapshot,events:RaceEvent[],dt:number){
    if(width!==canvas.clientWidth||height!==canvas.clientHeight)resize()
    if(!width||!height)return
    const menu=s.phase==='ready'
    if(menu&&garage){
      garage.draw(renderer,camera.aspect,angle,(garageWidth?.()||width*.52)/width)
      return
    }
    const view=menu?intro:s
    world.update(view)
    crew.update(view,events,settings.lowFlash)
    effects.update(view,events,settings.lowFlash)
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
    }else rig.update(view,Math.min(dt,.065),settings)
    renderer.render(scene,camera)
    if(settings.quality==='auto' && !menu && dt>0 && s.time>4){
      slow=Math.max(0,slow+(dt>.036?1:-.5))
      if(slow>90&&density>.72){density-=.14;slow=0;resize()}
    }
  }
  function reset(){
    // 完赛直接重开时不会先画首页。释放上局驶近过的对手骨架和道具，再按新发车位加载。
    crew.dispose()
    crew=createActors(scene,road,light)
    effects.dispose()
    rig.dispose()
    effects=createEffects(scene,road,light)
    camera.fov=58
    camera.updateProjectionMatrix()
    rig=createCameraRig(camera,road)
    slow=0
  }
  return {draw,reset,resize,preview,configure,
    info:()=>({quality,fov:camera.fov,blocks:world.stats().blocks,...renderer.info.memory,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
      width:canvas.width,height:canvas.height}),
    dispose(){garage?.dispose();disposeRoad();renderer.dispose()}
  }
}
