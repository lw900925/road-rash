import {WebGLRenderer, Scene, PerspectiveCamera} from 'three'
import {configFor, neutral} from './config/race'
import {Session} from './app/session'
import {Engine} from './core/engine'
import {DT} from './core/types'
const root=document.querySelector('main')!
const renderer=new WebGLRenderer()
const scene=new Scene(), camera=new PerspectiveCamera()
const session=new Session(new Engine(configFor(1),s=>{s.time+=DT;s.phase='racing'}))
root.append(renderer.domElement)
const label=document.createElement('p')
root.append(label)
renderer.setAnimationLoop(now=>{
  session.frame(now,neutral)
  renderer.render(scene,camera)
  label.textContent='比赛步号 '+session.current.step
})
