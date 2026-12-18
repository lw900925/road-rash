import { PLAYER, type Road, type Snapshot } from '../core/types'
import type { createSamples } from './samples'
import { sirenLoop } from './synthesis'

const RANGE=160
// 让近处警笛在吉他和胎噪中仍可辨认。两路同距离时相差 10 dB。
const LEVELS=[.25,.079] as const
const SAMPLE='sfx/police/siren'

/** 两路循环，按接近速度、相对方位和道路遮挡调节。第三辆只有明显更近时才接替。 */
export function createSirens(ctx:AudioContext,master:GainNode,samples:ReturnType<typeof createSamples>,road?:Road) {
  let fallback:AudioBuffer|undefined
  const voices:ReturnType<typeof start>[]=[]
  let peak=0

  function play(buffer:AudioBuffer,gain:GainNode,index:number) {
    const source=ctx.createBufferSource()
    source.buffer=buffer
    source.loop=true
    source.connect(gain)
    source.start(0,index===0?0:buffer.duration*.37 || 0)
    return source
  }

  function start(index:number,sample:AudioBuffer|undefined,id:number) {
    const gain=ctx.createGain(), pan=ctx.createStereoPanner?.()
    gain.gain.value=0
    if(pan) gain.connect(pan).connect(master)
    else gain.connect(master)
    const source=play(sample??(fallback??=sirenLoop(ctx)),gain,index)
    return {source,gain,pan,id,recorded:!!sample,switchAt:0,handoffUntil:0,level:0}
  }

  function stop(source:AudioBufferSourceNode){
    source.stop()
    source.disconnect()
  }
  function trim(count=0) {
    while(voices.length>count) {
      const {source,gain,pan}=voices.pop()!
      stop(source)
      gain.disconnect()
      pan?.disconnect()
    }
  }
  function update(s:Snapshot,tunnel:boolean,elapsed?:number) {
    if(elapsed!==undefined) {
      const tail=s.result?.reason==='arrested'?2.4:1.15
      if(elapsed>=tail) trim()
      else for(const voice of voices) {
        voice.gain.gain.setTargetAtTime(voice.level*(1-elapsed/tail),ctx.currentTime,.07)
      }
      return
    }
    if(s.phase!=='racing'||!s.police.length) {
      trim()
      return
    }
    const p=s.riders[PLAYER]
    const audible=s.police
      .filter(v=>v.duty==='pursuit'&&!v.recovery&&!v.retired)
      .map(v=>({v,offset:v.d-p.d,along:v.s-p.s,distance:Math.hypot(v.s-p.s,v.d-p.d,v.h-p.h)}))
      .filter(v=>v.distance<RANGE)
      .sort((a,b)=>a.distance-b.distance)
    const count=Math.min(LEVELS.length,audible.length)
    trim(count)
    if(count===0) return
    const sample=samples.get(SAMPLE,2)
    const now=ctx.currentTime
    for(let i=0;i<count;i++) {
      const held=audible.findIndex(candidate=>candidate.v.id===voices[i]?.id)
      const index=held>=0 && audible[held].distance<=audible[0].distance*1.18+5 ? held : 0
      const {v,offset,along,distance}=audible.splice(index,1)[0]
      const voice=voices[i]??(voices[i]=start(i,sample,v.id))
      if(v.id!==voice.id) voice.handoffUntil=now+.26
      voice.id=v.id
      if(sample&&!voice.recorded) {
        if(!voice.switchAt) voice.switchAt=now+.075
        if(now<voice.switchAt) {
          voice.gain.gain.setTargetAtTime(0,now,.018)
          continue
        }
        stop(voice.source)
        voice.source=play(sample,voice.gain,i)
        voice.recorded=true
      }
      // 辅声相对主声衰减约 10 dB，交接时让声像、音高与音量渐变。
      const attenuation=(1-distance/RANGE)/(1+distance/26)
      const blocked=road && !!road.sample(v.s).tunnel!==tunnel ? .40 : tunnel ? .76 : 1
      const level=LEVELS[i]*attenuation*blocked
      const side=Math.max(-.88,Math.min(.88,offset/(2.25+distance*.058)))
      const radial=(v.speed-p.speed)*along/Math.max(1,distance)
      const doppler=Math.max(.85,Math.min(1.16,343/(343+radial)))
      const time=now<voice.handoffUntil?.085:.05
      voice.source.playbackRate.setTargetAtTime(doppler*(i===0?1:.972),now,time)
      voice.level=level
      voice.gain.gain.setTargetAtTime(level,now,time)
      voice.pan?.pan.setTargetAtTime(side,now,time)
    }
    peak=Math.max(peak,count)
  }
  return {update,silence:()=>trim(),info:()=>({
    sirens:voices.length,peakSirens:peak,sampleSirens:voices.filter(v=>v.recorded).length
  })}
}
