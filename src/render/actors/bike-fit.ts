import { bikes } from '../../config/catalog'
import type { BikeId } from '../../core/types'
import type { XYZ } from './shapes'

/**
 * 机车局部坐标以两轮中点的路面为原点。握把是转向架的子件，
 * 因此只把它的前后偏移转换到前轴坐标，骑手和车模用同一组挂点。
 */
function fit(id:BikeId, saddle:XYZ, barY:number, barZ:number, peg:XYZ,
    bend:number, frontWidth:number, rearWidth:number, tail:XYZ) {
  const {wheelbase,radius,width}=bikes[id]
  const axle=wheelbase/2
  return {
    id, axle, radius, saddle, bend, frontWidth, rearWidth, tail,
    headstock:[0,0,-axle] as XYZ,
    grip:(side:number):XYZ=>[side*(width/2-.047),barY,barZ+axle],
    footpeg:(side:number):XYZ=>[side*peg[0],peg[1],peg[2]]
  }
}

// 座面、把高与前后位、脚踏、俯身角、前后胎半宽、尾灯外沿。
export const mounts={
  flame:fit('flame',[0,.804,.206],1.015,-.4,  [.221,.344,.138],.58, .069,.107,[.127,.846,.839]),
  storm:fit('storm',[0,.684,.224],1.021,-.302,[.242,.285,-.14],.295,.079,.128,[.098,.698,1.035]),
  shadow:fit('shadow',[0,.812,.238],.94,-.456,[.215,.378,.215],.856,.065,.118,[.118,.983,.813]),
  eagle:fit('eagle',[0,.927,.145],1.149,-.36, [.207,.394,.071],.46, .055,.081,[.089,.929,.956]),
  aurora:fit('aurora',[0,.847,.21],1.106,-.36,[.248,.369,.084],.53, .103,.138,[.142,.882,.912])
} satisfies Record<BikeId,ReturnType<typeof fit>>
export type Mounts = ReturnType<typeof fit>
