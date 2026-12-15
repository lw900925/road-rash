import {expect,it} from 'vitest'
import {Group, Mesh, PerspectiveCamera, Scene, Vector3} from 'three'
import {createRoad} from '../src/core/road'
import {configFor, initialRace} from '../src/config/race'
import type { Pose } from '../src/core/types'
import {createCameraRig} from '../src/render/camera'
import {createWorld} from '../src/render/world'
import {surface} from '../src/render/world/surface'

const road=createRoad()

it('路面按里程拼接，中线、边线与真实采样对齐',()=>{
  let prev:number[]|undefined
  for(let s=-120;s<8200;s+=120){
    const deck=surface(road,s,s+120)
    const attr=deck.getAttribute('position')
    const verts=Array.from(attr.array)
    if(prev)expect(verts.slice(0,39)).toEqual(prev)
    prev=verts.slice(-39)
    for(let row=0;row<=60;row+=5){
      const r=road.sample(s+2*row)
      for(const side of [-1,0,1]){
        const i=row*13+6+side
        const d=side*r.width/2
        const error=Math.hypot(attr.getX(i)-r.center.x-d*r.right.x,
          attr.getY(i)-r.center.y,attr.getZ(i)-r.center.z-d*r.right.z)
        expect(error).toBeLessThan(.0006)
      }
    }
    deck.dispose()
  }
})

for(const mode of ['full','light'] as const)it(mode+' 画质往返加载，每次回收旧几何且不累积网格',()=>{
  const scene=new Scene()
  const s=initialRace(5,configFor(1))
  const world=createWorld(scene,road,mode)
  world.update(s)
  const root=scene.children[0] as Group
  const all=()=>root.children.filter((o):o is Mesh=>o instanceof Mesh)
  const initial=world.stats()
  expect(initial.blocks).toBe(mode==='full'?6:5)
  expect(all()).toHaveLength(initial.geometries)
  let disposed=0
  for(const mesh of all())mesh.geometry.addEventListener('dispose',()=>disposed++)
  for(const meters of [1320,1550,3600,5330,7900,4200,0]){
    s.riders[0].s=meters
    world.update(s)
    expect(world.stats()).toEqual(initial)
    expect(all()).toHaveLength(initial.geometries)
  }
  expect(disposed).toBe(initial.geometries-1)
  world.dispose()
  expect(disposed).toBe(initial.geometries)
  expect(scene.children).toHaveLength(0)
  expect(scene.fog).toBe(null)
})

function project(p:Pose, camera:PerspectiveCamera, height=0){
  const {center,right}=road.sample(p.s)
  return new Vector3(center.x+right.x*p.d,center.y+p.h+height,center.z+right.z*p.d).project(camera)
}

it('急弯与坡顶跟拍可见左右车手、车轮和落地区，重新定位不沿用前局镜头',()=>{
  for(const ratio of [16/9,4/3,2.16]){
    const camera=new PerspectiveCamera(52,ratio)
    const rig=createCameraRig(camera,road)
    const s=initialRace(1,configFor(1))
    const r=s.riders[0]
    r.speed=62
    for(const start of [380,3430,4096,5079,5100,6800]){
      r.s=start;r.h=start===5100?1.1:0
      rig.update(s,1/60)
      camera.updateMatrixWorld()
      for(const dy of [0,1.8]){
        for(const off of [-2.4,0,2.4]){
          const v=project({...r,d:r.d+off},camera,dy)
          expect(Math.abs(v.x)).toBeLessThan(.97)
          expect(Math.abs(v.y)).toBeLessThan(.97)
          expect(v.z).toBeLessThan(1)
        }
      }
      const ahead=project({...r,s:r.s+45,h:0},camera)
      expect(Math.abs(ahead.y)).toBeLessThan(.82)
    }
    rig.dispose()
  }
})

it('分离后侧后方镜头同时包含车和人',()=>{
  const camera=new PerspectiveCamera(54,16/9)
  const rig=createCameraRig(camera,road)
  const s=initialRace(1,configFor(1))
  const r=s.riders[0]
  const person={s:4010,d:-1.5,h:0,yaw:0,speed:0}
  const bike={...person,s:4024,d:4.3}
  r.s=bike.s
  r.recovery={phase:'run',person,bike,start:person,elapsed:0,duration:2}
  rig.update(s,.016)
  camera.updateMatrixWorld()
  for(const p of [person,bike]){
    for(const h of [0,1.7]){
      const v=project(p,camera,h)
      expect(Math.abs(v.x)).toBeLessThan(.93)
      expect(Math.abs(v.y)).toBeLessThan(.93)
      expect(v.z).toBeLessThan(1)
    }
  }
})
