import {expect,it} from 'vitest'
import {PerspectiveCamera,Vector3} from 'three'
import {roster} from '../src/config/roster'
import {configFor,initialRace} from '../src/config/race'
import {raceUpdate} from '../src/core/simulate'
import {createRoad} from '../src/core/road'
import {DT,motorcycle,type Difficulty} from '../src/core/types'
import {Metrics} from '../src/app/metrics'
import {createCameraRig} from '../src/render/camera'
import {InputTimeline} from '../src/input/timeline'
import {driver} from './fixtures/drive'

const road=createRoad(), seeds=[469352875,4219,621,12345,42,98431,77221,90210]
type Profile='automatic'|'hold'|'escape'|'cruise'

/** 默认油门只做路中纠偏。连踢走真实按下、长按、松开时序，不给角色写动作。 */
function replay(seed:number, difficulty:Difficulty, profile:Profile, count=roster.length) {
  const s=initialRace(1,{...configFor(seed,difficulty),rivals:count}), p=s.riders[0]
  const update=raceUpdate(road), metrics=new Metrics(), steer=driver(profile==='escape'?'boost':'cruise')
  const timeline=new InputTimeline()
  const camera=new PerspectiveCamera(58,844/390,.06,1200)
  const rig=createCameraRig(camera,road), point=new Vector3()
  const stars={steps:0,all:0,one:0,two:0,three:0}
  const fight={rivals:0,police:0,rivalHits:0,policeHits:0,hits:0,extra:0,triples:0,duelSeconds:0,boostSeconds:0,nitro:0}
  let lastId=-1, lastTime=-10, chain=0, release=0
  while(!s.result && s.step<60*360){
    const step=s.step+1, ms=step*DT*1000
    const line=steer(s)
    if(profile==='hold' && !p.recovery && s.phase==='racing' && step>release){
      const target=[...s.riders,...s.police].filter(r=>r.id && !r.recovery && !r.retired && !r.protection &&
        r.finishTime===null && Math.abs(r.s-p.s)<4 && Math.abs(r.d-p.d)>=.6 && Math.abs(r.d-p.d)<2.4)
        .sort((a,b)=>Math.abs(a.s-p.s)-Math.abs(b.s-p.s))[0]
      if(target){
        timeline.push({type:'down',source:'thumb',pad:true,time:ms,control:target.d<p.d?'left':'right'})
        release=step+73
        timeline.push({type:'up',source:'thumb',time:release*DT*1000})
      }
    }
    if(p.recovery){timeline.clear();release=0}
    const input=timeline.read(step,ms,profile!=='cruise' && !p.recovery)
    input.steer=line.steer
    if(profile==='cruise')input.throttle=line.throttle
    if(profile==='escape')input.nitro=line.nitro
    s.step++
    update(s,input,(kind,id,data)=>{
      // 统计实际启动的动作，剔除提前反击、失去目标和只靠近的情况。
      if(kind==='action' && id && motorcycle(s,id)?.attackTarget===0){
        if(p.s>=2400)fight[id>=100?'police':'rivals']++
      }
      if(kind==='hit' && data?.target===0 && p.s>=2400)fight[id>=100?'policeHits':'rivalHits']++
      if(kind==='hit' && id===0 && data?.target!==undefined){
        chain=lastId===data.target && s.time-lastTime<=.8+1e-8 ? chain+1:1
        lastId=data.target;lastTime=s.time
        fight.hits++
        if(chain>=2)fight.extra++
        if(chain===3)fight.triples++
      }
      if(kind==='nitroPickup'&&id===0)fight.nitro++
    })
    metrics.observe(s)
    if(s.duel.target!==null)fight.duelSeconds+=DT
    if(p.boosting)fight.boostSeconds+=DT
    rig.update(s,DT)
    if(s.pursuit.stars!==3 || p.recovery)continue
    // 仅验证躯干中心投影，遮挡、雾效和真机辨识度另行检查。
    camera.updateMatrixWorld(true)
    let visible=0, active=0
    for(const c of s.police){
      if(c.duty!=='pursuit'||c.recovery||c.retired)continue
      active++
      const a=road.sample(c.s)
      point.set(a.center.x+a.right.x*c.d,a.center.y+c.h+1,a.center.z+a.right.z*c.d).project(camera)
      if(Math.max(Math.abs(point.x),Math.abs(point.y),Math.abs(point.z))<1)visible++
    }
    stars.steps++
    if(active===3)stars.all++
    if(visible>=1)stars.one++
    if(visible>=2)stars.two++
    if(visible>=3)stars.three++
  }
  rig.dispose()
  const sections=metrics.report().sections
  const entry={seed,profile,difficulty,count,stars,fight,sections,result:s.result}
  if(process.env.MOBILE_REPORT || process.env.GRID_REPORT)console.log((process.env.GRID_REPORT?'grid-data ':'mobile-data ')+JSON.stringify(entry,(_k,v)=>typeof v==='number'?+v.toFixed(4):v))
  expect(s.result).not.toBeNull()
  return entry
}

it.skipIf(!!process.env.MOBILE_REPORT || !!process.env.GRID_REPORT)('手机全油门与连续侧踢可以真实遇敌、接招和脱离',()=>{
  const auto=replay(4219,'standard','automatic')
  const hold=replay(4219,'standard','hold')
  const escape=replay(4219,'standard','escape')
  expect(auto.fight.rivals).toBeGreaterThan(0)
  expect(auto.fight.police).toBeGreaterThan(0)
  expect(hold.fight.extra).toBeGreaterThan(0)
  expect(escape.fight.boostSeconds).toBeGreaterThan(0)
},30_000)

it.skipIf(!!process.env.GRID_REPORT)('标准自动给油 8 个种子的中后段，按实际可攻击目标和启动动作统计',()=>{
  const runs=seeds.map(seed=>replay(seed,'standard','automatic'))
  expect(runs.every(r=>r.result?.reason==='finish')).toBe(true)
  for(const part of [1,2]){
    const sections=runs.map(r=>r.sections[part])
    const seconds=sections.reduce((n,s)=>n+s.seconds,0)
    const windows=sections.reduce((n,s)=>n+s.windows,0)
    expect(seconds/windows).toBeGreaterThanOrEqual(5)
    expect(seconds/windows).toBeLessThanOrEqual(8)
    expect(sections.reduce((n,s)=>n+s.meanNearby,0)/runs.length).toBeGreaterThanOrEqual(3)
    expect(sections.every(s=>s.windows>0 && s.longestAlone<10)).toBe(true)
  }
  expect(runs.every(r=>r.fight.rivals>=3)).toBe(true)
  expect(runs.filter(r=>r.fight.police>0).length).toBeGreaterThanOrEqual(5)
},40_000)

it.runIf(process.env.MOBILE_REPORT && !process.env.GRID_REPORT)('三档默认全油门与标准巡航、连击、脱离的多种子对照',()=>{
  for(const difficulty of ['standard','casual','challenge'] as const){
    for(const profile of ['automatic','hold','cruise','escape'] as const){
      if(difficulty!=='standard' && profile!=='automatic')continue
      if(difficulty==='standard' && profile==='automatic')continue
      const runs=seeds.map(seed=>replay(seed,difficulty,profile))
      if(profile==='hold'){
        const steps=runs.reduce((sum,r)=>sum+r.stars.steps,0)
        expect(runs.every(r=>r.fight.triples>0)).toBe(true)
        expect(runs.reduce((sum,r)=>sum+r.stars.one,0)/steps).toBeGreaterThan(.6)
        expect(runs.reduce((sum,r)=>sum+r.stars.two,0)/steps).toBeGreaterThan(.3)
      }
      if(profile==='escape'){
        expect(runs.every(r=>r.fight.nitro>=8 && r.fight.hits===0)).toBe(true)
        expect(runs.some(r=>r.result?.rank===1)).toBe(true)
      }
    }
  }
},300_000)

// 只给测试注入额外名单。游戏始终使用 28 名正式对手，40 人样本复用原有驾驶参数。
it.runIf(process.env.GRID_REPORT)('保持同一出发位，单独比较 20、28、40 名对手',()=>{
  const list=roster as (typeof roster[number])[]
  const size=list.length
  try{
    expect(size).toBe(28)
    for(let i=0;i<12;i++)list.push({...list[i*5%size],name:'对照'+i})
    for(const count of [20,28,40]){
      for(const seed of seeds)replay(seed,'standard','automatic',count)
    }
  }finally{
    list.length=size
  }
},150_000)
