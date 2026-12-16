import { BIKE } from '../../config/race'
import { DT, type InputFrame, type RiderState, type Road, type RoadSample } from '../types'

export { contacts } from './contacts'

const G = 9.81
const GRIP = 18.5
const MAX_SPEED = 51
// 警摩采用稍长的传动比。只改变动力曲线与高速阻力起点，仍须真实加速和制动。
export const PATROL_SPEED = 57
const BOOST_SPEED = 71
const SHIFT_SPEEDS = [13, 22, 31, 40, 52]
const clamp = (v:number, lo:number, hi:number) => Math.max(lo, Math.min(hi, v))
const follow = (v:number, target:number, tau:number) => target + (v - target) * Math.exp(-DT / tau)

// 低速受轴距与转向角限制，高速受轮胎侧向抓地限制。
function turnRate(speed:number) {
  return Math.min(speed * Math.tan(.22) / BIKE.wheelbase, .82, GRIP / Math.max(1, speed))
}

export function steeringForCurve(speed:number, curvature:number):number {
  return clamp(speed * curvature / Math.max(.0001, turnRate(speed)), -1, 1)
}

function throttleAndBrakes(r:RiderState, input:InputFrame, lane:RoadSample, shoulder:boolean) {
  const grounded = r.h === 0
  const brake = r.brake = clamp(input.brake, 0, 1)
  const throttle = r.throttle = brake > 0 ? 0 : clamp(input.throttle, 0, 1)
  const boostTime = input.nitro && !brake && grounded ? Math.min(r.nitro / 25, DT) : 0
  r.nitro = Math.max(0, r.nitro - boostTime * 25)
  if (r.nitro < 1e-8) r.nitro = 0
  r.boosting = boostTime > 0 && r.nitro > 0
  if (!grounded) return

  const v = r.speed
  let gear = 1
  while (gear <= SHIFT_SPEEDS.length && v >= SHIFT_SPEEDS[gear-1]) gear++
  const upshift = gear > r.gear
  r.gear = gear
  const threshold = SHIFT_SPEEDS[gear-1] ?? BOOST_SPEED
  r.rpm = follow(r.rpm, 1200 + 7500 * Math.min(1, v / threshold) + throttle * 380, upshift ? .028 : .08)
  const maxSpeed = r.style==='police' ? PATROL_SPEED : MAX_SPEED
  const pull = Math.max(0, 11.3 - 7 * v / maxSpeed) * throttle * (upshift ? .25 : 1)
  const drag = .9 + .0012 * v * v + (shoulder ? .6 + .105 * v : 0)
  const overrun = r.boosting ? 0 : Math.max(0, v - maxSpeed) * .48
  const accel = pull - drag - overrun - G * Math.sin(lane.slope) - 16 * brake
  r.speed = clamp(v + accel * DT + 12 * boostTime, 0, BOOST_SPEED)
  r.maxSpeed = Math.max(r.speed, r.maxSpeed)
}

// 从坡顶切线出发，按世界高度积分自由落体，再换算成相对当前路面的高度。
function fly(r:RiderState, lane:RoadSample, next:RoadSample) {
  const vy = r.h > 0 ? r.vy : (next.s - lane.s) * Math.sin(lane.slope) / DT
  const h = r.h + lane.center.y - next.center.y + (vy - G * DT / 2) * DT
  if (h > 1e-6) {
    r.h = h
    r.vy = vy - G * DT
  } else {
    r.h = 0
    r.vy = r.speed * Math.sin(next.slope)
  }
}

/**
 * 推进单车一个固定步，并返回护栏截断前的目标 d，用于计算真实撞栏时刻。
 * 事故计时、接触后果和冲线判定由比赛规则处理。
 */
export function drive(r:RiderState, input:InputFrame, road:Road):number {
  if (r.retired || r.recovery || r.finishTime !== null) return r.d
  const lane = road.sample(r.s)
  const shoulder = Math.abs(r.d) > lane.width / 2 || lane.surface === 'gravel'
  throttleAndBrakes(r, input, lane, shoulder)
  const steer = clamp(input.steer, -1, 1)
  r.steer = follow(r.steer, steer, steer === 0 ? .075 : .125)
  const grip = (shoulder ? .77 : 1) * (r.stun > 0 ? .38 : 1) * (r.h > 0 ? .12 : 1)
  const angular = r.steer * turnRate(r.speed) * grip
  const travel = r.speed * DT
  // 弯道内侧相同里程对应的实际距离较短。车头保持惯性，减去道路自身的转角。
  const nextS = r.s + travel * Math.cos(r.yaw) / Math.max(.8, 1 - r.d * lane.curvature)
  const next = road.sample(nextS)
  const yaw = clamp(r.yaw + angular * DT - (next.heading - lane.heading)
    - r.yaw * DT * (r.h > 0 ? .5 : 2.75), -.4, .4)
  const d = r.d + travel * Math.sin((r.yaw + yaw) * .5) + r.skid * DT
  const limit = next.width / 2 + next.shoulder - BIKE.width / 2
  r.d = clamp(d, -limit, limit)
  r.yaw = yaw
  if (Math.abs(d) > limit) {
    // 贴边后沿护栏滑行，允许下一步转向脱离。静止时不施加额外推力。
    r.speed = Math.max(0, r.speed * (1 - .11 * DT))
    if (r.yaw * d > 0) r.yaw *= .5
  }
  const vibration = shoulder ? Math.sin(r.wheelDistance * 1.7) * .013 : 0
  r.lean = follow(r.lean, clamp(.67 * Math.atan2(r.speed * angular, G) + vibration, -.68, .68), .13)
  fly(r, lane, next)
  r.s = nextS
  r.wheelDistance += travel
  return d
}
