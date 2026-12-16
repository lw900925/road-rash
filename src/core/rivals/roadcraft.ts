import { bikes } from '../../config/catalog'
import { cornerGrip } from '../physics'
import type { RiderState, Road, RoadSample } from '../types'

/** 两辆机车并排时刚好接触所需的横向中心距，避让余量由各行为决定。 */
export function bikeSpacing(a:RiderState,b:RiderState) {
  return (bikes[a.bike].width+bikes[b.bike].width)/2
}

/** 路段的主动靠近强度。只调整选线和增援，不取消已发生的近身动作。 */
export function contest(lane:RoadSample) {
  if(lane.landing) return 0
  const pressure=lane.pressure??1
  return !lane.safe || lane.width<10 || (lane.grip??1)<.65 || (lane.sight??425)<125
    ? Math.min(pressure,.4) : pressure
}

/**
 * 预判弯道时用轮胎实际抓地，留出横移余量。根据到每个采样点的剩余距离
 * 反算当前允许速度，给反应和刹车建立预留 0.25 秒，避免看见弯就全力刹停。
 */
export function readRoad(road:Road, r:RiderState, lane:RoadSample, ahead:RoadSample) {
  const speed=r.speed
  let capSquared=Infinity
  const grip=lane.grip??1
  const braking=11*grip
  function observe(point:RoadSample) {
    const curvature=Math.abs(point.curvature)
    const tire=cornerGrip(r.bike,point.grip)
    const curve=curvature>.0001 ? .86*tire/curvature : Infinity
    const sight=2*11*(point.grip??1)*Math.max(18,(point.sight??425)-12)
    const room=Math.max(0,point.s-r.s-speed*.25)
    capSquared=Math.min(capSquared,Math.min(curve,sight)+2*braking*room)
  }
  observe(lane)
  const mid=road.sample(r.s+speed*.65)
  observe(mid)
  observe(ahead)
  const sight=lane.sight??425
  if(speed*2<sight)observe(road.sample(r.s+speed*2))
  observe(road.sample(r.s+Math.min(sight,speed*3)))
  const pressure=Math.min(contest(lane),contest(mid),contest(ahead))
  const edge=Math.min(lane.width,mid.width,ahead.width)/2-bikes[r.bike].width/2-.45
  return {cap:Math.sqrt(capSquared),pressure,edge,boost:pressure>=.75 && capSquared>(speed+4)**2}
}
