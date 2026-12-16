import type { Style } from '../core/types'

type Rival = {
  name:string; color:number; style:Exclude<Style, 'player'|'police'>
  /** 巡航速度（米/秒）、选线横距（米）、后半程的速度变化（米/秒）。 */
  speed:number; line:number; reserve:number
}

// 顺序对应固定编号。前排有快慢车，后排也能在进入比赛后逐渐穿过车队。
export const roster:readonly Rival[] = [
  {name:'北辰',color:0x4bb9ff,style:'leader',    speed:51.1,line:-2.5,reserve:0},
  {name:'金雀',color:0xffbd19,style:'technical', speed:48.3,line: 3.0,reserve:-1.5},
  {name:'云雀',color:0x8e64ed,style:'race',      speed:46.25,line:-3.6,reserve:0.6},
  {name:'青岚',color:0x19c8ad,style:'aggressive',speed:49.8,line: .1,reserve:-2.8},
  {name:'赤霞',color:0xed2661,style:'defensive', speed:42.8,line:-.9,reserve:2},
  {name:'风帆',color:0x86ca32,style:'aggressive',speed:44.4,line:-.25,reserve:3.5},
  {name:'白夜',color:0xf2eee0,style:'race',      speed:40.5,line: 3.9,reserve:-.5},
  {name:'夜航',color:0x3976e3,style:'technical', speed:45.1,line:-3.2,reserve:1.2},
  {name:'霁月',color:0xfb93bd,style:'race',      speed:41.3,line: 2.3,reserve: .5},
  {name:'雷鸣',color:0xb1a69b,style:'leader',    speed:50.7,line:-1.7,reserve: .5},
  {name:'飞沙',color:0xe78933,style:'race',      speed:43.6,line:-4.0,reserve:-1.6},
  {name:'蓝焰',color:0x32deff,style:'aggressive',speed:47.6,line: 1.3,reserve: .6},
  {name:'流萤',color:0xd5e42c,style:'defensive', speed:46.9,line:-1.2,reserve:-1.35},
  {name:'晚风',color:0x9963b0,style:'race',      speed:39.9,line: 2.7,reserve: 1.2},
  {name:'疾电',color:0x4dba6a,style:'technical', speed:49.4,line:-2.2,reserve: 1.0},
  {name:'火花',color:0xe1514e,style:'aggressive',speed:42.1,line: 3.5,reserve:-1.0},
  {name:'飞星',color:0xfac975,style:'race',      speed:48.9,line:-3.9,reserve: 1.4},
  {name:'秋水',color:0x5fa4ae,style:'defensive', speed:44.9,line: 2.1,reserve:3.1},
  {name:'日蚀',color:0xd736b7,style:'aggressive',speed:45.7,line:-1.6,reserve:3.9},
  {name:'追光',color:0x5d65e7,style:'race',      speed:47.2,line: 3.2,reserve:1.8}
]
