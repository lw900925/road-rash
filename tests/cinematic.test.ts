import {expect,it} from 'vitest'
import {PerspectiveCamera,Vector3} from 'three'
import {rider} from '../src/config/race'
import {createRoad} from '../src/core/road'
import type {Result} from '../src/core/types'
import {defaults} from '../src/platform/profile'
import {createCinematic} from '../src/render/camera/cinematic'
import {poseSample,straight} from './fixtures/race'

function end(reason:Result['reason']){
  const s=poseSample()
  s.phase='finished'
  s.time=42
  s.result={raceId:s.raceId, reason, rank:reason==='finish'?2:null, time:s.time,
    distance:s.riders[0].s, maxSpeed:45, hits:1, crashes:0, knockdowns:0,
    nearMisses:0, maxStars:0, bestCombo:0, policeKnockdowns:0, retirements:[]}
  return s
}

it('完赛用副本续驶、转轮及循环换镜，暂停重绘保持演出时刻',()=>{
  const source=end('finish'), frozen=structuredClone(source)
  const camera=new PerspectiveCamera(58,16/9)
  const cinema=createCinematic(camera,straight,source,0)
  const shot=()=>cinema.info().cinematicShot
  cinema.update(0,defaults,false)
  expect(shot()).toBe('follow')
  const view=cinema.update(1.4,defaults,false)
  expect(shot()).toBe('roadside')
  expect(view.result).toEqual(source.result)
  expect(view.result).not.toBe(source.result)
  expect(view.riders[0].s).toBeGreaterThan(source.riders[0].s)
  expect(view.riders[0].wheelDistance).toBeGreaterThan(source.riders[0].wheelDistance)
  const pos=camera.position.clone()
  const snapshot=structuredClone(view)
  expect(cinema.update(0,defaults,false)).toEqual(snapshot)
  expect(camera.position).toEqual(pos)
  expect(cinema.info().cinematicTime).toBe(1.4)
  cinema.update(1.6,defaults,false)
  expect(shot()).toBe('front')
  cinema.update(3,defaults,false)
  expect(shot()).toBe('wide')
  cinema.update(3.1,defaults,false)
  expect(shot()).toBe('roadside')
  expect(source).toEqual(frozen)
})

it('损坏滑停后轮速和转速归零，被捕保持警摩在车手周围',()=>{
  const dead=end('broken')
  dead.riders[0].speed=0
  const camera=new PerspectiveCamera(58,16/9)
  const slide=createCinematic(camera,straight,dead,35)
  const first=slide.update(.4,defaults,false)
  expect(first.riders[0].speed).toBeGreaterThan(10)
  expect(first.riders[0].recovery?.phase).toBe('roll')
  expect(first.riders[1].s).toBeGreaterThan(dead.riders[1].s)
  const stopped=slide.update(5,defaults,false)
  expect(stopped.riders[0].recovery?.elapsed).toBe(stopped.riders[0].recovery?.duration)
  expect(stopped.riders[0].speed).toBe(0)
  expect(stopped.riders[0].rpm).toBeLessThan(.01)
  const position=stopped.riders[0].s
  expect(slide.update(3,defaults,false).riders[0].s).toBe(position)
  expect(dead.riders[0].recovery).toBeNull()

  const arrested=end('arrested')
  arrested.riders[0].speed=0
  arrested.police=[{...rider(101),s:43,d:-3,duty:'pursuit'},{...rider(102),s:47,d:3,duty:'pursuit'}]
  const capture=createCinematic(camera,straight,arrested,11)
  const slowing=capture.update(.24,defaults,false).riders[0]
  expect(slowing.s).toBeGreaterThan(arrested.riders[0].s)
  expect(slowing.speed).toBeGreaterThan(0)
  expect(slowing.speed).toBeLessThan(11)
  const posed=capture.update(4,defaults,false)
  expect(posed.riders[0].speed).toBe(0)
  expect(posed.riders[0].s).toBeCloseTo(arrested.riders[0].s+11*.85/2)
  expect(arrested.riders[0].speed).toBe(0)
  expect(capture.info().cinematicShot).toBe('arrest')
  for(const p of posed.police){
    expect(p.speed).toBe(0)
    expect(p.duty).toBe('pursuit')
    expect(Math.abs(p.s-posed.riders[0].s)).toBeLessThan(7)
  }
  expect(posed.police[0].d).not.toBe(posed.police[1].d)
  expect(arrested.police[0].s).toBe(43)
})

it('四条赛道的终局镜头在横屏留出结果卡，低动态不切镜并固定视野',()=>{
  for(const track of ['sunset','neon','highland','snow'] as const){
    const road=createRoad({track,course:'express'})
    for(const ratio of [16/9,2.16]){
      const source=end('finish')
      Object.assign(source.riders[0],{s:road.length,speed:55,d:-2.7})
      const camera=new PerspectiveCamera(58,ratio)
      const cinema=createCinematic(camera,road,source,0)
      for(let i=0;i<240;i++){
        const view=cinema.update(1/24,defaults,false), player=view.riders[0]
        const lane=road.sample(player.s)
        camera.updateMatrixWorld()
        for(const height of [.2,1.55]){
          const pixel=new Vector3().copy(lane.center).addScaledVector(lane.right,player.d)
          pixel.y+=player.h+height
          pixel.project(camera)
          expect(pixel.x).toBeGreaterThan(i>15?.2:-.16)
          expect(pixel.x).toBeLessThan(.97)
          expect(Math.abs(pixel.y)).toBeLessThan(.97)
          expect(pixel.z).toBeLessThan(1)
        }
      }
      cinema.update(5,{...defaults,dynamicFov:false},false)
      expect(cinema.info().cinematicShot).toBe('steady')
      expect(camera.fov).toBe(58)
      cinema.update(0,defaults,true)
      expect(cinema.info().cinematicShot).toBe('steady')
    }
  }
})
