import { neutral, rider } from '../../config/race'
import { steeringForCurve } from '../physics'
import { FIRST_BEND_END } from '../road'
import { DT, PLAYER, type Emit, type InputFrame, type PoliceState, type RaceState,
  type RiderState, type Road, type Scheduled } from '../types'

const STARS = [25, 50, 80]
const LIMIT = 180 / 3.6, STOP = 15 / 3.6
const PERIOD = 5, ESCAPE = 5, ARREST = 3
const SIGHT = 42, REAR = 54
const EPS = 1e-9
const clamp=(x:number, min:number, max:number)=>Math.max(min,Math.min(max,x))
const racing=(s:RaceState)=>s.phase==='racing' && !s.result
const riding=(r:RiderState)=>!r.retired && !r.recovery && r.finishTime===null && r.stamina>0 && r.durability>0
const ready=(r:RiderState)=>riding(r) && !r.protection && !r.stun
const side=(p:RiderState,c:PoliceState)=>c.d<p.d?'left':'right'

function stars(s:RaceState, at:number, emit:Emit) {
  const q=s.pursuit
  const previous=q.stars
  while(q.stars<STARS.length && s.heat+EPS>=STARS[q.stars]) q.stars++
  while(q.stars>0 && s.heat<STARS[q.stars-1]-5-EPS) q.stars--
  if(q.stars===previous) return
  q.maxStars=Math.max(q.stars,q.maxStars)
  emit('stars',PLAYER,{value:q.stars,at})
  if(!q.stars) emit('escape',PLAYER,{value:0,at})
}

// 在镜头后方匀速驶入。先给急弯、落地点、恢复路径和已经占位的车辆让路。
function entry(s:RaceState,road:Road,id:number) {
  const p=s.riders[PLAYER], pos=p.s-REAR
  if(pos<FIRST_BEND_END || !ready(p) || p.h>.2 || p.s>road.length-65) return
  const lane=road.sample(pos)
  if(!lane.safe || !road.sample(p.s).safe || Math.abs(lane.curvature)>.0035) return
  if(s.traffic.some(c=>c.speed<0 && c.s>pos-8 && c.s<p.s+60) &&
      (lane.width<13 || s.police.some(c=>c.duty==='pursuit'))) return
  const others=[...s.riders,...s.police]
  const sign=id%2?1:-1
  for(const d of [1.8*sign,-1.8*sign,0,3.4*sign,-3.4*sign]){
    if(others.some(r=>Math.abs(r.s-pos)<15 && Math.abs(r.d-d)<(r.recovery?3:1.5))) continue
    if(s.traffic.some(c=>Math.abs(c.s-pos)<42 && Math.abs(c.d-d)<c.width/2+1)) continue
    const c:PoliceState={...rider(id),duty:'pursuit',style:'police',activeRival:false,
      rank:0,name:'巡警',color:0xe7f1ff,s:pos,d,speed:clamp(p.speed+6,16,53),nitro:100}
    return c
  }
}

// 第一辆争取从侧面赶上，后续车辆错开跟随，避免多车并排堵住公路。
function controls(s:RaceState, road:Road, c:PoliceState, slot:number, joining:boolean) {
  const p=s.riders[PLAYER], frame=neutral(s.step)
  if(!riding(c))return frame
  const lane=road.sample(c.s+c.speed*.13)
  const dangerous=!lane.safe || Math.abs(lane.curvature)>.0035 || !ready(p)
  const gap=p.s-c.s, leaving=c.duty==='leaving'
  const lag=(dangerous?12:p.speed<10?2.8:.3)+slot*5.5
  const delta=gap-lag
  // 跟车速度差受剩余制动距离限制，避免玩家紧急刹停后警摩冲过身侧。
  const approach=Math.sqrt(p.speed*p.speed+34*Math.max(0,delta))-p.speed
  let speed=leaving ? (p.speed<24?35:p.speed-15)
    : p.speed+clamp(delta*.95,-22,Math.min(14,approach))
  const sign=Math.abs(gap)<5 ? (c.d<p.d?-1:1) : (c.id%2?1:-1)
  const limit=lane.width/2-1
  const desired=leaving ? sign*3.5 : clamp(p.d+sign*(dangerous?2.6:1.55),-limit,limit)
  const obstacles=[...s.riders,...s.police,...s.traffic]
  let target=c.d, best=Infinity
  for(const d of [desired,c.d,-3.8,-1.9,0,1.9,3.8]){
    let cost=Math.abs(d-desired)+.15*Math.abs(d-c.d)
    for(const b of obstacles){
      if(b===c || ('finishTime' in b && (b.finishTime!==null || b.retired)))continue
      const ds=b.s-c.s, approach=c.speed-b.speed
      if(ds < -4 || ds>6+Math.max(0,approach)*1.7)continue
      const space='width' in b ? b.width/2+1 : b.recovery||b.protection ? 2.5:1.18
      if(Math.abs(ds)<4 && (b.d-c.d)*(b.d-d)<0)cost+=100
      if(Math.abs(b.d-d)<space)cost+=20+space-Math.abs(b.d-d)
    }
    if(cost<best){target=d; best=cost}
  }
  for(const b of obstacles){
    if(b===c || b.s<=c.s || b.speed<0 || ('retired' in b && b.retired))continue
    const half='width' in b ? b.width/2+.75 : 1.05
    if(Math.abs(c.d-b.d)<half && b.s-c.s<4+Math.max(0,c.speed-b.speed)*.65)
      speed=Math.min(speed,b.speed-1)
  }
  const error=Math.max(0,speed)-c.speed
  frame.steer=clamp(steeringForCurve(c.speed,lane.curvature)+(target-c.d)*.29-
    c.speed*Math.sin(c.yaw)*.06,-1,1)
  const cruise=(.9+.0012*c.speed*c.speed+9.81*Math.sin(lane.slope))/Math.max(1,11.3-7*c.speed/51)
  frame.throttle=clamp(cruise+error*.35,0,1)
  frame.brake=clamp((-error-.5)*.24,0,1)
  if(!leaving && p.brake && p.speed>1 && c.speed>=p.speed && gap<lag+Math.max(0,c.speed*c.speed-p.speed*p.speed)/34+3)
    frame.brake=Math.max(frame.brake,p.brake)
  // 只有首次接近时允许消耗自带的氮气。贴近后玩家冲刺可以真正拉开距离。
  frame.nitro=joining && !leaving && !dangerous && !p.boosting && p.speed>36 &&
    gap>1.2 && error>.22 && c.nitro>0 && Math.abs(lane.curvature)<.0028
  return frame
}

interface Interval { start:number; end:number }
// 相对运动按步内线性插值，取落在指定范围内的时间交集。
function clip(w:Interval,a:number,b:number,lo:number,hi:number) {
  if(a===b) return a>=lo && a<=hi
  const u=(lo-a)/(b-a), v=(hi-a)/(b-a)
  w.start=Math.max(w.start,Math.min(u,v))
  w.end=Math.min(w.end,Math.max(u,v))
  return w.start<w.end
}

// 多辆警摩同时靠近只走一只表。若一辆离开、另一辆随后才到，中间的空隙清空进度。
function pressure(s:RaceState, before:RiderState[]) {
  const p=s.riders[PLAYER], prev=before[PLAYER]
  if(!s.pursuit.stars || !ready(p) || !riding(prev) || Math.min(p.speed,prev.speed)>=STOP) return {progress:0}
  const spans:Interval[]=[]
  for(const c of s.police){
    if(c.duty!=='pursuit'||!ready(c))continue
    const old=before.find(r=>r.id===c.id)
    if(!old || !riding(old))continue
    const w={start:Math.max(prev.protection,prev.stun,old.protection,old.stun)/DT,end:1}
    if(clip(w,prev.speed,p.speed,0,STOP) &&
       clip(w,old.s-prev.s,c.s-p.s,-5,5) && clip(w,old.d-prev.d,c.d-p.d,-3,3) &&
       clip(w,old.h-prev.h,c.h-p.h,-.65,.65) && w.start<w.end)spans.push(w)
  }
  let duration=s.pursuit.arrest*ARREST, through=0
  for(const {start,end} of spans.sort((a,b)=>a.start-b.start)){
    if(start>through+EPS)duration=0
    const begin=Math.max(start,through)
    if(begin>=end)continue
    const needed=(ARREST-duration)/DT
    if(needed<=end-begin+EPS){
      const at=clamp(begin+needed,0,1)
      if(prev.speed+(p.speed-prev.speed)*at<STOP-EPS)return {progress:1,at}
    }
    duration+=(end-begin)*DT
    through=end
  }
  return {progress:through===1 && p.speed<STOP ? duration/ARREST:0}
}

export function createPolice(road:Road) {
  let nextId=100, nextArrival=0, heatedStep=-1
  const joining=new Set<number>()

  // 离散事故由比赛调度器去重。连续超速在本模块按实际比赛秒数计时。
  function addHeat(s:RaceState,amount:number,at:number,emit:Emit) {
    if(!racing(s) || amount<=0)return
    heatedStep=s.step
    s.pursuit.unseen=0
    const old=s.heat
    s.heat=Math.min(100,old+amount)
    if(s.heat!==old)emit('heat',PLAYER,{value:s.heat,at})
    stars(s,at,emit)
  }

  function decide(s:RaceState,emit:Emit){
    const frames=new Map<number,InputFrame>()
    if(!racing(s))return frames
    const p=s.riders[PLAYER], q=s.pursuit
    let active=0
    for(const c of s.police){
      if(c.duty==='pursuit'){
        // 一起摔车后可能分别停在两边路肩，已停住的警摩不能原地横移或倒车。
        const stranded=ready(c) && ready(p) && p.speed<1 && c.speed<1 &&
          c.s>=p.s-5 && Math.abs(c.d-p.d)>3
        if(active>=q.stars || q.unseen>=ESCAPE || c.retired || stranded || (p.speed<STOP && c.s>p.s+5))
          c.duty='leaving'
        else active++
      }
      if(c.duty==='leaving' || p.s-c.s<(p.boosting?20:1.2))joining.delete(c.id)
    }
    // 驶离后等完全离开追尾镜头或远雾再回收。
    s.police=s.police.filter(c=>c.duty==='pursuit' || (c.s>p.s-75 && c.s<p.s+490))
    if(active<q.stars && s.police.length<3 && q.unseen<1 && s.time>=nextArrival){
      while(s.police.some(c=>c.id===nextId))nextId++
      const c=entry(s,road,nextId)
      if(c){
        nextId++
        s.police.push(c)
        joining.add(c.id)
        nextArrival=s.time+1.65
        emit('chase',c.id,{target:PLAYER,side:side(p,c),value:q.stars})
      }
    }
    let slot=0
    for(const c of s.police)frames.set(c.id, controls(s,road,c,c.duty==='pursuit'?slot++:0,joining.has(c.id)))
    return frames
  }

  function track(s:RaceState,emit:Emit) {
    const p=s.riders[PLAYER],q=s.pursuit
    let nearest=Infinity
    q.direction=null
    for(const c of s.police){
      if(c.duty!=='pursuit' || !riding(c))continue
      const distance=Math.hypot(c.s-p.s,c.d-p.d)
      if(distance<nearest){
        nearest=distance
        q.direction=distance<100 ? side(p,c):null
      }
    }
    if(nearest<=SIGHT || heatedStep===s.step){q.unseen=0;return}
    // 升星前、首次增援还在等待安全入场时均不算逃脱。
    if(!s.police.some(c=>c.duty==='pursuit') && !q.unseen)return
    q.unseen+=DT
    if(q.unseen<ESCAPE-EPS)return
    if(q.unseen<=ESCAPE+EPS){
      q.unseen=ESCAPE
      q.direction=null
      nextArrival=Math.max(nextArrival,s.time+4)
      for(const c of s.police)c.duty='leaving'
      return
    }
    s.heat=Math.max(0,s.heat-5*DT)
    stars(s,1,emit)
    if(!s.heat)q.unseen=0
  }

  function schedule(s:RaceState,before:RiderState[],emit:Emit,arrest:(at:number)=>void):Scheduled[] {
    if(!racing(s))return []
    const q=s.pursuit,p=s.riders[PLAYER],prev=before[PLAYER], pending:Scheduled[]=[]
    const speed=p.speed
    const fast={start:0,end:1}
    const above=riding(prev) && Math.max(prev.speed,speed)>LIMIT &&
      clip(fast,prev.speed,speed,LIMIT,Infinity)
    const carried=prev.speed>LIMIT?q.speeding:0
    const elapsed=above?carried+(fast.end-fast.start)*DT:0
    if(elapsed+EPS>=PERIOD){
      const at=clamp(fast.start+(PERIOD-carried)/DT,0,1)
      pending.push({at,priority:20,run(){
        if(riding(p) && (p.speed===speed || p.speed>LIMIT))addHeat(s,5,at,emit)
      }})
    }
    pending.push({at:1,priority:20,run(){
      if(!racing(s))return
      q.speeding=riding(p)&&p.speed>LIMIT ? Math.max(0,elapsed-(elapsed+EPS>=PERIOD?PERIOD:0)):0
      if(s.heat || q.direction || s.police.length)track(s,emit)
    }})
    if(q.arrest<1 && (q.arrest>0 || (q.stars>0 && Math.min(prev.speed,speed)<STOP))){
      const at=pressure(s,before).at??1
      pending.push({at,priority:30,run(){
        if(!racing(s))return
        // 更早的碰撞、摔车、退赛或警摩失去行动能力均可撤销候选。
        const current=pressure(s,before)
        q.arrest=current.progress
        if(current.at!==undefined && current.at<=at+EPS)arrest(at)
      }})
    }
    return pending
  }
  return {decide,addHeat,schedule}
}
