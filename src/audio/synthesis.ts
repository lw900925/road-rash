import type { BikeId, EventKind, Item } from '../core/types'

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

// 在 3000 转处取一个完整的四冲程循环，按各车排气间隔和谐波合成。
// 发动机按实际转速变调，改变声线不会影响换挡和动力。
const voices={
  flame: {beats:[0,.402], pitch:146, rasp:.27, decay:124, second:.86},
  storm: {beats:[0,.31], pitch:98, rasp:.17, decay:96, second:.69},
  shadow:{beats:[0,.25,.50,.75], pitch:228, rasp:.19, decay:200, second:.96},
  eagle: {beats:[0], pitch:162, rasp:.40, decay:88, second:1},
  aurora:{beats:[0,.33,.67], pitch:121, rasp:.23, decay:156, second:.84}
}
export function motorLoop(ctx:BaseAudioContext,bike:BikeId='flame') {
  const noise = noiseSource()
  const {beats,pitch,rasp,decay,second}=voices[bike]
  return samples(ctx, 1, t => {
    const cycle = t * 25 + .014 * tone(3,t) + .006 * tone(11,t)
    const phase = cycle % 1
    let beat=0
    while (beat+1<beats.length && phase>=beats[beat+1]) beat++
    const age = (phase - beats[beat]) / 25
    const pressure = (beat%2 ? second : 1) * (1 + .07 * tone(7,t))
    const pulse = .63 * tone(pitch,age) + .23 * tone(pitch*284/146,age) + .08 * tone(pitch*550/146,age)
    const grit = rasp * noise() * Math.exp(-220 * age)
    return pressure * (pulse + grit) * Math.exp(-decay * age) + .08 * tone(50,t)
  })
}

/** 雨幕叠加近处雨滴。固定缓冲反复播放，不为每滴雨创建音源。 */
export function rainLoop(ctx:BaseAudioContext) {
  const noise=noiseSource()
  let drop=0
  const fall=Math.exp(-260/ctx.sampleRate)
  return samples(ctx,2,()=>{
    if(noise()>1-185/ctx.sampleRate) drop=.42+.24*noise()
    drop*=fall
    return noise()*(.31+drop)
  })
}

export function airLoop(ctx:BaseAudioContext) {
  return samples(ctx, 1.5, noiseSource())
}

// 两个整周期音高在切换处交叉渐变，循环接缝不会产生脉冲。
export function sirenLoop(ctx:BaseAudioContext) {
  return samples(ctx,1,t=>{
    const high=Math.max(0,Math.min(1,.5+8*tone(1,t)))
    const lowTone=.64*tone(548,t)+.11*tone(1096,t)
    const highTone=.56*tone(732,t)+.09*tone(1464,t)
    return lowTone*(1-high)+highTone*high
  })
}

// 单独区分动作和接触音色，未命中只能听到动作声。
type Cue = Exclude<EventKind, 'abandon'|'rise'|'run'|'heat'|'chase'|'stars'> |
  'kick'|'shift'|'counterMiss'|'starUp'|'starDown'|`${Item}Action`|`${Item}Hit`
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

function metallic(ctx:BaseAudioContext, hit:boolean) {
  const noise=noiseSource()
  const pulses=[0,.032,.081]
  return samples(ctx,hit ? .31 : .185,t=>{
    // 不等间隔的几个短促亮音，尾部快速收住以免盖过下一次动作。
    let sound=0
    for (const start of pulses) {
      const age=t-start
      if(age<0) break
      const envelope=Math.min(1,age*1400)*Math.exp(-age*(hit?28:48))
      sound+=envelope*(.13*tone(1250,age)+.08*tone(1912,age)+.09*noise())
    }
    return hit ? sound+.5*tone(125,t)*Math.exp(-21*t) : sound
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
    case 'batAction':return rush(ctx,.19,.78,.15)
    case 'batonAction':return rush(ctx,.13,.54,.46)
    case 'chainAction':return metallic(ctx,false)
    case 'batHit':return impact(ctx,67,.33,.98,.6)
    case 'batonHit':return impact(ctx,226,.16,.88,1.04)
    case 'chainHit':return metallic(ctx,true)
    case 'repairPickup':return chime(ctx,[[0,392],[.07,494],[.14,659],[.21,784,.68]],10)
    case 'nitroPickup':return chime(ctx,[[0,522],[.045,784,.8],[.09,1318,.65]],13)
    case 'pickup':return chime(ctx,[[0,740],[.063,1109,.8]],14)
    case 'counter':return chime(ctx,[[0,659],[.06,988],[.115,1319,.7]],12)
    case 'counterMiss':return chime(ctx,[[0,392,.75],[.062,294,.55]],18)
    case 'knockdown':return chime(ctx,[[0,247],[.082,494,.82]],10)
    case 'nearMiss':return rush(ctx,.24,.82,.54)
    case 'starUp':return chime(ctx,[[0,440],[.085,659],[.17,880,.77]],14)
    case 'starDown':return chime(ctx,[[0,659,.8],[.085,440,.65]],12)
    case 'escape':return chime(ctx,[[0,494],[.094,622],[.19,740,.9]],8)
    case 'broken':return chime(ctx,[[0,196],[.12,147],[.26,98]],6)
    case 'arrested':return chime(ctx,[[0,548],[.14,732],[.28,366],[.41,183]],7)
    case 'shift':return impact(ctx,165,.075,.29,.78)
  }
}
