import { expect, it } from 'vitest'
import {
  Fog, Group, HemisphereLight, LineSegments, Points, Scene, type BufferGeometry, type Mesh, type ShaderMaterial
} from 'three'
import { tracks } from '../src/config/catalog'
import { configFor, initialRace } from '../src/config/race'
import { createRoad } from '../src/core/road'
import type { Road, TrackId } from '../src/core/types'
import { createWorld } from '../src/render/world'
import { createClimate } from '../src/render/world/climate'
import { surface } from '../src/render/world/surface'

const base=createRoad()

// 用固定桩号分别跨过隧道和桥，避免美术测试依赖某一版赛道的弯道位置。
function testRoad(track:TrackId):Road {
  return {
    track, course:'long', length:tracks[track].length,
    landmarks:[{s:0,zone:'公路'},{s:200,zone:'桥面'},{s:300,zone:'公路'}],
    sample(s){
      const lane=base.sample(s)
      const snow=track==='snow', rain=track==='neon'
      return {...lane,zone:snow?'悬崖':'公路',sight:185,weather:snow||rain ? .8 : 0,
        section:s<200?0:s<300?1:2,bridge:s>=200&&s<300,tunnel:rain&&s>=60&&s<150,
        surface:snow?'ice':rain?'wet':'asphalt',
        grip:snow?1-.46*Math.min(1,Math.max(0,(s-100)/40)):rain ? .78 : 1}
    }
  }
}

it('抓地渐变在相邻块精确拼接，悬崖只在右侧下落，桥只保留到两侧路肩',()=>{
  const road=testRoad('snow')
  const a=surface(road,100,120),b=surface(road,120,140),bridge=surface(road,220,240)
  const before=a.getAttribute('pavement'),after=b.getAttribute('pavement')
  expect(before.getX(6)).toBe(1)
  expect(after.getX(6)).toBeCloseTo(.77)
  expect(after.getX(after.count-7)).toBeCloseTo(.54)
  expect(before.array.slice(-13*4)).toEqual(after.array.slice(0,13*4))
  const pos=b.getAttribute('position')
  expect(pos.getY(0)-pos.getY(12)).toBeGreaterThan(50)
  const indices=bridge.getIndex()!.array
  expect(indices).toHaveLength(10*4*6)
  expect(indices.every(i=>i%13>=4&&i%13<=8)).toBe(true)
  a.dispose();b.dispose();bridge.dispose()
})

it('临近隧道时平滑压暗，洞内停止降雨，离开后恢复环境光',()=>{
  const scene=new Scene(),root=new Group()
  const climate=createClimate(root,scene,testRoad('neon'),'full')
  const s=initialRace(1,configFor(1))
  const light=root.children.find(o=>o instanceof HemisphereLight)!
  const rain=root.getObjectByName('雨丝')!
  function level(meters:number){
    s.riders[0].s=meters
    climate.update(s)
    return light.intensity
  }
  const clear=level(0), entrance=level(54)
  expect(rain.visible).toBe(true)
  expect(entrance).toBeLessThan(clear)
  expect(level(55)).toBeLessThan(entrance)
  expect(level(90)).toBeLessThan(entrance)
  expect(rain.visible).toBe(false)
  expect(level(182)).toBe(clear)
  expect(rain.visible).toBe(true)
  climate.dispose()
})

for(const track of ['sunset','highland','neon','snow'] as const)it(track+' 长途分块共用天气、雾和动态终点，切换画质可回收',()=>{
  const road=testRoad(track)
  const scene=new Scene(),oldFog=new Fog(0,10,100)
  scene.fog=oldFog
  const s=initialRace(1,configFor(1,'standard',true,{track,course:'long',bike:'flame'}))
  const sizes:number[]=[]
  for(const quality of ['full','balanced','light'] as const) {
    s.riders[0].s=0
    s.time=0
    const world=createWorld(scene,road,quality)
    world.update(s)
    const initial=world.stats()
    const mesh=(name:string)=>scene.getObjectByName(name) as Mesh<BufferGeometry,ShaderMaterial>
    const deck=mesh('路面 0').material,uniforms=deck.uniforms
    expect(uniforms.finish.value).toBe(road.length)
    expect(uniforms.visibility.value).toBe(185)
    expect(uniforms.mist).toBe(mesh('沿途景物 0').material.uniforms.mist)
    expect(uniforms.mist.value).toEqual(scene.fog!.color.clone().convertLinearToSRGB())
    const flakes=scene.getObjectByName('飞雪'),drops=scene.getObjectByName('雨丝')
    expect(flakes instanceof Points).toBe(track==='snow')
    expect(drops instanceof LineSegments).toBe(track==='neon')
    const particles=(flakes??drops) as Points<BufferGeometry,ShaderMaterial> | LineSegments<BufferGeometry,ShaderMaterial> | undefined
    let disposed=0
    if(particles){
      sizes.push(particles.geometry.drawRange.count)
      particles.geometry.addEventListener('dispose',()=>disposed++)
      particles.material.addEventListener('dispose',()=>disposed++)
      expect(particles.material.uniforms.weather).toBe(uniforms.weather)
      world.update(s)
      expect(particles.material.uniforms.time.value).toBe(0)
    }
    for(const meters of [210,7820,road.length,0]){
      s.riders[0].s=meters
      s.time+=10
      world.update(s)
      expect(world.stats()).toEqual(initial)
      expect(mesh('路面 '+Math.floor(meters/120)*120).material).toBe(deck)
      if(particles){
        expect(particles.material.uniforms.time.value).toBe(s.time)
        expect(particles.material.uniforms.travel.value).toBe(meters)
      }
    }
    world.dispose()
    expect(disposed).toBe(particles?2:0)
    expect(scene.children).toHaveLength(0)
    expect(scene.fog).toBe(oldFog)
  }
  if(sizes.length){
    expect(sizes[1]).toBeLessThan(sizes[0])
    expect(sizes[2]).toBeLessThan(sizes[1])
  }
})


it('行驶时切档复用天气缓冲区、材质和已加载的路面',()=>{
  const scene=new Scene()
  const world=createWorld(scene,testRoad('neon'),'full')
  const s=initialRace(1,configFor(1))
  world.update(s)
  const deck=scene.getObjectByName('路面 0')
  const weather=scene.getObjectByName('雨丝') as LineSegments
  const geometry=weather.geometry
  const full=geometry.drawRange.count
  world.setQuality('light')
  world.update(s,1/60)
  expect(geometry.drawRange.count).toBeLessThan(full)
  expect(geometry.drawRange.count).toBeGreaterThan(3000)
  for(let i=0;i<180;i++)world.update(s,1/60)
  expect(geometry.drawRange.count).toBe(1440)
  expect(scene.getObjectByName('雨丝')).toBe(weather)
  expect(weather.geometry).toBe(geometry)
  expect(scene.getObjectByName('路面 0')).toBe(deck)
  s.riders[0].s=120
  world.update(s)
  expect(world.stats().blocks).toBe(5)
  expect(scene.getObjectByName('路面 0')).toBe(deck)
  world.dispose()
})
