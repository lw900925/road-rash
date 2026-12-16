import { expect, it } from 'vitest'
import { neutral, rider } from '../src/config/race'
import { neon } from '../src/config/tracks/neon'
import { drive, steeringForCurve } from '../src/core/physics'
import type { Road } from '../src/core/types'
import { Batch } from '../src/render/world/batch'
import { decorate } from '../src/render/world/neon'

for(const [course,length] of [['express',4000],['quick',8000],['long',22000]] as const){
  it(course+' 保留滨水发车、商圈、干燥隧道、湿弯和高架冲刺',()=>{
    const road=neon(course)
    expect(road.length).toBe(length)
    expect(road.landmarks?.filter(l=>!l.zone.startsWith('隧道')).map(l=>l.zone))
      .toEqual(['滨水大道','商圈慢车','海底隧道','湿滑立交','高架夜景'])
    expect(road.sample(0)).toMatchObject({bridge:true,surface:'wet'})
    expect(road.sample(length)).toMatchObject({bridge:true,zone:'高架夜景',curvature:0})
    let prev=road.sample(0), maxBend=0, maxError=0, gripStep=0
    const wetTurns=new Set<number>()
    for(let s=1;s<=length;s++){
      const r=road.sample(s)
      const d=Math.hypot(r.center.x-prev.center.x,r.center.y-prev.center.y,r.center.z-prev.center.z)
      maxError=Math.max(maxError,Math.abs(d-1))
      maxBend=Math.max(maxBend,Math.abs(r.curvature))
      gripStep=Math.max(gripStep,Math.abs(r.grip!-prev.grip!))
      if(s<=300 && (r.heading || r.slope))throw Error(s+' 米发车直道不平直')
      if(r.zone==='湿滑立交' && r.surface==='wet' && Math.abs(r.curvature)>.002)
        wetTurns.add(Math.sign(r.curvature))
      prev=r
    }
    expect(wetTurns.size).toBe(2)
    expect(maxBend).toBeLessThan(.005)
    expect(maxError).toBeLessThan(.00001)
    expect(gripStep).toBeLessThan(.003)
    const inside=road.landmarks!.find(l=>l.zone==='海底隧道')!.s
    const exit=road.landmarks!.find(l=>l.zone==='隧道出口')!.s
    expect(road.sample((inside+exit)/2)).toMatchObject({tunnel:true,surface:'asphalt',weather:0})
    expect(road.sample(exit+150)).toMatchObject({tunnel:false,surface:'wet',pressure:.48,curvature:0})
    expect(road.repairs).toHaveLength(course==='long'?2:0)
  })

  it(course+' 单车按前方曲率和横向偏移修正方向可驶完全程',()=>{
    const road=neon(course)
    const r=Object.assign(rider(0),{s:0,d:0})
    const input={...neutral(),throttle:1}
    let max=0
    for(let i=0;i<length*2 && r.s<length;i++){
      const lane=road.sample(r.s+r.speed*.13)
      input.steer=steeringForCurve(r.speed,lane.curvature)-r.d*.25
      drive(r,input,road)
      max=Math.max(max,Math.abs(r.d))
    }
    expect(r.s).toBeGreaterThanOrEqual(length)
    expect(max).toBeLessThan(2)
  })
}

it('长途各区按累计公里数衔接，维修点两侧有可选线的直路',()=>{
  const road=neon('long')
  expect([0,4000,8000,12000,17000].map(s=>road.sample(s).zone))
    .toEqual(['滨水大道','商圈慢车','隧道入口','湿滑立交','高架夜景'])
  expect(road.repairs?.map(p=>p.s)).toEqual([7333,14667])
  for(const p of road.repairs!){
    for(let s=p.s-130;s<=p.s+55;s+=5){
      const r=road.sample(s)
      expect(r.curvature).toBeCloseTo(0)
      expect(r.tunnel).toBe(false)
      expect(r.width/2-Math.abs(p.d)).toBeGreaterThan(2)
    }
  }
})

function block(road:Road,start:number,detailed:boolean){
  const b=new Batch()
  let seed=start
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  for(let s=start;s<start+120;s+=4)decorate(b.at(road.sample(s)),road,s,detailed,random)
  const g=b.finish()
  const pos=g.getAttribute('position'), uv=g.getAttribute('uv')
  const signs=[]
  for(let i=0;i<pos.count;i++)if(uv.getX(i)>=0)signs.push(pos.getX(i),pos.getY(i),pos.getZ(i))
  expect(pos.count).toBeGreaterThan(0)
  expect(pos.count).toBeLessThan(20000)
  expect(pos.array.every(Number.isFinite)).toBe(true)
  g.dispose()
  return {signs,count:pos.count}
}

it('两档都保留灯牌位置，起终点外延、跨区块、隧道与桥面几何有效',()=>{
  const road=neon('quick')
  for(const start of [-120,0,1080,1320,2880,3360,3600,4560,4920,5280,6720,7680,7920,8400]){
    const full=block(road,start,true), light=block(road,start,false)
    expect(light.count).toBeLessThanOrEqual(full.count)
    expect(light.signs).toEqual(full.signs)
    if(start===1320)expect(light.signs.length).toBeGreaterThan(0)
  }
})
