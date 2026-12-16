import type { Difficulty, Personality, Style } from '../core/types'

type Rival = {
  name:string; color:number; personality:Personality; style:Exclude<Style, 'player'|'police'>
  /** 巡航速度（米/秒）、选线横距（米）、后半程的速度变化（米/秒）。 */
  speed:number; line:number; reserve:number
}

// 固定编号按前排 4 人、前部 7 人、中段 10 人和后部 7 人发车，每组有不同的巡航节奏。
export const roster:readonly Rival[] = [
  {name:'北辰',color:0x4bb9ff,personality:'champion',  style:'leader',    speed:52.2,line:-2.5,reserve:0.4},
  {name:'金雀',color:0xffbd19,personality:'technical', style:'technical', speed:46.3,line: 3.0,reserve:1.3},
  {name:'云雀',color:0x8e64ed,personality:'ordinary',  style:'race',      speed:46.2,line:-3.6,reserve:0.6},
  {name:'青岚',color:0x19c8ad,personality:'brawler',   style:'aggressive',speed:47.6,line: .1,reserve:-0.6},

  {name:'赤霞',color:0xed2661,personality:'grudge',    style:'defensive', speed:46.6,line:-.9,reserve:2},
  {name:'风帆',color:0x86ca32,personality:'brawler',   style:'aggressive',speed:50.6,line:-.25,reserve:1.8},
  {name:'白夜',color:0xf2eee0,personality:'reckless',  style:'race',      speed:42.5,line: 3.9,reserve:1.3},
  {name:'夜航',color:0x3976e3,personality:'technical', style:'technical', speed:47.1,line:-3.2,reserve:1.2},
  {name:'霁月',color:0xfb93bd,personality:'ordinary',  style:'race',      speed:41.3,line: 2.3,reserve:0.5},
  {name:'雷鸣',color:0xb1a69b,personality:'champion',  style:'leader',    speed:51.9,line:-1.7,reserve:0.5},
  {name:'飞沙',color:0xe78933,personality:'ordinary',  style:'race',      speed:44.6,line:-4.0,reserve:-1.6},

  {name:'蓝焰',color:0x32deff,personality:'brawler',   style:'aggressive',speed:48.2,line: 1.3,reserve:2.3},
  {name:'流萤',color:0xd5e42c,personality:'grudge',    style:'defensive', speed:46.9,line:-1.2,reserve:-1.35},
  {name:'晚风',color:0x9963b0,personality:'ordinary',  style:'race',      speed:40.9,line: 2.7,reserve:1.2},
  {name:'疾电',color:0x4dba6a,personality:'technical', style:'technical', speed:50.4,line:-2.2,reserve:1.2},
  {name:'火花',color:0xe1514e,personality:'brawler',   style:'aggressive',speed:45.1,line: 3.5,reserve:1.5},
  {name:'飞星',color:0xfac975,personality:'reckless',  style:'race',      speed:49.1,line:-3.9,reserve:1.4},
  {name:'秋水',color:0x5fa4ae,personality:'grudge',    style:'defensive', speed:46.5,line: 2.1,reserve:2.1},
  {name:'日蚀',color:0xd736b7,personality:'brawler',   style:'aggressive',speed:47.7,line:-1.6,reserve:2.9},
  {name:'追光',color:0x5d65e7,personality:'ordinary',  style:'race',      speed:44.2,line: 3.2,reserve:1.8},
  {name:'琉璃',color:0x09bca9,personality:'technical', style:'technical', speed:46.3,line:-2.6,reserve:1.1},

  {name:'烈风',color:0xf98f46,personality:'brawler',   style:'aggressive',speed:52.4,line: 3.3,reserve:-.3},
  {name:'苍松',color:0x329675,personality:'ordinary',  style:'race',      speed:42.8,line:-3.8,reserve:2.1},
  {name:'山岚',color:0xb596fa,personality:'grudge',    style:'defensive', speed:47.7,line:-1.5,reserve:1.3},
  {name:'霹雳',color:0xf24e55,personality:'reckless',  style:'aggressive',speed:43.4,line: 1.9,reserve:-.4},
  {name:'长虹',color:0xffdc5c,personality:'champion',  style:'leader',    speed:52.7,line:-2.1,reserve:.7},
  {name:'玄冰',color:0x89d9fa,personality:'technical', style:'technical', speed:45.2,line: 3.7,reserve:1.6},
  {name:'紫电',color:0xbb4fa7,personality:'brawler',   style:'aggressive',speed:52.5,line: .7,reserve:-.8}
]

// 性格与驾驶路线分别选取。同一辆车提高难度后，仍使用原来的外观、发车位和驾驶风格。
const overrides:Record<Difficulty,Partial<Record<number,Personality>>> = {
  casual:{17:'ordinary',22:'ordinary',25:'technical',28:'ordinary'},
  standard:{},
  challenge:{3:'brawler',20:'reckless',21:'grudge'}
}

export function personalityFor(id:number,difficulty:Difficulty) {
  return overrides[difficulty][id] ?? roster[id-1]?.personality ?? 'ordinary'
}
