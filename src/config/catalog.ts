import type { BikeGeometry, BikeId, Course, Selection, TrackId } from '../core/types'

export const DEFAULT_SELECTION:Readonly<Selection> = Object.freeze({track:'sunset',course:'quick',bike:'flame'})
export const courses:Record<Course,string> = {express:'极速体验',quick:'快速竞速',long:'经典长途'}
export const tracks:Record<TrackId,{
  name:string; english:string; length:number; feature:string; recommend:BikeId; landmarks:string
}> = {
  sunset:{name:'夕阳公路',english:'SUNSET HIGHWAY',length:20000,feature:'开阔直道，峡谷弯后接长下坡',recommend:'flame',landmarks:'荒漠直道 · 红岩峡谷 · 暮色城镇'},
  neon:{name:'霓虹都市',english:'NEON CITY',length:22000,feature:'雨夜路滑，提前制动穿过慢车',recommend:'aurora',landmarks:'滨水大道 · 湿滑立交 · 高架灯拱'},
  highland:{name:'高原山地',english:'HIGHLAND PASS',length:25000,feature:'折返弯前收油，飞坡前对准落点',recommend:'eagle',landmarks:'松林 · 山脊飞坡 · 峡谷桥'},
  snow:{name:'雪山悬崖',english:'FROST RIDGE',length:28000,feature:'冰面上轻打方向，沿护栏提前选线',recommend:'aurora',landmarks:'雪松林 · 冰弯 · 风雪山口'}
}
export function courseLength(track:TrackId, course:Course) {
  return course==='long' ? tracks[track].length : course==='quick' ? 8000 : 4000
}
export function isOriginal({track,course}:Pick<Selection,'track'|'course'>) {
  return track==='sunset' && course==='quick'
}
interface BikeSpec extends BikeGeometry {
  id:BikeId; name:string; color:number; note:string
  /** 分别为极速、加速、操控、耐撞、氮气的相对评分。 */
  ratings:readonly [number,number,number,number,number]
}
const origin={x:0,y:0,z:0}
export const bikes:Record<BikeId,BikeSpec> = {
  flame:{id:'flame',name:'烈焰街车',color:0xff4524,ratings:[75,75,75,75,75],note:'出弯稳定，极速与耐撞均无特长',wheelbase:1.45,radius:.33,width:.76,length:2.12,height:1.55,origin},
  storm:{id:'storm',name:'暴风重机',color:0xf6a329,ratings:[65,60,60,100,75],note:'耐撞、争位稳，起步和换向偏慢',wheelbase:1.63,radius:.34,width:.84,length:2.32,height:1.51,origin},
  shadow:{id:'shadow',name:'影刃超跑',color:0x7b60ed,ratings:[100,90,65,45,95],note:'极速和冲刺出色，碰撞代价高',wheelbase:1.4,radius:.32,width:.71,length:2.06,height:1.43,origin},
  eagle:{id:'eagle',name:'山鹰越野',color:0x8ace36,ratings:[65,80,95,70,60],note:'换向灵敏，落地稳，长直道吃亏',wheelbase:1.49,radius:.37,width:.79,length:2.24,height:1.68,origin},
  aurora:{id:'aurora',name:'极光战车',color:0x13cee0,ratings:[70,80,80,85,55],note:'湿路和冰面易控制，氮气爆发偏弱',wheelbase:1.53,radius:.35,width:.83,length:2.25,height:1.59,origin}
}
