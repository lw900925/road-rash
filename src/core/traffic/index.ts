import { isOriginal } from '../../config/catalog'
import { contest } from '../rivals/roadcraft'
import { FRONT, intensity } from '../rivals/endless'
import { DT, type RaceState, type Road, type TrafficState } from '../types'
import { hasRoute, LANE_FRACTION } from './route'

export { createPasses } from './passes'

// 车辆在远雾外入场。外侧行驶线随道路收放，保留中间的通行空间。
const VISIBLE=480
const colors=[0xd9d5c3,0x61a8a9,0xe68d45,0xb84d45,0x48769b,0xd7c489]
const models={
  sedan:{width:1.86,height:1.43,length:4.55,pace:23},
  pickup:{width:2.04,height:1.78,length:5.1,pace:20},
  truck:{width:2.46,height:3.35,length:8.4,pace:16}
}
const density={
  casual:{space:260,truck:.12,cap:5},
  standard:{space:165,truck:.24,cap:8},
  challenge:{space:105,truck:.33,cap:10}
}

function random(state:RaceState) {
  const next=(Math.imul(state.random.traffic,1664525)+1013904223)>>>0
  state.random.traffic=next
  return next/4294967296
}

function canJoin(state:RaceState,road:Road,car:TrafficState) {
  const p=state.riders[0]
  if(car.s>road.length-70 || state.traffic.some(c=>Math.abs(c.s-car.s)<75)) return false
  const lane=road.sample(car.s), adapt=!isOriginal(state.config)
  if(adapt && contest(lane)<.6)return false
  if(!lane.safe || Math.abs(lane.curvature)>.0035) return false
  const bikes=[...state.riders,...state.police]
  if(bikes.some(r=>!r.retired && r.finishTime===null && Math.abs(r.s-car.s)<Math.max(70,(r.speed-car.speed)*1.5))) return false

  // 起步/减速时按恢复巡航后的位置预测。遇到坡顶、盲弯和高压追捕组合就延后生成。
  const speed=Math.max(44,p.speed)
  const meetIn=(car.s-p.s)/(speed-car.speed)
  const meetAt=p.s+speed*meetIn
  if(meetAt<(road.firstBendEnd??640)+80 || meetAt>road.length-100) return false
  // 生成位置和预计会车位置都要避开维修区，已在场内的车辆正常通过。
  if(state.repairs.some(point=>Math.abs(point.s-meetAt)<110 || Math.abs(point.s-car.s)<110))return false
  const pressure=state.police.some(r=>r.duty==='pursuit' && Math.abs(r.s-p.s)<65)
  for(let s=meetAt-105;s<=meetAt+60;s+=15) {
    const point=road.sample(s)
    if(adapt && (contest(point)<.6 || (point.sight??425)<(speed-car.speed)*1.6+30))return false
    if(!point.safe || Math.abs(point.curvature)>(pressure?.0025:.0038) ||
       point.width*LANE_FRACTION-car.width/2<3) return false
  }
  return hasRoute(state,road,car,speed,meetIn+1)
}

/** 同向车辆靠近慢车时提前降速，避免车速差造成追尾或车身相穿。 */
function advanceCars(state:RaceState,road:Road,cruise?:WeakMap<TrafficState,number>) {
  for(const car of state.traffic) {
    const sign=Math.sign(car.speed)
    if(cruise) {
      const pace=cruise.get(car)??Math.abs(car.speed)
      if(!cruise.has(car))cruise.set(car,pace)
      // 进入湿滑弯或窄路先平滑减速，离开后逐渐恢复初始巡航。
      const lane=road.sample(car.s+car.speed*1.6)
      const grip=lane.grip??1
      const curve=Math.sqrt(7*grip/Math.max(Math.abs(lane.curvature),.0001))
      const target=Math.min(curve,pace*(.75+.25*Math.min(1,contest(lane))))
      car.speed+=sign*Math.max(-4*DT,Math.min(2*DT,target-Math.abs(car.speed)))
    }
    for(const front of state.traffic) {
      const gap=sign*(front.s-car.s)-(car.length+front.length)/2
      if(sign*front.speed<=0 || gap<0) continue
      const closing=sign*(car.speed-front.speed)
      if(closing>0 && gap<14+closing*2) {
        car.speed-=sign*Math.min(closing,6*DT)
      }
    }
  }
  for(const car of state.traffic) {
    car.s+=car.speed*DT
    car.d=Math.sign(car.speed)*road.sample(car.s).width*LANE_FRACTION
  }
  const origin=state.riders[0].s, limit=state.endless ? origin+FRONT : road.length+VISIBLE
  state.traffic=state.traffic.filter(c=>c.s>origin-120 && c.s<limit)
}

export function createTraffic(road:Road) {
  const cruise=new WeakMap<TrafficState,number>()
  let id=1000, next=0
  return (state:RaceState) => {
    if(state.phase!=='racing') return
    const adapt=!isOriginal(state.config)
    advanceCars(state,road,adapt?cruise:undefined)
    const p=state.riders[0], profile=density[state.config.difficulty]
    const scale=intensity(state)
    if(p.s<next || p.recovery || p.protection || state.traffic.length>=Math.ceil(profile.cap*scale)) return
    if(adapt && contest(road.sample(p.s))===0)return
    const roll=random(state)
    const kind=roll<profile.truck ? 'truck' : roll<profile.truck+.30 ? 'pickup' : 'sedan'
    const {width,length,height,pace}=models[kind]
    // 都市以同向慢车为主，其他路线保留双向交替入场。
    const sign=state.config.track==='neon' ? ((id-1000)%3===2 ? -1:1) : id%2===0 ? 1 : -1
    const speed=sign*(pace+(sign<0?3:0)+3*(random(state)-.5))
    const s=p.s+VISIBLE+70
    const car:TrafficState={
      id,s,speed,d:sign*road.sample(s).width*LANE_FRACTION,h:0,yaw:0,
      kind,width,length,height,color:colors[Math.floor(random(state)*colors.length)]
    }
    if(!canJoin(state,road,car)) {
      next=p.s+28
      return
    }
    state.traffic.push(car)
    id++
    const chasing=state.police.some(r=>r.duty==='pursuit' && Math.abs(r.s-p.s)<65)
    const rate=adapt ? Math.max(.4,contest(road.sample(s))) : 1
    next=p.s+profile.space/rate/scale+90*random(state)+(chasing?95:0)
  }
}
