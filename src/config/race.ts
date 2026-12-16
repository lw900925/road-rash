import type { BikeGeometry, RaceConfig, RiderState, RaceState, InputFrame, Difficulty } from '../core/types'

export const BIKE:Readonly<BikeGeometry> = {
  id:'flame', wheelbase:1.45, radius:.33, width:.76, length:2.12, height:1.55,
  origin:{x:0,y:0,z:0}
}
export const configFor = (seed:number, difficulty:Difficulty='standard', chase=true):Readonly<RaceConfig> => Object.freeze({
  seed, version:'2.0', mode:'race', track:'sunset', length:8000,
  bike:'flame', difficulty, chase, transferChance:.5, rivals:20
})
export function neutral(step=0):InputFrame {
  return {step,steer:0, throttle:0, brake:0, nitro:false,actions:[]}
}
export function rider(id:number):RiderState {
  const rank = [6,1,2,3,4,5,7,8][id] ?? id+1
  return {
    id,rank, name:['你','北辰','金雀','云雀','青岚','赤霞','风帆','白夜'][id] ?? '车手'+id,
    color:[0xff4524,0x4bb9ff,0xffbd19,0x8e64ed,0x19c8ad,0xed2661,0x86ca32,0xf2eee0][id] ?? 0x268acf,
    activeRival:id===4||id===6,style:!id?'player':id===4||id===6?'aggressive':'race',
    retired:null,telegraph:null,item:null,uses:0,knockdowns:0,nearMisses:0,lastHit:null,
    s:(6-rank)*2.8, d:rank%2 ? -1.55:1.55, h:0, yaw:0, speed:0, vy:0,
    lean:0, wheelDistance:0,steer:0,throttle:0,brake:0,gear:1,rpm:1200,nitro:50,boosting:false,
    stamina:100,durability:100,protection:0,stun:0,skid:0,action:null,queued:null,recovery:null,
    hitCooldown:0,warning:null,targets:{left:null,right:null},finishTime:null,hits:0,crashes:0,maxSpeed:0
  }
}
export function initialRace(raceId:number, config:Readonly<RaceConfig>):RaceState {
  return {raceId,config,phase:'ready',step:0,time:0,countdown:3,traffic:[],heat:0,score:0,
    police:[],supplies:[],pursuit:{stars:0,maxStars:0,arrest:0,speeding:0,unseen:0,direction:null},
    riders:Array.from({length:config.rivals+1},(_,i)=>rider(i)),result:null,
    random:{rivals:config.seed^0x6b1d,traffic:config.seed^0xee97,road:config.seed,
      supplies:config.seed^0x5cc7,transfer:config.seed^0x91fc}}
}
