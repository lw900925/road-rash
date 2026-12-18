import { personalityFor, roster } from './roster'
import type { BikeGeometry, CircuitConfig, EndlessConfig, RaceConfig, RiderState, RaceState, InputFrame, Difficulty, Selection, BikeId } from '../core/types'

import { bikes, courses, courseLength, DEFAULT_SELECTION, isOriginal, tracks } from './catalog'

export const BIKE:Readonly<BikeGeometry> = bikes.flame
export const RACE_VERSION='5.0'
export const ENDLESS_VERSION='5.0'

export function configFor(seed:number, difficulty:Difficulty='standard', chase=true,
    choice:Readonly<Selection>=DEFAULT_SELECTION):Readonly<CircuitConfig> {
  const {track,course,bike}=choice
  if(!Object.hasOwn(tracks,track)||!Object.hasOwn(courses,course)||!Object.hasOwn(bikes,bike))
    throw new Error('未知的赛道、赛程或机车')
  return Object.freeze({seed,version:RACE_VERSION,mode:'race',track,course,bike,length:courseLength(track,course),
    difficulty,chase,transferChance:.5,rivals:roster.length})
}

export function endlessConfig(seed:number, difficulty:Difficulty='standard',
    choice:Pick<Selection,'track'|'bike'>=DEFAULT_SELECTION):Readonly<EndlessConfig> {
  const {track,bike}=choice
  if(!Object.hasOwn(tracks,track)||!Object.hasOwn(bikes,bike))throw new Error('未知的赛道或机车')
  return Object.freeze({seed,version:ENDLESS_VERSION,mode:'endless',track,bike,length:0,
    difficulty,chase:true,transferChance:.5,rivals:roster.length})
}

// 与车手编号绑定，不因难度、玩家选车或随机种子重新洗牌。
const mounts:readonly BikeId[]=[
  'shadow','storm','eagle','flame','aurora','shadow','flame','eagle','storm','aurora','shadow',
  'storm','eagle','flame','shadow','aurora','eagle','storm','flame','aurora','eagle',
  'storm','flame','aurora','storm','shadow','eagle','flame'
]
export function neutral(step=0):InputFrame {
  return {step,steer:0, throttle:0, brake:0, nitro:false,actions:[]}
}
export function rider(id:number, startRank=19, difficulty:Difficulty='standard',bike:BikeId='flame'):RiderState {
  const driver=id>0 && id<=roster.length ? roster[id-1] : undefined
  const personality=personalityFor(id,difficulty)
  const style=id===0?'player':driver?.style??'police'
  const rank=style==='police' ? 0 : id===0 ? startRank : id<startRank ? id : id+1
  return {
    id,rank,bike, name:id===0?'你':driver?.name??'警摩',
    color:id===0?bikes[bike].color:driver?.color??0x268acf,
    activeRival:personality==='brawler' || personality==='grudge' || personality==='reckless',style,
    personality,vendetta:null,attackTarget:null,comboTarget:null,comboCount:0,comboAt:-1,bestCombo:0,policeKnockdowns:0,
    retired:null,telegraph:null,item:null,uses:0,knockdowns:0,nearMisses:0,lastHit:null,
    s:rank?(startRank-rank)*2.8:0, d:rank?[4.5,-4.5,1.55,-1.55][rank%4]:0, h:0, yaw:0, speed:0, vy:0,
    lean:0, wheelDistance:0,steer:0,throttle:0,brake:0,gear:1,rpm:1200,nitro:50,boosting:false,
    stamina:100,durability:100,protection:0,stun:0,skid:0,action:null,queued:null,recovery:null,
    hitCooldown:0,warning:null,targets:{left:null,right:null},finishTime:null,hits:0,crashes:0,maxSpeed:0
  }
}
export function initialRace(raceId:number, config:Readonly<RaceConfig>):RaceState {
  return {raceId,config,phase:'ready',step:0,time:0,countdown:3,traffic:[],heat:0,score:0,
    ...(config.mode==='endless'?{endless:{distance:0,combo:0,bestCombo:0,multiplier:1,until:0,last:null}}:{}),
    police:[],repairs:[],supplies:[],nitroSupplies:[],duel:{target:null,since:0,until:0,releaseUntil:0},
    pursuit:{stars:0,maxStars:0,arrest:0,speeding:0,unseen:0,direction:null},
    riders:Array.from({length:config.rivals+1},(_,i)=>rider(i,Math.min(config.rivals+1,19),config.difficulty,
      i===0 ? config.bike : isOriginal(config) ? 'flame' : mounts[(i-1)%mounts.length])),result:null,
    random:{rivals:config.seed^0x6b1d,traffic:config.seed^0xee97,road:config.seed,
      supplies:config.seed^0x5cc7,transfer:config.seed^0x91fc}}
}
