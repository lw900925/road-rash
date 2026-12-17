import { bikes } from '../../config/catalog'
import { DT, type Contact, type RiderState, type Road, type TrafficState } from '../types'

type Body = RiderState | TrafficState
const isRider = (v:Body):v is RiderState => 'stamina' in v
const extents = (v:Body) => isRider(v) ? bikes[v.bike] : v
const unavailable = (v:Body) => isRider(v) && (v.recovery !== null || v.finishTime !== null || !!v.retired)
const lerp = (a:number, b:number, at:number) => a + (b - a) * at

// 在两个车体的局部前向和侧向上分别求重叠时间区间，再和高度区间求交。
// 固定步内取中点朝向，沿线性相对位移扫掠，避免两个对象交叉后错过接触。
function sweep(a:Body, b:Body, endA:Body, endB:Body):Contact | null {
  const ds = b.s - a.s, dd = b.d - a.d, dh = b.h - a.h
  const vs = endB.s - endA.s - ds, vd = endB.d - endA.d - dd, vh = endB.h - endA.h - dh
  const sizeA = extents(a), sizeB = extents(b)
  const range = (sizeA.length + sizeA.width + sizeB.length + sizeB.width) / 2
  if (Math.abs(ds) > range + Math.abs(vs) || Math.abs(dd) > range + Math.abs(vd)) return null

  let enter = 0, exit = 1, normal = 0, closest = -Infinity
  function intersect(x:number, delta:number, radius:number) {
    if (Math.abs(delta) < 1e-10) return Math.abs(x) <= radius
    const centerTime = -x / delta, halfTime = radius / Math.abs(delta)
    const start = centerTime - halfTime
    if (start > closest) {
      closest = start
      normal = Math.abs(delta) / DT
    }
    enter = Math.max(enter, start)
    exit = Math.min(exit, centerTime + halfTime)
    return enter <= exit
  }
  if (!intersect(dh + (sizeB.height - sizeA.height) / 2, vh, (sizeA.height + sizeB.height) / 2)) return null
  const yawA = (a.yaw + endA.yaw) / 2, yawB = (b.yaw + endB.yaw) / 2
  const c = Math.abs(Math.cos(yawB - yawA)), s = Math.abs(Math.sin(yawB - yawA))
  function axes(yaw:number, length:number, width:number) {
    const f = Math.cos(yaw), r = Math.sin(yaw)
    return intersect(ds*f + dd*r, vs*f + vd*r, length/2) &&
           intersect(dd*f - ds*r, vd*f - vs*r, width/2)
  }
  if (!axes(yawA, sizeA.length + c*sizeB.length + s*sizeB.width, sizeA.width + s*sizeB.length + c*sizeB.width) ||
      !axes(yawB, sizeB.length + c*sizeA.length + s*sizeA.width, sizeB.width + s*sizeA.length + c*sizeA.width)) return null
  return {
    a:a.id, b:b.id, type:isRider(b) ? 'rider' : 'traffic', at:enter,
    side:dd + vd*enter < 0 ? 'left' : 'right',
    relativeSpeed:Math.hypot(vs,vd,vh) / DT, normalSpeed:normal
  }
}

function boundaries(a:RiderState, end:Body, road:Road, out:Contact[], projectedD = end.d) {
  if (!road.endless && a.style !== 'police' && a.s < road.length && end.s >= road.length) {
    const at = (road.length - a.s) / (end.s - a.s)
    const speed = lerp(a.speed, end.speed, at)
    out.push({a:a.id,b:-1,type:'finish',at,side:'right',relativeSpeed:speed,normalSpeed:speed})
  }
  const from = road.sample(a.s), to = road.sample(end.s)
  const half = bikes[a.bike].width/2
  const limit = to.width/2 + to.shoulder - half
  if (Math.abs(projectedD) < limit - 1e-8) return
  const side = projectedD < 0 ? 'left' : 'right'
  const dist = from.width/2 + from.shoulder - half - (projectedD < 0 ? -a.d : a.d)
  // 使用未截断的步末投影。若改用裁过的 d，本步内的所有首次撞栏都会被排在步尾。
  const overrun = Math.abs(projectedD) - limit
  const at = dist <= 0 ? 0 : Math.min(1, dist / Math.max(dist, dist + overrun))
  const normalSpeed = Math.max(Math.abs(projectedD - a.d) / DT, Math.abs(a.speed * Math.sin(a.yaw) + a.skid))
  out.push({a:a.id,b:-1,type:'rail',at,side,relativeSpeed:lerp(a.speed,end.speed,at),normalSpeed})
}

export function contacts(
  before:ReadonlyArray<Body>, after:ReadonlyArray<Body>, road:Road,
  projectedD?:ReadonlyMap<number, number>
):Contact[] {
  const out:Contact[] = []
  const current = new Map(after.map(v => [v.id,v]))
  for (const a of before) {
    const endA = current.get(a.id)
    if (!isRider(a) || !endA || unavailable(a) || unavailable(endA)) continue
    boundaries(a,endA,road,out,projectedD?.get(a.id))
    for (const b of before) {
      if (isRider(b) && b.id <= a.id) continue
      const endB = current.get(b.id)
      if (!endB || unavailable(b) || unavailable(endB)) continue
      const contact = sweep(a,b,endA,endB)
      if (contact) out.push(contact)
    }
  }
  // 同刻接触先于冲线，使本步发生严重摔车的车手失去冲线资格。
  return out.sort((a,b) => a.at - b.at || Number(a.type==='finish') - Number(b.type==='finish') ||
    a.a - b.a || a.b - b.b)
}
