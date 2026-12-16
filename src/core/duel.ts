import { PLAYER, motorcycle, type InputFrame, type RaceState, type RiderState } from './types'

const ready=(r:RiderState)=>r.finishTime===null && !r.retired && !r.recovery && !r.protection && r.stamina>0 && r.durability>0
const chasing=(r:RiderState)=>!('duty' in r) || r.duty==='pursuit'

/** 预判接近时留出收油距离。车头仍在远处时保留接近速度，不能跟在别人的车尾。 */
function candidate(s:RaceState, input:InputFrame) {
  const p=s.riders[PLAYER]
  let best:RiderState|undefined, cost=Infinity
  function check(r:RiderState) {
    const gap=r.s-p.s, side=r.d-p.d, across=Math.abs(side)
    if(!r.id || Math.abs(gap)>10 || across<.7 || across>2.65 || !ready(r) || !chasing(r))return
    const closing=p.speed-r.speed
    if(Math.abs(closing)>Math.min(5,p.speed*.095) || Math.abs(r.h-p.h)>.85)return
    const approaching=side*(p.speed*Math.sin(p.yaw)-r.speed*Math.sin(r.yaw))>.35 || side*input.steer>.35
    const mutual=r.attackTarget===PLAYER || r.activeRival || approaching
    if((across>2.2 && !mutual) || (gap< -2 && closing>=0) || (gap>2 && closing<=0))return
    const score=Math.abs(gap)+Math.abs(across-1.45)+(mutual?0:.45)
    if(score<cost){best=r;cost=score}
  }
  for(const r of s.riders)check(r)
  for(const c of s.police)check(c)
  return best
}

/** 只调整本步油门。车速、侧移和命中始终由正常的物理与动作判定产生。 */
export function assistDuel(s:RaceState, input:InputFrame):InputFrame {
  const p=s.riders[PLAYER], duel=s.duel
  const release=(delay:number)=>{
    duel.target=null
    duel.until=0
    duel.releaseUntil=Math.max(duel.releaseUntil,s.time+delay)
  }
  if(input.nitro || input.brake>0){
    release(input.nitro?1.5:.5)
    return {...input,throttle:input.brake?0:1,nitro:!input.brake && p.nitro>0}
  }
  if(!input.automatic || !input.throttle || !ready(p) || p.stun || p.speed<24){
    if(duel.target!==null)release(.5)
    return input
  }
  if(s.time<duel.releaseUntil)return input
  const locked=duel.target!==null
  const r=duel.target!==null ? motorcycle(s,duel.target) : candidate(s,input)
  if(!r || !ready(r) || !chasing(r)){
    if(locked)release(.45)
    return input
  }
  const gap=r.s-p.s, side=r.d-p.d, across=Math.abs(side)
  const away=side*input.steer<-.55 && side*p.yaw<-.014
  // 在高速接近的最后约 1.5 秒提前松一点油，还没并排就不占用跟速时间。
  if(!locked && gap>5 && !away && gap<(p.speed-r.speed)*1.5)
    return {...input,throttle:input.throttle*.85}
  if(away || across>2.65 || across<.55 || Math.abs(gap)>5 || Math.abs(p.speed-r.speed)>5){
    if(locked)release(.55)
    return input
  }
  if(!locked){
    // 速度差很小时等到真正接近再匹配，避免两车一直隔着几个车位并行。
    if(across>2.2 || (Math.abs(gap)>2 && Math.abs(gap)>Math.abs(r.speed-p.speed)*1.4))return input
    duel.target=r.id
    duel.entrySpeed=p.speed
    duel.since=s.time
    duel.until=s.time+2.2
  }
  // 已出招才续时。即使一直按住，也有自然离开的空隙。
  if((p.action && (p.action.side==='right')===(side>0)) || r.attackTarget===PLAYER)
    duel.until=Math.min(duel.since+3,Math.max(duel.until,s.time+.65))
  if(s.time>=duel.until){
    release(1.2)
    return input
  }
  const error=p.speed-r.speed-Math.max(-1.2,Math.min(4,gap*1.15))
  if(error<=0 || p.speed<=(duel.entrySpeed??p.speed)*.97)return input
  return {...input,throttle:input.throttle*Math.max(0,1-error*.42)}
}

/** 预警分别由每名挑战者持有，一次反击只撤掉被打断的那一条。 */
export function incoming(s:RaceState,bikes:RiderState[]) {
  const p=s.riders[PLAYER]
  p.warning=null
  if(!ready(p))return
  let nearest=Infinity
  for(const r of bikes){
    if(!r.telegraph || r.attackTarget!==PLAYER || !ready(r) || !chasing(r))continue
    const distance=(r.s-p.s)**2+(r.d-p.d)**2
    if(distance>=nearest)continue
    nearest=distance
    p.warning=r.d<p.d?'left':'right'
  }
}
