import type { RaceConfig, TrackId } from '../core/types'

export interface MusicClip {
  id: string
  from: number
  until: number
  gain: number
  fadeOut: number
  fadeIn: number
}

function clip(id:string, lufs:number, until:number, from=0, fadeOut=.85, fadeIn=.24):MusicClip {
  return {id:'music/'+id,from,until,gain:10**((-16-lufs)/20),fadeOut,fadeIn}
}

export const menuClip=clip('menu/gearhead',-19.6,136.88)
const highland=clip('highland/highland',-11.8,168.8)
export const highlandFinish={...highland,from:169.63,until:172.9,fadeIn:.14,fadeOut:.35}

// 结束位置根据压缩成品的尾音测量。雪山开场与循环段按作者原接点衔接。
const programmes:Record<TrackId,{beat:number;clips:readonly MusicClip[]}>={
  sunset:{beat:0,clips:[
    clip('sunset/sunset',-11.4,179.7),
    clip('sunset/super-wreck-roadway',-16.6,134.405),
    clip('sunset/pump',-9.1,41.75),
  ]},
  neon:{beat:6.41,clips:[
    clip('neon/neon',-11.6,179.8),
    clip('neon/xenon-phoenix',-9.9,124.8),
    clip('neon/exhilarate',-8.5,140.89,.73),
  ]},
  highland:{beat:14.28,clips:[
    highland,
    clip('highland/construction',-14.2,191.8),
    clip('highland/neolith',-17.5,159.75),
  ]},
  snow:{beat:12.76,clips:[
    clip('snow/snow',-11.6,108.99),
    clip('snow/boss-battle-9-opening',-10.5,16.991,0,0),
    clip('snow/boss-battle-9-loop',-10.5,42.477,0,.85,0),
    clip('snow/apex',-14.1,315.07),
  ]},
}

export function musicPlan(config:Readonly<RaceConfig>) {
  const {beat,clips}=programmes[config.track]
  const long=config.mode==='endless' || config.course==='long'
  const canRotate=config.mode==='endless' || config.course!=='express'
  // 重拍在三秒倒计时后进入。高原长赛和无尽保留原曲前奏。
  const from=config.track==='highland' && long ? 0 : Math.max(0,beat-3)
  return {clips,first:{...clips[0],from},canRotate}
}
