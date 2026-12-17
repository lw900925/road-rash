import { isOriginal } from '../../config/catalog'
import { contest } from '../rivals/roadcraft'
import { forgetRider, intensity } from '../rivals/endless'
import { rider } from '../../config/race'
import { PATROL_SPEED } from '../physics'
import { patrolFrame, ready, SIGHT, riding, rotationTime, side, type Patrol } from './patrol'
import { DT, PLAYER, type Emit, type InputFrame, type PoliceState, type RaceState,
  type RiderState, type Road, type Scheduled } from '../types'

const STARS = [25, 50, 80]
const LIMIT = 180 / 3.6, STOP = 15 / 3.6
const PERIOD = 5, ESCAPE = 5, ARREST = 3
const REAR = 48, BEHIND_CAMERA = 16
const EPS = 1e-9
const clamp=(x:number, min:number, max:number)=>Math.max(min,Math.min(max,x))
const racing=(s:RaceState)=>s.phase==='racing' && !s.result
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
  if(pos<(road.firstBendEnd??640) || !ready(p) || p.h>.2 || p.s>road.length-65) return
  const lane=road.sample(pos), current=road.sample(p.s)
  if(!lane.safe || !current.safe || Math.abs(lane.curvature)>.0035) return
  const adapt=!isOriginal(s.config)
  if(adapt && Math.min(contest(lane),contest(current),contest(road.sample(p.s+Math.max(30,p.speed))))<.6)return
  const others=[...s.riders,...s.police]
  const sign=id%2?1:-1
  for(const d of [1.8*sign,-1.8*sign,0,3.4*sign,-3.4*sign,4.9*sign,-4.9*sign]){
    if(adapt && Math.abs(d)>lane.width/2-.85)continue
    if(others.some(r=>Math.abs(r.s-pos)<15 && Math.abs(r.d-d)<(r.recovery?3:1.5))) continue
    if(s.traffic.some(c=>Math.abs(c.s-pos)<42 && Math.abs(c.d-d)<c.width/2+1)) continue
    const c:PoliceState={...rider(id),duty:'pursuit',style:'police',activeRival:false,
      rank:0,name:'巡警',color:0xe7f1ff,s:pos,d,speed:clamp(p.speed+6,16,PATROL_SPEED),nitro:100,item:'baton',uses:5}
    return c
  }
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
  const pilots=new WeakMap<PoliceState,Patrol>()
  let rotation=0, nextRotation=0
  function pilot(c:PoliceState, time:number) {
    let ai=pilots.get(c)
    if(!ai) {
      ai={entered:time,joined:false,lostSince:null,warningAt:null,retryAt:0}
      pilots.set(c,ai)
    }
    return ai
  }

  // 离散事故由比赛调度器去重。连续超速在本模块按实际比赛秒数计时。
  function addHeat(s:RaceState,amount:number,at:number,emit:Emit,speeding=false) {
    if(!racing(s) || amount<=0)return
    // 超速仍积热，但不会让已在视野外的警摩每隔五秒重新发现玩家。
    if(!speeding){
      heatedStep=s.step
      s.pursuit.unseen=0
    }
    const old=s.heat
    s.heat=Math.min(100,old+amount)
    if(s.heat!==old)emit('heat',PLAYER,{value:s.heat,at})
    stars(s,at,emit)
  }

  function decide(s:RaceState,emit:Emit){
    const frames=new Map<number,InputFrame>()
    if(!racing(s))return frames
    const p=s.riders[PLAYER], q=s.pursuit
    if(p.boosting)nextArrival=Math.max(nextArrival,s.time+1.5)
    let active=0
    for(const c of s.police){
      if(c.duty==='pursuit'){
        // 一起摔车后可能分别停在两边路肩，已停住的警摩不能原地横移或倒车。
        const stranded=ready(c) && ready(p) && p.speed<1 && c.speed<1 &&
          c.s>=p.s-5 && Math.abs(c.d-p.d)>3
        const ai=pilot(c,s.time)
        const distance=Math.hypot(p.s-c.s,p.d-c.d)
        if(distance<=SIGHT)ai.joined=true
        if(distance>SIGHT || !riding(c))ai.lostSince??=s.time
        else ai.lostSince=null
        // 单车掉队不能长期占住星级名额。所有人同时失联则按全队的逃脱计时处理。
        const down=c.recovery && p.s-c.s>BEHIND_CAMERA
        const lost=down || ai.lostSince!==null && s.time-ai.lostSince>ESCAPE
        if(active>=q.stars || q.unseen>=ESCAPE || c.retired || stranded || lost || (ready(p) && p.speed<STOP && c.s>p.s+5))
          c.duty='leaving'
        else active++
      }
    }
    // 驶离后等完全离开追尾镜头或远雾再回收。
    s.police=s.police.filter(c=>c.duty==='pursuit' || (c.s>p.s-BEHIND_CAMERA && c.s<p.s+490))
    if(active<q.stars && s.police.length<3 && q.unseen<1 && s.time>=nextArrival){
      // 无尽可能持续数小时。保留 100～999 给警摩，避开从 1000 开始的社会车编号。
      if(s.endless && nextId>=1000)nextId=100
      while(s.police.some(c=>c.id===nextId))nextId=s.endless && nextId===999 ? 100 : nextId+1
      const c=entry(s,road,nextId)
      if(c){
        nextId++
        if(s.endless)forgetRider(s,c.id)
        s.police.push(c)
        nextArrival=s.time+1.2/intensity(s)
        emit('chase',c.id,{target:PLAYER,side:side(p,c),value:q.stars})
      }
    }
    // 贴近、前方争位、后方接替。只轮换已接近的警摩，远处增援不夺走当前贴身位置。
    const close=s.police.filter(c=>c.duty==='pursuit' && ready(c) && Math.abs(c.s-p.s)<14)
    if(close.length<2){
      rotation=0
      nextRotation=s.time+rotationTime(s)
    }else if(s.time>=nextRotation){
      rotation=(rotation+1)%close.length
      nextRotation=s.time+rotationTime(s)
    }
    for(const c of s.police){
      const index=close.indexOf(c)
      const slot=index<0 ? 0 : (index+rotation)%close.length
      frames.set(c.id,patrolFrame(s,road,c,pilot(c,s.time),slot,emit))
    }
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
    // 增援从 48 米外驶入，首段接近不向玩家误报「即将逃脱」。
    if(!q.unseen && s.police.some(c=>{
      const ai=pilots.get(c)
      return c.duty==='pursuit' && ai && !ai.joined && s.time-ai.entered<3 && p.s-c.s<=REAR+1
    }))return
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
        if(riding(p) && (p.speed===speed || p.speed>LIMIT))addHeat(s,5,at,emit,true)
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
