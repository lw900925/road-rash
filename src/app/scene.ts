import {PerspectiveCamera, Scene, WebGLRenderer} from 'three'
import {createActors} from '../render/actors'
import {createCameraRig} from '../render/camera'
import {createWorld} from '../render/world'
import {createEffects} from '../render/effects'
import type {Road, Snapshot, RaceEvent} from '../core/types'
import {initialRace, configFor} from '../config/race'

export function createStage(canvas:HTMLCanvasElement,road:Road) {
  const renderer=new WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'})
  const scene=new Scene()
  const camera=new PerspectiveCamera(58,1,.06,1200)
  const light=matchMedia('(pointer: coarse)').matches
  const world=createWorld(scene,road,light ? 'light' : 'full')
  const crew=createActors(scene,road,light)
  let rig=createCameraRig(camera,road)
  let effects=createEffects(scene,road,light)
  const intro=initialRace(0,configFor(0))
  intro.riders.length=1
  Object.assign(intro.riders[0],{s:0,d:1.1,lean:-.06})
  let width=0,height=0,density=1
  let slow=0
  function resize(){
    width=canvas.clientWidth
    height=canvas.clientHeight
    if(width<=0||height<=0)return
    camera.aspect=width/height
    camera.updateProjectionMatrix()
    const cap=matchMedia('(pointer:coarse)').matches?1_600_000:3_300_000
    const ratio=Math.min(window.devicePixelRatio||1,Math.sqrt(cap/(width*height)),2)
    renderer.setPixelRatio(ratio*density)
    renderer.setSize(width,height,false)
  }
  function draw(s:Snapshot,events:RaceEvent[],dt:number){
    if(width!==canvas.clientWidth||height!==canvas.clientHeight)resize()
    if(!width||!height)return
    const menu=s.phase==='ready'
    const view=menu?intro:s
    world.update(view)
    crew.update(view,events)
    effects.update(view,events)
    if(menu){
      // 路线上真实的车手和第一段公路，给左侧字标留出空间。
      camera.fov=Math.max(40,2*Math.atan(.50/camera.aspect)*180/Math.PI)
      camera.position.set(-.65,.91,3.54)
      camera.lookAt(.04,.91,0)
      camera.updateProjectionMatrix()
    }else rig.update(view,Math.min(dt,.065))
    renderer.render(scene,camera)
    if(!menu && dt>0 && s.time>4){
      slow=Math.max(0,slow+(dt>.036?1:-.5))
      if(slow>90&&density>.72){density-=.14;slow=0;resize()}
    }
  }
  function reset(){
    effects.dispose()
    rig.dispose()
    effects=createEffects(scene,road,light)
    camera.fov=58
    camera.updateProjectionMatrix()
    rig=createCameraRig(camera,road)
    slow=0
  }
  return {draw,reset,resize,
    info:()=>({...renderer.info.memory,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
      width:canvas.width,height:canvas.height}),
    dispose(){effects.dispose();rig.dispose();crew.dispose();world.dispose();renderer.dispose()}
  }
}
