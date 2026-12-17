import { highlandPool } from '../../config/tracks/highland'
import { neonPool } from '../../config/tracks/neon'
import { snowPool } from '../../config/tracks/snow'
import { sunsetPool } from '../../config/tracks/sunset'
import type { Landmark, RepairPoint, Road, RoadSample, TrackId, Vec } from '../types'
import { bakeRoad, type Segment } from './route'

const pools={sunset:sunsetPool,neon:neonPool,highland:highlandPool,snow:snowPool}
const INTERVAL=8000
// 前车预判、道路绘制、追捕和事故恢复均可跨越相邻的维修点。
const MARGIN=2300

function fits(a:Segment,b:Segment) {
  const delta=Math.abs((a.width??14.4)-(b.width??14.4))
  return (a.heading?.at(-1)?.[1]??0)===(b.heading?.[0][1]??0) &&
    (a.slope?.at(-1)?.[1]??0)===(b.slope?.[0][1]??0) && delta*Math.PI/2<=b.length*.02
}

/** 每两个维修点之间独立抽取。打乱同主题的实赛路段，转向镜像不会改变曲率绝对值。 */
function compose(track:TrackId,seed:number,index:number) {
  let state=(seed^Math.imul(index,0x9e3779b9))>>>0
  function random(){
    state=(Math.imul(state,1664525)+1013904223)>>>0
    return state/4294967296
  }
  const pool=pools[track], segments:Segment[]=[]
  let left=INTERVAL
  function add(group:Segment[]){
    const mirror=random()<.5
    for(const piece of group){
      segments.push(mirror && piece.heading ?
        {...piece,heading:piece.heading.map(([m,v])=>[m,-v])} : piece)
      left-=piece.length
    }
  }
  add([pool.start])
  let technical=true
  for(;;){
    const previous=segments.at(-1)!
    const recent=segments.slice(-3)
    const choices=(groups:Segment[][])=>groups.filter(group=>
      group.reduce((total,seg)=>total+seg.length,0)<=left-560 &&
      fits(previous,group[0]) && !group.some(seg=>recent.some(last=>last.zone===seg.zone)))
    let options=choices(technical?pool.technical:pool.open)
    // 难段之后只接宽缓段。余量不足时进入维修直道，不截断隧道和落地区。
    if(!options.length && technical)options=choices(pool.open)
    if(!options.length)break
    const choice=options[Math.floor(random()*options.length)]
    add(choice)
    technical=!pool.technical.includes(choice)
  }
  // 末段沿用下一段发车路的宽度、视距与抓地，至少留出最后 320 米连续直线。
  const bend=left-320
  const approach:Segment={...pool.start,zone:pool.service,length:left,bridge:false,slope:undefined,
    heading:bend<640?undefined:[[0,0],[Math.floor(bend/2),random()<.5?.28:-.28],[bend,0],[left,0]]}
  segments.push(approach)
  return bakeRoad(track,segments,INTERVAL)
}

interface Block {
  index:number; path:Road; origin:Vec; end:Vec; firstSection:number
}

/** s 始终是累计弧长。局部曲线只保留一至两个区间，世界坐标用双精度端点衔接。 */
export function createEndlessRoad(track:TrackId,seed:number):Road {
  let active:Block[]=[]
  let spare:Block|undefined
  const landmarks:Landmark[]=[],repairs:RepairPoint[]=[]

  function build(index:number,origin:Vec):Block {
    const path=compose(track,seed,index)
    const delta=path.sample(INTERVAL).center
    const end={x:origin.x+delta.x,y:origin.y+delta.y,z:origin.z+delta.z}
    return {index,path,origin,end,firstSection:0}
  }
  function blockAt(index:number):Block {
    for(const block of active)if(block.index===index)return block
    if(spare?.index===index)return spare
    // 正常驾驶只需从当前区间生成下一区间。远距离调试采样从最近的已知端点重建，
    // 不修改对外可见的窗口或任何比赛随机序列，也不缓存沿途全部路段。
    let previous:Block|undefined
    for(const block of active)if(block.index<index)previous=block
    if(spare && spare.index<index && (!previous||spare.index>previous.index))previous=spare
    let block=previous??build(0,{x:0,y:0,z:0})
    while(block.index<index)block=build(block.index+1,block.end)
    spare=block
    return block
  }
  function sample(s:number):RoadSample {
    if(!Number.isFinite(s))throw new RangeError('无尽道路必须按有限里程采样')
    const index=Math.max(0,Math.floor(s/INTERVAL))
    const block=blockAt(index)
    const point=block.path.sample(s-index*INTERVAL)
    point.s=s
    point.center.x+=block.origin.x
    point.center.y+=block.origin.y
    point.center.z+=block.origin.z
    point.section=block.firstSection+point.section!
    return point
  }
  function advance(meters:number){
    if(!Number.isFinite(meters))throw new RangeError('无尽道路必须按有限里程移动')
    const first=Math.max(0,Math.floor((meters-MARGIN)/INTERVAL))
    const last=Math.max(0,Math.floor((meters+MARGIN)/INTERVAL))
    if(active[0]?.index===first && active.at(-1)?.index===last)return
    active=first===last?[blockAt(first)]:[blockAt(first),blockAt(last)]
    spare=undefined
    landmarks.length=repairs.length=0
    for(const block of active){
      const base=block.index*INTERVAL
      block.firstSection=landmarks.length
      for(const {s,zone} of block.path.landmarks!)landmarks.push({s:s+base,zone})
      if(block.index>first){
        const n=block.index
        const d=(n%2?1:-1)*(sample(base).width/2-2.25)
        repairs.push({id:40000+n,s:base,d})
      }
    }
  }
  advance(0)
  return {track,length:Infinity,endless:true,firstBendEnd:640,sample,advance,landmarks,repairs}
}
