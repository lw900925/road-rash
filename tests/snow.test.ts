import { expect,it } from 'vitest'
import { snow } from '../src/config/tracks/snow'
import { configFor,initialRace } from '../src/config/race'
import { applyContact,advanceRecovery } from '../src/core/recovery'
import { DT,type Road } from '../src/core/types'
import { Batch } from '../src/render/world/batch'
import { decorate } from '../src/render/world/snow'

function scenery(road:Road,from:number,to:number,detailed:boolean) {
  const b=new Batch()
  for(let s=from;s<to;s+=4)decorate(b.at(road.sample(s)),road,s,detailed,()=>.46)
  return b.finish()
}

it.each(['express','quick','long'] as const)('雪山 %s 先湿后冰，山口后恢复干地与视距',course=>{
  const road=snow(course)
  expect(road.length).toBe({express:4000,quick:8000,long:28000}[course])
  const surfaces:string[]=[]
  let iceBend=0,maxChange=0,priorGrip=1,storm=false,cliff=false
  for(let s=0;s<road.length;s++){
    const p=road.sample(s)
    if(s<300 && (p.curvature || p.slope))throw new Error('发车直路不足 300 米')
    if(surfaces.at(-1)!==p.surface)surfaces.push(p.surface)
    if(p.surface==='ice')iceBend=Math.max(iceBend,Math.abs(p.curvature))
    maxChange=Math.max(maxChange,Math.abs(p.grip!-priorGrip))
    priorGrip=p.grip!
    if(p.zone.includes('窄路') && p.width<11 && p.pressure!<.5)cliff=true
    if(p.weather===1 && p.sight!<180 && p.pressure!<.4 && p.surface==='ice')storm=true
  }
  const freezes={express:1,quick:2,long:3}[course]
  expect(surfaces).toEqual(['asphalt','wet',...Array(freezes).fill(['ice','wet']).flat(),'asphalt'])
  expect(maxChange).toBeLessThan(.003)
  expect(iceBend).toBeGreaterThan(.003)
  expect(iceBend).toBeLessThan(.004)
  expect(cliff && storm).toBe(true)
  const finish=road.sample(road.length-200)
  expect(finish.zone).toBe('雪峰冲刺')
  expect(finish.sight).toBeGreaterThan(400)
  expect(finish.pressure).toBeGreaterThan(1)
  expect(road.repairs).toHaveLength(course==='long'?2:0)
})

it('28 公里依次经过五个区域，两次维修均在平坦的融雪路面',()=>{
  const road=snow('long')
  expect([0,5000,11000,17000,23000].map(m=>road.sample(m).zone))
    .toEqual(['山脚林地','冰雪过渡','护栏窄路','山口平台','雪峰冲刺'])
  expect(road.repairs?.map(p=>p.s)).toEqual([9333,18667])
  for(const {s,d} of road.repairs!){
    for(let m=s-150;m<=s+90;m+=10){
      const lane=road.sample(m)
      expect(lane.surface).toBe('wet')
      expect(Math.abs(d)).toBeLessThan(lane.width/2-2)
      expect(lane.curvature).toBeCloseTo(0)
      expect(lane.slope).toBeCloseTo(0)
    }
  }
})

it.each([11200,13590,20110])('右侧悬崖 %i 米重撞后人车均留在护栏内并重新上车',s=>{
  const road=snow('long'), lane=road.sample(s)
  const state=initialRace(1,configFor(42,'standard',true,{track:'snow',course:'long',bike:'flame'}))
  state.phase='racing'
  const r=Object.assign(state.riders[0],{s,d:lane.width/2+lane.shoulder-.38,speed:48})
  const phases=new Set<string>()
  applyContact(state,{type:'rail',a:0,b:-1,side:'right',normalSpeed:12,relativeSpeed:48,at:.5},road,()=>{})
  let clearance=Infinity
  for(let i=0;i<4/DT && r.recovery;i++){
    phases.add(r.recovery.phase)
    for(const object of [r.recovery.bike,r.recovery.person]){
      const p=road.sample(object.s)
      clearance=Math.min(clearance,p.width/2+p.shoulder-Math.abs(object.d))
    }
    advanceRecovery(state,r,road,()=>{})
  }
  expect([...phases]).toEqual(['roll','rise','run','mount'])
  expect(clearance).toBeGreaterThan(.6)
  expect(r.durability).toBe(75)
  expect(r.recovery).toBeNull()
  expect(r.protection).toBeGreaterThan(0)
})

it.each([false,true])('画质 detailed=%s 的冰面预告提前约 120 米，护栏接缝贴合路肩',detailed=>{
  const road=snow('long')
  // 对照实际抓地变化，检查每次入冰前的道路两侧都有预告牌顶点。
  let warnings=0
  for(let s=0;s<road.length;s+=4){
    if(road.sample(s+116).surface==='ice' || road.sample(s+120).surface!=='ice')continue
    const g=scenery(road,s,s+4,detailed), vertices=g.getAttribute('position')
    const lane=road.sample(s), b=new Batch().at(lane)
    for(const side of [-1,1]){
      const [x,y,z]=b.local(side*(lane.width/2+lane.shoulder+.78),4.38,.14)
      let gap=Infinity
      for(let i=0;i<vertices.count;i++)gap=Math.min(gap,
        Math.hypot(vertices.getX(i)-x,vertices.getY(i)-y,vertices.getZ(i)-z))
      expect(gap).toBeLessThan(.01)
    }
    warnings++
    g.dispose()
  }
  expect(warnings).toBe(3)
  const s=11160, lane=road.sample(s)
  const [x,y,z]=new Batch().at(lane).local(lane.width/2+lane.shoulder,.81)
  for(const start of [s-4,s]){
    const g=scenery(road,start,start+4,detailed), vertices=g.getAttribute('position')
    let gap=Infinity
    for(let i=0;i<vertices.count;i++)gap=Math.min(gap,
      Math.hypot(vertices.getX(i)-x,vertices.getY(i)-y,vertices.getZ(i)-z))
    expect(gap).toBeLessThan(.01)
    g.dispose()
  }
})

it('长途逐块构建和释放景物，两档都保留路标并可使用 16 位索引',()=>{
  const road=snow('long')
  let full=0,light=0
  for(let s=-120;s<road.length+600;s+=120){
    for(const detailed of [false,true]){
      const g=scenery(road,s,s+120,detailed)
      g.computeBoundingSphere()
      expect(g.index?.array).toBeInstanceOf(Uint16Array)
      expect(Number.isFinite(g.boundingSphere!.radius)).toBe(true)
      const count=g.getAttribute('position').count
      if(detailed)full+=count
      else light+=count
      g.dispose()
    }
  }
  expect(light).toBeGreaterThan(0)
  expect(light).toBeLessThan(full)
})
