import { expect, it } from 'vitest'
import { createRoad, FIRST_BEND_END } from '../src/core/road'

const road = createRoad()

it('首赛路线为五段，起终点外保留发车和远景空间', () => {
  expect(road.length).toBe(8000)
  expect([0,1000,3000,5000,6000].map(s=>road.sample(s).zone))
    .toEqual(['城镇外围','沙漠直道','红岩峡谷','山坡长下坡','暮色城镇'])
  expect(road.sample(-6).center.z).toBe(6)
  expect(road.sample(8100).center.z).toBeCloseTo(road.sample(8000).center.z - 100)
  expect(road.sample(200).curvature).toBe(0)
  expect(road.sample(500).curvature).toBeGreaterThan(0)
  expect(road.sample(FIRST_BEND_END).curvature).toBeCloseTo(0)
  expect(road.sample(830).curvature).toBeLessThan(0)
  expect(road.sample(5040).slope).toBeGreaterThan(0)
  expect(road.sample(5100).slope).toBeLessThan(0)
  expect(road.sample(5100).safe).toBe(false)
})

it('按每米步长检查全程弧长、接缝、法向与宽度', () => {
  let prior = road.sample(0)
  let error = 0, turn = 0, pitch = 0, taper = 0
  for (let i = 1; i <= road.length; ++i) {
    const p = road.sample(i)
    const { x, y, z } = p.center
    const ds = Math.hypot(x-prior.center.x,y-prior.center.y,z-prior.center.z)
    error = Math.max(error, Math.abs(ds-1),
      Math.abs(p.forward.x*p.right.x + p.forward.z*p.right.z),
      Math.abs(Math.hypot(p.forward.x,p.forward.y,p.forward.z)-1))
    turn = Math.max(turn, Math.abs(p.heading-prior.heading))
    pitch = Math.max(pitch, Math.abs(p.slope-prior.slope))
    taper = Math.max(taper, Math.abs(p.width-prior.width))
    prior=p
  }
  expect(error).toBeLessThan(.00002)
  expect(turn).toBeLessThan(.006)
  expect(pitch).toBeLessThan(.01)
  expect(taper).toBeLessThan(.02)
})
