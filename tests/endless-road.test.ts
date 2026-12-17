import { expect, it } from 'vitest'
import { createEndlessRoad } from '../src/core/road/endless'
import type { RoadSample } from '../src/core/types'
import { scenery } from '../src/render/world/props'

const tracks=['sunset','neon','highland','snow'] as const
const distance=(a:RoadSample,b:RoadSample)=>Math.hypot(
  a.center.x-b.center.x,a.center.y-b.center.y,a.center.z-b.center.z)

for(const track of tracks){
  it(track+' 按种子改变路段顺序，挑战段后有缓冲',()=>{
    const sequences=new Set<string>()
    for(const seed of [0,1,42,621,4219,0xffff_ffff,0x8000_0000,0x3671_a9ce]){
      const road=createEndlessRoad(track,seed)
      const rows=road.landmarks!
      sequences.add(rows.map(({s,zone})=>s+zone).join('/'))
      for(const [i,row] of rows.entries()){
        if(i)expect(row.zone).not.toBe(rows[i-1].zone)
        if(!/红岩峡谷|山坡长下坡|湿滑立交|红岩折返|山脊飞坡|蓝冰弯|悬崖窄路|冰封悬崖|风雪山口/.test(row.zone))continue
        const next=rows[i+1].s
        const lane=road.sample(next+360)
        expect(lane.width).toBeGreaterThanOrEqual(12)
        expect(lane.grip!).toBeGreaterThanOrEqual(.75)
        expect(lane.landing).toBe(false)
      }
    }
    expect(sequences.size).toBeGreaterThanOrEqual(4)
  })

  it(track+' 同种子可跨回收区重建，乱序采样不会改变路段和扳手',()=>{
    const a=createEndlessRoad(track,4219),b=createEndlessRoad(track,4219)
    expect(a.endless).toBe(true)
    expect(a.length).toBe(Infinity)
    expect(a.course).toBeUndefined()
    expect(a.sample(-2000).center).toEqual({x:0,y:0,z:2000})
    expect(a.sample(100)).toMatchObject({curvature:0,heading:0,slope:0})
    expect(a.sample(300).heading).toBe(0)
    expect(()=>a.sample(Infinity)).toThrow(/有限里程/)
    const initial=a.landmarks!.slice()
    const beyond=a.sample(16750)
    expect(a.landmarks).toEqual(initial)
    expect(createEndlessRoad(track,113).landmarks).not.toEqual(initial)
    for(const s of [0,5810,8420,11100,16100,45120,99840,16000,300]){
      a.advance!(s)
      for(const d of [2100,-1900,30,-2100,14])a.sample(s+d)
      b.advance!(s)
      expect(a.repairs).toEqual(b.repairs)
      expect(a.landmarks).toEqual(b.landmarks)
      for(const d of [-2000,-180.5,0,187.2,2000])expect(a.sample(s+d)).toEqual(b.sample(s+d))
      if(s===16000)expect(a.sample(16750).center).toEqual(beyond.center)
    }
    expect(a.landmarks).toEqual(initial)
  })

  it(track+' 连续百公里接缝、回收、雨雪和维修位置',()=>{
    const road=createEndlessRoad(track,42)
    const seen=new Set<number>(), zones=new Set<string>(), wrenches=new Set<number>()
    const types=new Set<string>()
    for(let s=0;s<=100_000;s+=100){
      const before=road.sample(s)
      road.advance!(s)
      expect(road.sample(s).center).toEqual(before.center)
      expect(road.landmarks!.length).toBeLessThan(36)
      expect(road.repairs!.length).toBeLessThanOrEqual(1)
      const near=Math.round(s/8000)
      if(near>0 && Math.abs(s-8000*near)<=2100){
        const point=road.repairs![0]
        expect(point).toMatchObject({s:near*8000,id:40000+near})
        expect(Math.sign(point.d)).toBe(near%2?1:-1)
        if(!wrenches.has(point.id)){
          wrenches.add(point.id)
          for(let m=-180;m<=65;m+=5){
            const lane=road.sample(point.s+m)
            expect(lane).toMatchObject({safe:true,landing:false,tunnel:false,curvature:0,slope:0})
            expect(lane.grip!).toBeGreaterThanOrEqual(.75)
            expect(lane.sight!).toBeGreaterThanOrEqual(155)
            expect(lane.width/2-Math.abs(point.d)).toBeCloseTo(2.25)
          }
        }
      }
      for(const {s:m,zone} of road.landmarks!){
        if(seen.has(m)||m>s+2000)continue
        seen.add(m)
        zones.add(zone)
        expect(zone).not.toMatch(/终点|冲刺/)
        const a=road.sample(m-.01),b=road.sample(m+.01)
        expect(road.landmarks![b.section!]).toEqual({s:m,zone})
        expect(distance(a,b)).toBeCloseTo(.02,6)
        for(const key of ['heading','slope','width','grip','weather'] as const)
          expect(a[key]).toBeCloseTo(b[key]!,4)
        expect(Math.abs(a.sight!-b.sight!)).toBeLessThan(.001)
      }
      const current=road.sample(s)
      types.add(current.surface)
      if(current.landing)expect(current.pressure).toBe(0)
    }
    expect(seen.size).toBeGreaterThan(60)
    expect(wrenches.size).toBe(12)
    const required={sunset:['红岩峡谷','山坡长下坡'],neon:['海底隧道','湿滑立交'],
      highland:['红岩折返','山脊飞坡','峡谷桥'],snow:['风雪山口','冰封悬崖']}
    for(const zone of required[track])expect(zones.has(zone)).toBe(true)
    if(track==='snow')expect(types).toEqual(new Set(['asphalt','wet','ice']))
    if(track==='neon')expect(types).toEqual(new Set(['asphalt','wet']))
  })
}

it('回收前后实际绘制跨段高原吊桥和霓虹隧道，地标索引保持可用',()=>{
  for(const track of ['highland','neon'] as const){
    const road=createEndlessRoad(track,42)
    let checked=0
    for(let s=8000;s<=64000;s+=8000){
      road.advance!(s)
      const point=road.landmarks!.find(m=>m.s>s && m.zone===(track==='highland'?'峡谷桥':'海底隧道'))
      if(!point)continue
      const start=Math.floor(point.s/120)*120
      const mesh=scenery(road,start,start+120,false)
      road.advance!(point.s+175)
      const after=scenery(road,start,start+120,false)
      expect(mesh.getAttribute('position').array).toEqual(after.getAttribute('position').array)
      mesh.dispose()
      after.dispose()
      checked++
      if(checked===2)break
    }
    expect(checked).toBe(2)
  }
})
