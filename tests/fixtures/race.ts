import { configFor, initialRace, neutral } from '../../src/config/race'
import { DT,type RaceUpdate,type Road, type RaceState } from '../../src/core/types'
export const straight:Road={length:8000,sample:s=>({s,center:{x:0,y:0,z:-s},right:{x:1,y:0,z:0},
  forward:{x:0,y:0,z:-1},slope:0,heading:0,curvature:0,width:12,shoulder:1,safe:true,zone:'起点',surface:'asphalt'})}
export const sampleConfig={...configFor(42),rivals:2}
export const inputs=Array.from({length:120},(_,i)=>({...neutral(i+1),throttle:1}))
export const milestones=['start','hit','crash','recover','finish']
export function poseSample():RaceState {
  const s=initialRace(1,sampleConfig)
  s.phase='racing'
  s.riders.forEach((r,i)=>Object.assign(r,{s:50,d:[0,-1.5,1.5][i],speed:40,lean:.26,wheelDistance:35,h:.1}))
  return s
}
export const sampleUpdate:RaceUpdate=(s,input,emit)=>{
  if(s.step===1){Object.assign(s.riders,poseSample().riders);s.phase='racing';emit('start',0)}
  const p=s.riders[0]
  s.time+=DT
  p.speed+=input.throttle*DT
  p.s+=p.speed*DT
  if(s.step===20){p.hits++;emit('hit',0,{target:1,side:'left',kind:'short',actionId:1})}
  if(s.step===40){
    p.crashes++
    const pose={s:p.s,d:0,h:0,yaw:0,speed:0}
    p.recovery={phase:'run',elapsed:0,duration:1,start:pose,bike:{...pose,s:p.s+8},person:{...pose}}
    emit('crash',0)
  }
  if(p.recovery){p.recovery.elapsed+=DT;p.recovery.person.s+=8*DT}
  if(s.step===100){p.recovery=null;emit('recover',0)}
  if(s.step===120){
    s.phase='finished'
    s.result={raceId:s.raceId,reason:'finish',rank:2,time:s.time,distance:p.s,
      bestCombo:0,policeKnockdowns:0,knockdowns:0,nearMisses:0,maxStars:0,retirements:[],hits:1,crashes:1,maxSpeed:p.speed}
    emit('finish',0)
  }
}
