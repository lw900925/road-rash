import { FIRST_BEND_END } from '../road'
import { DT, type RaceState, type Road, type TrafficState } from '../types'

// 远雾在约 465 米处遮住路面，车辆在更远处加入。本阶段社会车不变道，留出中央两车道。
const VISIBLE = 480
const LANE_FRACTION = .367
const colors = [0xd9d5c3, 0x61a8a9, 0xe68d45, 0xb84d45, 0x48769b, 0xd7c489]

function random(state:RaceState) {
  const next = (Math.imul(state.random.traffic, 1664525) + 1013904223) >>> 0
  state.random.traffic = next
  return next / 4294967296
}

/** 在预计相遇前预留横移时间。外车道固定，整段中央的通行宽度都有下界。 */
function canJoin(state:RaceState, road:Road, car:TrafficState) {
  const p = state.riders[0]
  if (p.recovery || p.protection > 0 || car.s > road.length - 70) return false
  if (state.riders.some(r => r.finishTime === null && Math.abs(r.s-car.s) < 100)) return false
  if (state.traffic.some(c => Math.abs(c.s-car.s) < 85)) return false
  const approach = Math.max(36, p.speed) - car.speed
  const meetIn = (car.s-p.s)/approach
  const meetAt = car.s + car.speed*meetIn
  if (meetAt < FIRST_BEND_END + 80 || meetAt > road.length - 100) return false
  const lane = road.sample(car.s)
  if (!lane.safe || Math.abs(lane.curvature) > .0035) return false
  for (let s = meetAt-100; s <= meetAt+50; s+=15) {
    const point = road.sample(s)
    const middle = point.width*LANE_FRACTION - car.width/2
    if (!point.safe || Math.abs(point.curvature) > .0038 || middle < 3) return false
    // 即使从路肩起步，也须能在接触前横移到无社会车的走廊。
    if (Math.abs(p.d) > middle - .75 + Math.max(0,meetIn-1)*2) return false
  }
  return true
}

export function createTraffic(road:Road) {
  let id = 1000
  let next = 0
  return (state:RaceState) => {
    if (state.phase !== 'racing') return
    const player = state.riders[0]
    for (const car of state.traffic) {
      car.s += car.speed * DT
      car.d = Math.sign(car.speed) * road.sample(car.s).width * LANE_FRACTION
    }
    state.traffic = state.traffic.filter(c => c.s > player.s-120 && c.s < road.length+VISIBLE)
    if (player.s < next || state.traffic.length >= 8) return

    // 同向车与对向车轮流进入。相同流向采用同一速度，避免慢车在视野外相互穿过。
    const speed = id%2 === 0 ? 20 : -24
    const s = player.s + VISIBLE + 70
    const pickup = random(state) < .35
    const car:TrafficState = {
      id, s, speed, d:Math.sign(speed)*road.sample(s).width*LANE_FRACTION, h:0, yaw:0,
      kind:pickup ? 'pickup':'sedan', width:pickup ? 2.04:1.86,
      height:pickup ? 1.78:1.43, length:pickup ? 5.1:4.55,
      color:colors[Math.floor(random(state)*colors.length)]
    }
    if (!canJoin(state, road, car)) {
      next = player.s + 28
      return
    }
    state.traffic.push(car)
    id++
    next = player.s + 225 + 130*random(state)
  }
}
