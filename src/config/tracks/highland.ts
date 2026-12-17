import { buildRoad, type EndlessPool, type Profile, type Segment } from '../../core/road/route'
import type { Course, Road } from '../../core/types'

// 折返用两次反向回头弯完成。先在松林进入切线，避免为了缩短赛程加大曲率。
const express:Segment[]=[
  {zone:'河谷缓坡',length:800,width:14.8,pressure:1.1,
    heading:[[0,0],[340,0],[640,-.33],[800,-.33]],slope:[[0,0],[300,0],[800,.025]]},
  {zone:'松林爬升',length:480,width:13.6,pressure:.86,
    heading:[[0,-.33],[480,-.92]],slope:[[0,.025],[250,.063],[480,.044]]},
  {zone:'红岩折返',length:1320,width:12.4,pressure:.45,
    heading:[[0,-.92],[685,1.83],[710,1.83],[1320,-.56]],
    slope:[[0,.044],[410,.069],[790,.025],[1060,.048],[1320,0]]},
  {zone:'山脊飞坡',length:800,width:14.4,pressure:.6,landing:[286,556],
    heading:[[0,-.56],[220,.18],[566,.18],[792,0],[800,0]],
    slope:[[0,0],[232,.068],[328,.068],[353,-.077],[548,-.077],[800,0]]},
  {zone:'峡谷桥',length:400,bridge:true,pressure:1.05},
  {zone:'山口终点',length:200,width:15.2,pressure:1.15}
]

const quick:Segment[]=[
  {zone:'河谷缓坡',length:1500,width:15,pressure:1.12,
    heading:[[0,0],[340,0],[640,.32],[798,.32],[1220,-.34],[1500,-.34]],
    slope:[[0,0],[300,0],[680,.033],[1040,-.018],[1500,.03]]},
  {zone:'松林爬升',length:1500,width:13.4,pressure:.86,
    heading:[[0,-.34],[500,.5],[735,.5],[1360,-1.32],[1500,-1.32]],
    slope:[[0,.03],[390,.074],[825,.042],[1200,.068],[1500,.05]]},
  {zone:'红岩折返',length:1800,width:12.4,pressure:.45,
    heading:[[0,-1.32],[760,1.64],[894,1.64],[1690,-1.41],[1800,-1.41]],
    slope:[[0,.05],[460,.025],[940,.069],[1450,.032],[1800,.06]]},
  {zone:'山脊飞坡',length:1600,pressure:.64,landing:[684,960],
    heading:[[0,-1.41],[510,.21],[1010,.21],[1350,-.32],[1600,0]],
    slope:[[0,.06],[415,.02],[650,.068],[728,.068],[753,-.077],[963,-.077],[1275,-.032],[1600,0]]},
  {zone:'峡谷桥',length:800,bridge:true,pressure:1.05},
  {zone:'山口终点',length:800,width:15.2,pressure:1.2,
    heading:[[0,0],[310,.34],[600,0],[800,0]],slope:[[0,0],[240,-.03],[575,0],[800,0]]}
]

const long:Segment[]=[
  {zone:'河谷缓坡',length:5000,width:15,pressure:1.12,
    heading:[[0,0],[340,0],[640,-.32],[790,-.32],[1470,.43],[2050,.43],[2840,-.7],
      [3020,-.7],[3660,.18],[3960,.18],[4420,-.41],[5000,.42]],
    slope:[[0,0],[300,0],[790,.033],[1250,-.023],[1880,.034],[2710,.009],[3200,-.027],
      [3880,.038],[4510,.007],[5000,.036]]},
  {zone:'松林爬升',length:5000,width:13.6,pressure:.86,
    heading:[[0,.42],[530,-.71],[670,-.71],[1230,.62],[1620,.62],[2240,-.69],
      [2360,-.69],[2990,.46],[3610,.46],[4050,-.43],[4360,-.43],[4860,-1.48],[5000,-1.48]],
    slope:[[0,.036],[610,.066],[1090,.033],[1700,.079],[2560,.049],[3150,.022],
      [3650,.022],[4160,.073],[4730,.045],[5000,.061]]},
  {zone:'红岩折返',length:5000,width:12.4,pressure:.45,
    heading:[[0,-1.48],[780,1.6],[1060,1.6],[1840,-1.51],[2130,-1.51],[2910,1.53],
      [3170,1.53],[3980,-1.58],[4210,-1.58],[5000,1.45]],
    slope:[[0,.061],[450,.033],[1110,.077],[1530,.038],[1930,.069],[2350,.013],
      [2900,.048],[3440,.026],[3970,.066],[4500,.018],[5000,.037]]},
  // 维修带在山脊缓直段。飞坡之后保持直行，先落地、减速，再进入左弯。
  {zone:'山脊飞坡',length:5000,pressure:.66,landing:[2676,2960],
    heading:[[0,1.45],[520,.21],[740,.21],[1190,-.57],[1920,-.57],[2460,.45],
      [3050,.45],[3520,-.67],[3730,-.67],[4240,.41],[4530,.41],[4910,0],[5000,0]],
    slope:[[0,.037],[610,.071],[1230,-.024],[1480,.008],[1910,.008],[2310,.044],[2590,.068],
      [2720,.068],[2745,-.077],[3020,-.077],[3600,-.044],[4090,.018],[4620,-.054],[5000,0]]},
  {zone:'峡谷入口',length:1600,pressure:.84,
    heading:[[0,0],[405,-.47],[610,-.47],[1110,.35],[1460,0],[1600,0]],
    slope:[[0,0],[550,-.059],[1160,.025],[1460,0],[1600,0]]},
  {zone:'峡谷桥',length:1440,bridge:true,pressure:1.06},
  {zone:'山口终点',length:1960,width:15.2,pressure:1.16,
    heading:[[0,0],[445,-.45],[690,-.45],[1140,.39],[1520,0],[1960,0]],
    slope:[[0,0],[405,.032],[980,-.04],[1520,0],[1960,0]]}
]

export function highland(course:Course):Road {
  return buildRoad('highland',course,{express,quick,long}[course],640)
}

// 原路线从上一段的斜坡和弯道进入折返。抽取时在段外接缓弯，保留原弯径和落地区。
function level(seg:Segment,before:number,after:number):Segment {
  const length=before+seg.length+after
  const extend=(keys:Profile|undefined):Profile|undefined=>{
    if(!keys)return
    const path=keys.map(([m,v]):[number,number]=>[m+before,v])
    if(before)path.unshift([0,0])
    if(after)path.push([length,0])
    return path
  }
  return {...seg,length,heading:extend(seg.heading),slope:extend(seg.slope),
    landing:seg.landing && [seg.landing[0]+before,seg.landing[1]+before]}
}
export const highlandPool:EndlessPool={
  start:level(express[0],0,260),service:'山口驿站',
  open:[[express[4]],[quick[4]],[long[4]],[level(express[1],200,420)]],
  technical:[[level(express[2],360,240)],[level(quick[2],520,520)],
    [level(express[3],240,0)],[level(quick[3],520,0)]]
}
