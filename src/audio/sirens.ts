import { PLAYER, type Snapshot } from '../core/types'
import { sirenLoop } from './synthesis'

const RANGE=160
const VOICES=2

/** 两个循环声源跟随最近的两辆警摩。距离排序变化时平滑移动声像，避免每帧重建节点。 */
export function createSirens(ctx:AudioContext, master:GainNode) {
  const buffer=sirenLoop(ctx)
  function start(index:number) {
    const source=ctx.createBufferSource(), gain=ctx.createGain()
    const pan=ctx.createStereoPanner?.()
    source.buffer=buffer
    source.loop=true
    source.playbackRate.value=index===0?1:.972
    gain.gain.value=0
    source.connect(gain)
    if(pan) gain.connect(pan).connect(master)
    else gain.connect(master)
    source.start()
    return {source,gain,pan}
  }

  const voices:ReturnType<typeof start>[]=[]
  let peak=0
  function trim(count=0) {
    while(voices.length>count) {
      const {source,gain,pan}=voices.pop()!
      source.stop()
      source.disconnect()
      gain.disconnect()
      pan?.disconnect()
    }
  }
  function update(s:Snapshot) {
    if(s.phase!=='racing'||!s.police.length) {
      trim()
      return
    }
    const p=s.riders[PLAYER]
    const audible=s.police
      .filter(v=>v.duty==='pursuit'&&!v.recovery&&!v.retired)
      .map(v=>({offset:v.d-p.d,distance:Math.hypot(v.s-p.s,v.d-p.d,v.h-p.h)}))
      .filter(v=>v.distance<RANGE)
      .sort((a,b)=>a.distance-b.distance)
    const count=Math.min(VOICES,audible.length)
    trim(count)
    for(let i=0;i<count;i++) {
      const {offset,distance}=audible[i]
      const voice=voices[i]??(voices[i]=start(i))
      // 远处声像逐渐居中。第二辆音量较低，保留驾驶反馈的空间。
      const level=(i===0 ? .13 : .07)*(1-distance/RANGE)/(1+distance/26)
      const side=Math.max(-.88,Math.min(.88,offset/(2.25+distance*.058)))
      voice.gain.gain.setTargetAtTime(level,ctx.currentTime,.04)
      voice.pan?.pan.setTargetAtTime(side,ctx.currentTime,.05)
    }
    peak=Math.max(peak,count)
  }
  return {update,silence:()=>trim(),info:()=>({sirens:voices.length,peakSirens:peak})}
}
