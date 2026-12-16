import { personalityFor, roster } from './roster'
import type { BikeGeometry, RaceConfig, RiderState, RaceState, InputFrame, Difficulty } from '../core/types'

export const BIKE:Readonly<BikeGeometry> = {
  id:'flame', wheelbase:1.45, radius:.33, width:.76, length:2.12, height:1.55,
  origin:{x:0,y:0,z:0}
}
export const configFor = (seed:number, difficulty:Difficulty='standard', chase=true):Readonly<RaceConfig> => Object.freeze({
  seed, version:'2.1', mode:'race', track:'sunset', length:8000,
  bike:'flame', difficulty, chase, transferChance:.5, rivals:roster.length
})
export function neutral(step=0):InputFrame {
  return {step,steer:0, throttle:0, brake:0, nitro:false,actions:[]}
}
export function rider(id:number, startRank=19, difficulty:Difficulty='standard'):RiderState {
  const driver=id>0 && id<=roster.length ? roster[id-1] : undefined
  const personality=personalityFor(id,difficulty)
  const style=id===0?'player':driver?.style??'police'
  const rank=style==='police' ? 0 : id===0 ? startRank : id<startRank ? id : id+1
  return {
    id,rank, name:id===0?'你':driver?.name??'警摩',
    color:id===0?0xff4524:driver?.color??0x268acf,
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
    police:[],supplies:[],nitroSupplies:[],duel:{target:null,since:0,until:0,releaseUntil:0},
    pursuit:{stars:0,maxStars:0,arrest:0,speeding:0,unseen:0,direction:null},
    riders:Array.from({length:config.rivals+1},(_,i)=>rider(i,Math.min(config.rivals+1,19),config.difficulty)),result:null,
    random:{rivals:config.seed^0x6b1d,traffic:config.seed^0xee97,road:config.seed,
      supplies:config.seed^0x5cc7,transfer:config.seed^0x91fc}}
}
