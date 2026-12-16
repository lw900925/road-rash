import type { EventKind } from '../core/types'

const TAU = 2 * Math.PI
const tone = (hz:number, t:number) => Math.sin(TAU * hz * t)

// 只为合成噪声取样，不消耗比赛的随机数。
function noiseSource() {
  let seed = 71849
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2147483648 - 1
  }
}

function samples(ctx:BaseAudioContext, seconds:number, wave:(t:number)=>number) {
  const buffer = ctx.createBuffer(1, Math.round(seconds * ctx.sampleRate), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i=0; i<data.length; i++) data[i] = wave(i / ctx.sampleRate)
  return buffer
}

/** 3000 转参考音。两缸排气脉冲不等距，进气共鸣随负荷由下游低通滤波器控制。 */
export function motorLoop(ctx:BaseAudioContext) {
  const noise = noiseSource()
  return samples(ctx, 1, t => {
    const cycle = t * 25 + .014 * tone(3,t) + .006 * tone(11,t)
    const phase = cycle % 1
    const second = phase >= .402
    const age = (phase - (second ? .402 : 0)) / 25
    const pressure = (second ? .86 : 1) * (1 + .07 * tone(7,t))
    const pulse = .63 * tone(146,age) + .23 * tone(284,age) + .08 * tone(550,age)
    const rasp = .27 * noise() * Math.exp(-220 * age)
    return pressure * (pulse + rasp) * Math.exp(-124 * age) + .08 * tone(50,t)
  })
}

export function airLoop(ctx:BaseAudioContext) {
  return samples(ctx, 1.5, noiseSource())
}

type Cue = Exclude<EventKind, 'abandon'|'rise'|'run'> | 'kick'|'shift'
type Note = [number, number, number?] // 开始秒数、音高、相对力度
function chime(ctx:BaseAudioContext, notes:Note[], decay:number) {
  return samples(ctx, notes[notes.length-1][0] + .6, t => {
    let value=0
    for (const [at,hz,strength=1] of notes) {
      const u=t-at
      if (u<0) break
      const env = Math.min(1,u*160) * Math.exp(-u*decay)
      value += strength * env * (.24*tone(hz,u) + .06*tone(hz*2,u) + .02*tone(hz*3,u))
    }
    return value
  })
}

function rush(ctx:BaseAudioContext, duration:number, strength:number, brightness:number) {
  const noise=noiseSource()
  let smooth=0, bass=0
  return samples(ctx,duration,t=>{
    smooth+=(noise()-smooth)*brightness
    bass+=(smooth-bass)*.04
    const u=t/duration
    return (smooth-bass*.8)*strength*Math.sin(Math.PI*Math.pow(u,.68))
  })
}

function impact(ctx:BaseAudioContext, pitch:number, seconds:number, volume:number, scrape:number) {
  const noise=noiseSource()
  let low=0
  return samples(ctx, seconds, t=>{
    low+=(noise()-low)*.28
    const u=t/seconds
    const thump=tone(pitch*(1 + .77*Math.exp(-50*t)), t)*Math.exp(-u*8)
    return Math.min(1,t*900)*volume*(.7*thump + low*scrape*Math.exp(-u*3))*(1-u)
  })
}

/** 每类短音首次触发才生成，之后各声源共用相同的只读波形。 */
export function synthesize(ctx:BaseAudioContext, cue:Cue) {
  switch(cue) {
    case 'countdown':return chime(ctx,[[0,494]],15)
    case 'start':return chime(ctx,[[0,659],[.08,988]],8)
    case 'sprint':return chime(ctx,[[0,440],[.11,554],[.23,659]],9)
    case 'finish':return chime(ctx,[[0,392],[.105,494],[.22,587],[.38,784],[.39,988,.65]],6)
    case 'warning':return chime(ctx,[[0,370,.75],[.095,330,.6]],15)
    case 'boost':return rush(ctx,.56,.82,.21)
    case 'action':return rush(ctx,.105,.52,.24)
    case 'kick':return rush(ctx,.155,.72,.18)
    case 'miss':return rush(ctx,.112,.33,.09)
    case 'skid':return rush(ctx,.48,.5,.48)
    case 'contact':return impact(ctx,139,.14,.44,1)
    case 'crash':return impact(ctx,73,.65,.7,1.25)
    case 'hit':return impact(ctx,94,.27,.9,.78)
    case 'land':return impact(ctx,78,.24,.46,.65)
    case 'mount':return impact(ctx,183,.12,.32,.7)
    case 'recover':return impact(ctx,105,.2,.35,.6)
    default:return chime(ctx,[[0,550]],20)
    case 'shift':return impact(ctx,165,.075,.29,.78)
  }
}
