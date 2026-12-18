import { PLAYER, type BikeId, type Snapshot } from '../core/types'
import { filteredLoop } from './engine'
import { motorLoop } from './synthesis'

const MAX_MOTORS=2

/** 近处相对移动的机车保留方向，避免整队同速时压住玩家引擎。 */
export function createNearby(ctx:AudioContext,master:GainNode) {
  const buffers=new Map<BikeId,AudioBuffer>()
  function start(bike:BikeId) {
    let buffer=buffers.get(bike)
    if(!buffer) buffers.set(bike,buffer=motorLoop(ctx,bike))
    const pan=ctx.createStereoPanner?.()
    pan?.connect(master)
    return {motor:filteredLoop(ctx,buffer,pan??master,'lowpass',.62),pan,bike}
  }
  const slots=new Map<number,ReturnType<typeof start>>()
  function remove(id:number) {
    const slot=slots.get(id)
    if(!slot)return
    slot.motor.dispose()
    slot.pan?.disconnect()
    slots.delete(id)
  }
  function silence() {
    for(const id of slots.keys()) remove(id)
  }
  function update(s:Snapshot,speed:number,active:boolean,elapsed=0,travel=0) {
    if(!active) return silence()
    const p=s.riders[PLAYER]
    const candidates:{r:Snapshot['riders'][number];offset:number;distance:number;gain:number}[]=[]
    for(const r of s.riders) {
      if(r.id===PLAYER || r.retired || r.recovery) continue
      const along=r.s+r.speed*elapsed-p.s-travel, offset=r.d-p.d
      if(Math.abs(along)>27||Math.abs(offset)>9) continue
      const relative=Math.abs(r.speed-speed)
      if(relative<4) continue
      const distance=Math.hypot(along,offset*1.55)
      const gain=Math.min(1,(relative-4)/18)*Math.max(0,1-distance/28)
      if(gain>.02) candidates.push({r,offset,distance,gain})
    }
    const rank=(candidate:typeof candidates[number])=>candidate.gain+(slots.has(candidate.r.id)?.09:0)
    candidates.sort((a,b)=>rank(b)-rank(a))
    const audible=candidates.slice(0,MAX_MOTORS)
    for(const id of slots.keys()) if(!audible.some(candidate=>candidate.r.id===id)) remove(id)
    const now=ctx.currentTime
    for(const {r,offset,distance,gain} of audible) {
      let slot=slots.get(r.id)
      if(slot?.bike!==r.bike) {
        remove(r.id)
        slots.set(r.id,slot=start(r.bike))
      }
      slot.motor.source.playbackRate.setTargetAtTime(Math.max(.42,r.rpm/3450),now,.075)
      slot.motor.filter.frequency.setTargetAtTime(490+r.rpm*.075,now,.075)
      slot.motor.gain.gain.setTargetAtTime(gain*.091,now,.075)
      slot.pan?.pan.setTargetAtTime(Math.max(-.84,Math.min(.84,offset/(3+.11*distance))),now,.075)
    }
  }
  return {update,silence}
}
