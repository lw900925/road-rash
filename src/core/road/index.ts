import { courseLength } from '../../config/catalog'
import { neon } from '../../config/tracks/neon'
import { highland } from '../../config/tracks/highland'
import { snow } from '../../config/tracks/snow'
import { sunset } from '../../config/tracks/sunset'
import type { Road, RoadSample, Vec, Selection } from '../types'

export const FIRST_BEND_END = 640
const LENGTH = courseLength('sunset','quick')
const zones = [
  [0, '城镇外围'], [1000, '沙漠直道'], [3000, '红岩峡谷'],
  [5000, '山坡长下坡'], [6000, '暮色城镇']
] as const

// 控制点定义里程和目标朝向（弧度）。相邻同值之间保留直道。
type Profile = [number, number][]
const headings: Profile = [
  [0, 0], [340, 0], [FIRST_BEND_END, .29], [700, .29], [980, -.06],
  [1390, -.06], [1720, -.32], [1810, -.32], [2130, .06], [2480, .06],
  [2770, .26], [2950, .26], [3220, -.31], [3290, -.31], [3520, .38],
  [3600, .38], [3820, -.21], [3930, -.21], [4120, .42], [4160, .42],
  [4380, -.36], [4500, -.36], [4770, .2], [4800, .2], [4990, .02],
  [5300, .02], [5630, -.34], [5730, -.34], [6060, .19], [6260, .19],
  [6500, -.2], [6650, -.2], [7000, .22], [7120, .22], [7400, 0], [LENGTH, 0]
]
const slopes: Profile = [
  [0, 0], [110, 0], [390, .026], [750, -.019], [1090, 0], [1430, .022],
  [1690, -.028], [2010, .034], [2120, .034], [2200, -.031], [2570, 0],
  [3110, .038], [3510, .012], [3850, -.015], [4360, .04], [4650, .016],
  [4980, .067], [5068, .067], [5092, -.074], [5280, -.074], [5510, -.032],
  [5700, -.061], [6040, 0], [6330, .024], [6610, -.02], [7140, .018],
  [7390, 0], [LENGTH, 0]
]
const widths: Profile = [
  [0, 14.4], [2740, 14.4], [3000, 12.6], [4780, 12.6],
  [5000, 13.8], [5850, 13.8], [6110, 15.2], [LENGTH, 15.2]
]

// 两端变化率为零，入弯、出弯和变坡都不会突然改变方向。
function at(s: number, keys: Profile) {
  const i = keys.findIndex(([end], index) => index > 0 && s <= end)
  const [start, from] = keys[i - 1], [end, to] = keys[i]
  const t = Math.PI * (s - start) / (end - start)
  return {
    value: from + (to - from) * (1 - Math.cos(t)) / 2,
    derivative: Math.sin(t) * Math.PI * (to - from) / (2 * (end - start))
  }
}

function tangent(heading: number, slope: number): Vec {
  const c = Math.cos(slope)
  return { x: Math.sin(heading) * c, y: Math.sin(slope), z: -Math.cos(heading) * c }
}

// 对单位切向量沿道路弧长积分，中心坐标的导数在每个采样接缝连续。
function integrate(center: Vec, f0: Vec, f1: Vec, t: number): Vec {
  const b = .5 * t * t, a = t - b
  return {
    x: center.x + a * f0.x + b * f1.x,
    y: center.y + a * f0.y + b * f1.y,
    z: center.z + a * f0.z + b * f1.z
  }
}

function buildPath() {
  const path = []
  let center = { x: 0, y: 0, z: 0 }
  let last = tangent(0, 0)
  for (let s = 0; s <= LENGTH; s++) {
    const {value: heading, derivative: curvature} = at(s, headings)
    const slope = at(s, slopes).value, forward = tangent(heading, slope)
    if (s > 0) center = integrate(center, last, forward, 1)
    path.push({center, forward, heading, curvature, slope, width: at(s, widths).value})
    last = forward
  }
  return path
}

let path: ReturnType<typeof buildPath> | undefined

export function createRoad(choice:Pick<Selection,'track'|'course'>={track:'sunset',course:'quick'}): Road {
  if(choice.track!=='sunset')return {neon,highland,snow}[choice.track](choice.course)
  if(choice.course!=='quick')return sunset(choice.course)
  // 路线数据只读，可跨比赛复用。每次采样都返回独立对象。
  const nodes = path ??= buildPath()
  return {
    track:'sunset',course:'quick',length:LENGTH,firstBendEnd:FIRST_BEND_END,
    landmarks:zones.map(([s,zone])=>({s,zone})),repairs:[],
    sample(s: number): RoadSample {
      const i = Math.min(LENGTH - 1, Math.max(0, Math.floor(s)))
      const a = nodes[i], b = nodes[i + 1], t = s - i
      const heading = a.heading + (b.heading - a.heading) * t
      const slope = a.slope + (b.slope - a.slope) * t
      const curvature = a.curvature + (b.curvature - a.curvature) * t
      const width = a.width + (b.width - a.width) * t
      let zone: string = zones[0][1]
      for (const [start, name] of zones) {
        if (s < start) break
        zone = name
      }
      return {
        s, zone, center: integrate(a.center, a.forward, b.forward, t),
        forward: tangent(heading, slope), right: {x: Math.cos(heading), y: 0, z: Math.sin(heading)},
        heading, curvature, slope, width, shoulder: 1.4, surface: 'asphalt',
        safe: Math.abs(curvature) < .0045 && (s < 5040 || s > 5240)
      }
    }
  }
}
