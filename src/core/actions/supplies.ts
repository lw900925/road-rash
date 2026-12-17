import { bikes } from '../../config/catalog'
import { sprintDistance } from '../modes/race'
import { FIRST_BEND_END } from '../road'
import { PLAYER, type Emit, type Item, type NitroSupply, type RaceState, type RiderState, type Road, type Scheduled, type Supply } from '../types'

const items:Item[]=['bat','baton','chain']
const nitroGroups={casual:12,standard:10,challenge:9}
const FIRST_NITRO=450
const NITRO_LINE=1.8, NITRO_REACH=.9
const MIN_SEPARATION=65
export const REPAIR_REACH=.9

/** 道路滚动窗口只保存坐标。保留仍在窗口内的领取资格，先于车流和对手决策同步。 */
export function syncRepairs(s:RaceState,road:Road) {
  if(!road.endless)return
  const points=road.repairs??[]
  if(points.length===s.repairs.length && points.every((point,i)=>s.repairs[i].id===point.id))return
  s.repairs=points.map(point=>s.repairs.find(stop=>stop.id===point.id)??{...point,claimed:[]})
}

export function draw(s:RaceState, stream:'transfer'|'supplies') {
  const seed=(Math.imul(s.random[stream],1664525)+1013904223)>>>0
  s.random[stream]=seed
  return seed/4294967296
}

function clearRoad(road:Road,s:RaceState,position:number,arrival:number,nitro=false){
  // 维修预告牌和进场侧线之间不穿插别的拾取提示。
  if(s.repairs.some(stop=>position>=stop.s-135 && position<=stop.s+MIN_SEPARATION)) return false
  // 预留约两秒观察和选线，避开盲弯、坡顶、落地点和预计同时到达的车流。
  for(let offset=-100;offset<=40;offset+=10){
    const lane=road.sample(position+offset)
    if(!lane.safe || lane.landing || lane.pressure===0 || (lane.sight??Infinity)<100 ||
      Math.abs(lane.curvature)>.0033 || lane.width<10 || (lane.grip??1)<.65 ||
      (lane.surface!=='asphalt' && lane.surface!=='wet')) return false
  }
  if(s.riders.some(r=>r.recovery && Math.abs(r.recovery.start.s-position)<50)) return false
  // 氮气只放内侧。两辆外道车同时经过时，只要完整拾取范围与车身仍留有净距就可通过。
  const clearance=nitro ? NITRO_LINE+NITRO_REACH+bikes[s.config.bike].width/2+.25 : 3.75
  let nearby=0
  for(const car of s.traffic) {
    if(Math.abs(car.s-position)<30 || Math.abs(car.s+car.speed*arrival-position)<40) {
      if(Math.abs(car.d)<clearance+car.width/2 || (!nitro && ++nearby>1)) return false
    }
  }
  return true
}

const canCollect=(r:RiderState)=>!r.retired && r.finishTime===null && !r.recovery &&
  !r.protection && !r.stun && r.stamina>0 && r.durability>0

// 首组在中线，后续交替提供侧线、左右二选一和中线补给。换边不消耗装备或反击的随机数。
function placeNitro(s:RaceState,position:number,group:number) {
  const line=(s.config.seed & 1) ? -NITRO_LINE : NITRO_LINE
  const routes=[[0],[-line],[-NITRO_LINE,NITRO_LINE],[line]]
  // 无尽不预设总组数。负偶数给氮气组，负奇数给装备，避免长局与车辆、维修点撞号。
  const id=s.config.mode==='endless' ? -2*(group+1) : 30_000+group
  for(const d of routes[group%routes.length]) {
    s.nitroSupplies.push({id,s:position,d,claimed:[]})
  }
}

function collect(s:RaceState,before:RiderState[],drop:Supply|NitroSupply,scheduled:Scheduled[],emit:Emit,repair:boolean) {
  const shared='claimed' in drop
  // 同一把扳手的候选按实际越线时刻结算。占用只维持本次模拟步，后车无需等计时器。
  let wrenchTaken=false
  // 参赛数组保持编号顺序，完全同刻的装备候选由稳定排序保留较小编号。
  for(const r of s.riders){
    if(r.s<drop.s || !canCollect(r)) continue
    const start=before[r.id]
    if(!start || start.recovery || start.s>drop.s || (repair && start.s===drop.s) || r.s<=start.s) continue
    const at=(drop.s-start.s)/(r.s-start.s)
    const d=start.d+(r.d-start.d)*at, h=start.h+(r.h-start.h)*at
    // 库存充足的对手只顺路拿轮迹上的装备。氮气不占装备槽，所有参赛车手拾取距离相同。
    const reach=repair ? REPAIR_REACH : shared ? NITRO_REACH : r.id===PLAYER || r.uses<=1 ? .72 : .26
    if(Math.abs(d-drop.d)>reach || h>(repair ? 1e-6 : .45)) continue
    scheduled.push({at,priority:15,run:()=>{
      // 更早的碰撞、冲线或拾取可能让本次候选失效。
      if(!canCollect(r) || r.s<drop.s || s.result) return
      if(shared){
        if(drop.claimed.includes(r.id)) return
        if(repair){
          if(wrenchTaken || !s.repairs.includes(drop)) return
          wrenchTaken=true
          const value=Math.min(25,100-r.durability)
          r.durability+=value
          drop.claimed.push(r.id)
          emit('repairPickup',r.id,{at,target:drop.id,value})
          return
        }
        if(!s.nitroSupplies.includes(drop)) return
        // 同组任意线路只领一次。按组号标记，快照或回放不依赖数组引用别名。
        for(const bottle of s.nitroSupplies) if(bottle.id===drop.id) bottle.claimed.push(r.id)
        const value=Math.min(40,100-r.nitro)
        r.nitro+=value
        emit('nitroPickup',r.id,{at,target:drop.id,value})
      } else {
        const index=s.supplies.indexOf(drop)
        if(index<0) return
        s.supplies.splice(index,1)
        r.item=drop.item
        r.uses=5
        emit('pickup',r.id,{at,target:drop.id,item:drop.item,value:r.uses})
      }
    }})
  }
}

/** 每局单独生成，补给在最前方车手的视距之外就位，落在末位选手后才回收。 */
export function createSupplies(road:Road) {
  const endless=road.endless
  const lastNitro=endless ? 0 : road.length-sprintDistance(road.length)
  let next=(road.firstBendEnd??FIRST_BEND_END)+140, serial=endless ? -3 : 20_000
  let group=0, fuelAt=FIRST_NITRO
  return (s:RaceState,before:RiderState[],emit:Emit):Scheduled[]=>{
    const scheduled:Scheduled[]=[]
    if(s.phase!=='racing' || s.result) return scheduled
    // 维修资格属于本局，跨局共享的路线只保存标记的固定坐标。
    if(s.config.course==='long' && !s.repairs.length && road.repairs?.length)
      s.repairs=road.repairs.map(point=>({...point,claimed:[]}))
    const player=s.riders[PLAYER]
    let front=player, tail=front.s
    for(const r of s.riders) {
      if(r.retired || r.finishTime!==null) continue
      // 长时间停车时，已驶离活动区的对手不能再带着整条补给队列前进。
      if(endless && r.s>player.s+1100)continue
      if(r.s>front.s) front=r
      tail=Math.min(tail,r.s)
    }
    // 无尽按每 8 公里的组数安排。绕开盲弯、维修区或车流时，后续各组仍按原计划投放。
    const perEight=nitroGroups[s.config.difficulty]
    const count=endless ? Infinity : Math.max(2,Math.round(perEight*road.length/8000))
    if(endless && fuelAt<=front.s){
      group=Math.max(group+1,Math.ceil((front.s+500-FIRST_NITRO)*perEight/8000))
      fuelAt=FIRST_NITRO+group*8000/perEight
    }
    if(group<count && fuelAt<=front.s+600 && fuelAt<road.length-120){
      const arrival=(fuelAt-front.s)/Math.max(38,front.speed)
      if(fuelAt>front.s && (!clearRoad(road,s,fuelAt,arrival,true) ||
         s.supplies.some(item=>Math.abs(item.s-fuelAt)<MIN_SEPARATION))) {
        fuelAt+=10
      } else {
        if(fuelAt>front.s) placeNitro(s,fuelAt,group)
        group++
        const planned=FIRST_NITRO+(endless ? group*8000/perEight : (lastNitro-FIRST_NITRO)*group/(count-1))
        fuelAt=Math.max(planned,fuelAt+300)
      }
    }
    if(next<=front.s+520 && next<road.length-120){
      next=Math.max(next,front.s+500)
      const arrival=(next-front.s)/Math.max(38,front.speed)
      if(next<road.length-120 && clearRoad(road,s,next,arrival) &&
        !s.nitroSupplies.some(bottle=>Math.abs(bottle.s-next)<MIN_SEPARATION)) {
        // 分散在三条线路，各有独立编号。领先者拾走一件，后车仍可争夺其余补给。
        const first=Math.floor(draw(s,'supplies')*items.length)
        const spread=2.45+draw(s,'supplies')*.55
        const offset=draw(s,'supplies')
        const middle=offset<.50 ? 0:offset<.75 ? 1.05:-1.05
        for(const [i,d] of [-spread+middle*.5,middle,spread+middle*.5].entries()){
          s.supplies.push({id:serial,s:next,d,item:items[(first+i)%items.length]})
          serial+=endless ? -2 : 1
        }
        next+=260+draw(s,'supplies')*120
      } else next+=35
    }

    const cutoff=endless ? Math.max(tail-65,player.s-650) : tail-65
    while(s.supplies.length && s.supplies[0].s<cutoff) s.supplies.shift()
    while(s.nitroSupplies.length && s.nitroSupplies[0].s<cutoff) s.nitroSupplies.shift()
    for(const drops of [s.supplies,s.nitroSupplies,s.repairs]){
      for(const drop of drops){
        if(drop.s>front.s) break
        if(drop.s>=cutoff) collect(s,before,drop,scheduled,emit,drops===s.repairs)
      }
    }
    return scheduled
  }
}
