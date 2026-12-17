import { buildRoad, type EndlessPool, type Segment } from '../../core/road/route'
import type { Course, Road } from '../../core/types'

const forest:Segment={
  zone:'山脚林地',length:1000,weather:.08,
  heading:[[0,0],[340,0],[640,-.32],[720,-.32],[1000,0]],
  slope:[[0,0],[320,0],[680,.048],[1000,0]]
}
const narrow={width:10.4,shoulder:1.1,pressure:.42}
const storm={surface:'ice',weather:1,sight:152,pressure:.34} as const
const sprint={zone:'雪峰冲刺',width:14.8,sight:460,pressure:1.15,weather:.05}

// 体验赛只有一次进冰。先在能看清路的地方收窄，再让风雪覆盖山口。
const express:Segment[]=[
  forest,
  {zone:'冰雪过渡',length:440,width:12.8,surface:'wet',weather:.34,sight:320,pressure:.65,
    heading:[[0,0],[220,.27],[440,0]],slope:[[0,0],[240,.052],[440,0]]},
  {zone:'悬崖窄路',length:680,...narrow,surface:'ice',weather:.6,sight:245,
    heading:[[0,0],[220,-.32],[490,.28],[680,0]],slope:[[0,0],[350,.045],[680,0]]},
  {zone:'风雪山口',length:520,...storm,width:11.4,
    heading:[[0,0],[250,.39],[520,0]],slope:[[0,0],[200,.04],[410,-.025],[520,0]]},
  {zone:'山口融雪带',length:460,surface:'wet',width:12.8,weather:.4,sight:305,pressure:.58,
    heading:[[0,0],[220,-.31],[460,0]]},
  {...sprint,length:900,heading:[[0,0],[220,.29],[540,0],[900,0]],
    slope:[[0,0],[260,-.035],[650,0],[900,0]]}
]

const quick:Segment[]=[
  forest,
  {zone:'松林盘坡',length:650,width:13.6,weather:.15,
    heading:[[0,0],[180,.31],[450,-.38],[650,0]],slope:[[0,0],[300,.076],[650,0]]},
  {zone:'冰雪过渡',length:640,surface:'wet',width:13,weather:.42,sight:325,pressure:.72,
    heading:[[0,0],[260,.37],[490,0],[640,0]]},
  {zone:'蓝冰弯',length:870,surface:'ice',width:12,weather:.55,sight:280,pressure:.48,
    heading:[[0,0],[230,-.4],[570,.42],[870,0]],slope:[[0,0],[390,.052],[870,0]]},
  {zone:'融雪缓坡',length:740,surface:'wet',width:13.2,weather:.28,sight:360,pressure:.8,
    heading:[[0,0],[320,.3],[640,0],[740,0]],slope:[[0,0],[390,-.038],[740,0]]},
  {zone:'悬崖窄路',length:920,...narrow,surface:'wet',weather:.46,sight:290,
    heading:[[0,0],[240,-.42],[580,.44],[920,0]],slope:[[0,0],[400,.069],[920,0]]},
  {zone:'冰封悬崖',length:740,...narrow,surface:'ice',weather:.71,sight:215,
    heading:[[0,0],[200,.34],[520,-.4],[740,0]]},
  {zone:'风雪山口',length:760,...storm,width:11.6,
    heading:[[0,0],[190,-.26],[520,.31],[760,0]],slope:[[0,0],[260,.048],[560,-.034],[760,0]]},
  {zone:'山口融雪带',length:480,surface:'wet',width:12.8,weather:.35,sight:310,pressure:.58,
    heading:[[0,0],[240,-.27],[480,0]]},
  {...sprint,length:1200,heading:[[0,0],[220,.23],[580,-.33],[820,0],[1200,0]],
    slope:[[0,0],[440,-.05],[920,0],[1200,0]]}
]

const long:Segment[]=[
  forest,
  {zone:'山脚林地 · 松林盘坡',length:4000,weather:.17,sight:405,
    heading:[[0,0],[340,.52],[510,.52],[950,-.54],[1420,.45],[1780,0],[2150,0],[2480,-.65],[2910,.34],[3150,.34],[3620,-.49],[4000,0]],
    slope:[[0,0],[540,.065],[1160,.014],[1500,-.039],[2040,.046],[2740,.024],[3320,.062],[4000,0]]},
  // 5～11 公里先湿后冰。出弯后铺开路面，维修点前后留出 580 米直路。
  {zone:'冰雪过渡',length:1500,width:13.4,surface:'wet',weather:.35,sight:350,pressure:.78,
    heading:[[0,0],[380,-.43],[870,.46],[1080,.46],[1400,0],[1500,0]],
    slope:[[0,0],[600,.045],[920,.015],[1260,.047],[1500,0]]},
  {zone:'蓝冰弯',length:2000,width:12.4,surface:'ice',weather:.52,sight:285,pressure:.46,
    heading:[[0,0],[280,-.41],[700,.48],[810,.48],[1250,-.52],[1660,.45],[2000,0]],
    slope:[[0,0],[480,.044],[850,.021],[1310,-.028],[1730,.037],[2000,0]]},
  {zone:'融雪缓坡',length:2500,width:13.8,surface:'wet',weather:.29,sight:375,pressure:.84,
    heading:[[0,0],[260,.34],[540,0],[1120,0],[1490,-.52],[1840,.34],[2080,.34],[2500,0]],
    slope:[[0,0],[290,-.025],[540,0],[1120,0],[1510,.061],[2220,.035],[2500,0]]},
  // 11～17 公里在护栏内先熟悉路宽，再进背阴冰弯。
  {zone:'护栏窄路',length:2000,...narrow,surface:'wet',weather:.4,sight:320,
    heading:[[0,0],[440,-.61],[860,.42],[1300,-.51],[1420,-.51],[1760,.29],[2000,0]],
    slope:[[0,0],[310,.065],[850,.042],[1400,.071],[1750,.041],[2000,0]]},
  {zone:'冰封悬崖',length:1800,...narrow,surface:'ice',weather:.64,sight:255,
    heading:[[0,0],[260,.43],[680,-.56],[1090,.38],[1470,-.42],[1800,0]],
    slope:[[0,0],[390,.046],[900,-.029],[1320,.041],[1800,0]]},
  {zone:'悬崖回廊',length:2200,...narrow,surface:'wet',weather:.39,sight:310,
    heading:[[0,0],[310,-.48],[520,-.48],[920,.51],[1300,-.41],[1740,.49],[1880,.49],[2200,0]],
    slope:[[0,0],[430,.05],[1030,.016],[1460,-.043],[1820,.034],[2200,0]]},
  // 17～23 公里山口前的平台有第二处维修点，暴雪留在维修结束后的宽弯。
  {zone:'山口平台',length:2400,width:13,surface:'wet',weather:.53,sight:265,pressure:.65,
    heading:[[0,0],[360,.49],[820,-.44],[1320,0],[1960,0],[2170,.23],[2400,0]],
    slope:[[0,0],[480,.065],[920,.028],[1320,0],[1960,0],[2200,.037],[2400,0]]},
  {zone:'风雪山口',length:2000,...storm,width:11.8,
    heading:[[0,0],[350,-.48],[790,.42],[980,.42],[1460,-.52],[1590,-.52],[2000,0]],
    slope:[[0,0],[460,.04],[1010,.03],[1460,-.032],[2000,0]]},
  {zone:'山口融雪带',length:1600,width:12.6,surface:'wet',weather:.38,sight:320,pressure:.62,
    heading:[[0,0],[310,.39],[750,-.46],[1190,.33],[1600,0]],
    slope:[[0,0],[430,-.042],[810,.025],[1130,-.052],[1600,0]]},
  // 23～28 公里恢复视距，长下坡后留直路冲线。
  {...sprint,length:5000,
    heading:[[0,0],[470,-.53],[740,-.53],[1260,.48],[1730,0],[2180,0],[2530,.44],[3020,-.57],[3620,.47],[3860,.47],[4320,0],[5000,0]],
    slope:[[0,0],[530,-.055],[1100,-.025],[1530,.028],[2310,-.068],[2990,-.024],[3510,.034],[4070,-.037],[4460,0],[5000,0]]}
]

export function snow(course:Course):Road {
  return buildRoad('snow',course,{express,quick,long}[course],640)
}

export const snowPool:EndlessPool={
  start:forest,service:'雪松驿站',
  open:[[quick[1]],[quick[2]],[quick[4]],[quick[8]],[long[4]]],
  technical:[[express[2]],[express[3]],[quick[3]],[quick[5]],[quick[6]],[quick[7]],[long[3]]]
}
