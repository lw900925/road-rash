export type RenderQuality = 'full'|'balanced'|'light'
export type QualityPreference = RenderQuality|'auto'

export const renderBudgets = {
  full: {fps:60, pixels:3_300_000, ratio:2, far:465, chunks:4, weather:1850},
  balanced: {fps:60, pixels:2_200_000, ratio:1.6, far:400, chunks:3, weather:1150},
  light: {fps:30, pixels:1_280_000, ratio:1.25, far:340, chunks:3, weather:720},
} satisfies Record<RenderQuality,Record<string,number>>

const tiers:RenderQuality[]=['light','balanced','full']

export function createQuality(coarse:boolean){
  const initial=coarse?'light':'full'
  let mode:QualityPreference='auto', tier:RenderQuality=initial
  let slow=0, stable=0, cooldown=0
  function clear(){slow=stable=0}
  function configure(next:QualityPreference){
    if(mode===next)return tier
    mode=next
    tier=next==='auto'?initial:next
    cooldown=0
    clear()
    return tier
  }
  function observe(dt:number){
    if(mode!=='auto'||dt<=0)return tier
    // 调用方传入原始 RAF 时长。主动跳过的绘制帧不能被视为一次卡顿。
    const elapsed=Math.min(dt,.1)
    cooldown=Math.max(0,cooldown-elapsed)
    if(cooldown>0)return tier
    const index=tiers.indexOf(tier)
    const late=dt>1.5/renderBudgets[tier].fps
    slow=late?slow+elapsed:Math.max(0,slow-elapsed*.6)
    stable=dt<=.021?stable+elapsed:Math.max(0,stable-(dt>.05?.8:.15))
    if(index>0&&slow>=1.4){
      tier=tiers[index-1]
      cooldown=3
      clear()
    }else if(index<tiers.length-1&&stable>=12){
      tier=tiers[index+1]
      cooldown=4
      clear()
    }
    return tier
  }
  return {configure,observe,clear,current:()=>tier}
}

/** 每个刷新间隔都接收事件和时间，按当前画质选择提交到画布的帧。 */
export function createDrawCadence(){
  let clock=0, elapsed=0
  function sample(dt:number,fps:number,force=false):number|null{
    if(dt<=0){
      reset()
      return 0
    }
    clock+=dt
    elapsed+=dt
    const period=1/fps
    if(!force&&clock<period-.0009)return null
    const result=elapsed
    // 保留小数余量，使 90Hz/120Hz 屏上也稳定在目标频率。长帧只提交一次。
    clock=force?0:Math.max(-.0009,clock-Math.max(1,Math.floor(clock/period))*period)
    elapsed=0
    return result
  }
  function reset(){clock=elapsed=0}
  return {sample,reset}
}
