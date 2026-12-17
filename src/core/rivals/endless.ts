import { rider } from '../../config/race'
import type { RaceState, RiderState, Road } from '../types'
import { contest } from './roadcraft'

/** 0、2、4、6、8 公里时分别采用所选难度的 60%、70%、80%、90%、100% 主动性。 */
export function intensity(s:RaceState) {
  if(!s.endless)return 1
  return (6+Math.min(4,Math.floor(s.endless.distance/2000)))/10
}

// 跟车镜头保留车后 44 米、车前 470 米。重用编号前后，两处都必须在画面之外。
export const FRONT=850, HOLD=420
const REAR=200
function entry(s:RaceState,road:Road,old:RiderState,behind:boolean) {
  const p=s.riders[0]
  if(behind && (p.s<180 || p.speed<18 || p.recovery || p.protection))return
  const count=behind ? 7:11
  for(let i=0;i<count;i++){
    const slot=(old.id+i)%count
    const pos=p.s+(behind ? -66-slot*16 : 634+slot*16)
    if((road.repairs??s.repairs).some(point=>Math.abs(pos-point.s)<135))continue
    const speed=behind ? Math.min(49,p.speed+3):40
    // 预留一秒的相对接近距离，避免新车在下一次选线前追尾。
    if(s.riders.some(r=>{
      if(r===old || r.retired)return false
      const gap=r.s-pos, closing=Math.sign(gap)*(speed-r.speed)
      return Math.abs(gap)<14+Math.max(0,closing)
    }) ||
       s.police.some(r=>Math.abs(r.s-pos)<22) || s.traffic.some(c=>Math.abs(c.s-pos)<65)) continue
    const here=road.sample(pos), ahead=road.sample(pos+75)
    if(!here.safe || !ahead.safe || Math.min(contest(here),contest(ahead))<.6)continue
    const fresh=rider(old.id,19,s.config.difficulty,old.bike)
    fresh.s=pos
    fresh.d=(old.id%2 ? -1:1)*1.9
    fresh.speed=speed
    fresh.rank=0
    return fresh
  }
}

/** 不能把上一辆车的追击目标、连击或击倒归因传给同编号的新车。 */
export function forgetRider(s:RaceState,id:number) {
  if(s.duel.target===id)s.duel.target=null
  for(const other of [...s.riders,...s.police]){
    if(other.vendetta?.target===id)other.vendetta=null
    if(other.lastHit?.source===id)other.lastHit=null
    if(other.attackTarget===id)other.attackTarget=other.telegraph=null
    if(other.comboTarget===id){other.comboTarget=null;other.comboCount=0}
    if(other.targets.left===id)other.targets.left=null
    if(other.targets.right===id)other.targets.right=null
  }
}

/** 只有无尽需要补充对手。先更新所有参与者，再由本步助驾、近身、碰撞共同读取。 */
export function refreshField(s:RaceState,road:Road) {
  if(!s.endless || s.phase!=='racing' || s.result)return
  const p=s.riders[0]
  for(const r of s.riders){
    if(!r.id)continue
    const gap=r.s-p.s
    if(gap< -HOLD){
      // 连续冰弯可能长时间没有空位。已离场的车保留编号并在采样窗口后缘待命。
      // 每个位置相隔 6 米，比车长大，不互相接触也不涉及玩家和社会车辆。
      r.s=p.s-450-r.id*6
      r.d=r.h=r.vy=r.speed=r.skid=0
      r.recovery=r.action=r.queued=null
      r.telegraph=r.attackTarget=r.lastHit=null
      if(!r.retired)r.stamina=100
    }
    if((gap>=-REAR && gap<=FRONT) || (s.step+r.id)%15)continue
    const rear=gap>FRONT || r.activeRival && r.id%3!==0
    const replacement=entry(s,road,r,rear) ?? (gap<0 ? entry(s,road,r,!rear) : undefined)
    if(!replacement)continue
    forgetRider(s,r.id)
    s.riders[r.id]=replacement
  }
}
