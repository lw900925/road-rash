import { expect, it } from 'vitest'
import { PerspectiveCamera, Vector3 } from 'three'
import { initialRace, configFor, neutral } from '../src/config/race'
import { highland } from '../src/config/tracks/highland'
import { contacts, drive } from '../src/core/physics'
import { advanceRecovery, crash } from '../src/core/recovery'
import { DT, type Course } from '../src/core/types'
import { createCameraRig } from '../src/render/camera'
import { Batch } from '../src/render/world/batch'
import { decorate } from '../src/render/world/highland'

function race(course:Course){
  const state=initialRace(1,configFor(42,'standard',true,{track:'highland',course,bike:'flame'}))
  state.phase='racing'
  return state
}

for(const course of ['express','quick','long'] as const){
  const road=highland(course)
  const at=(zone:string)=>road.landmarks!.find(v=>v.zone===zone)!.s
  const turns=at('红岩折返'),ridge=at('山脊飞坡'),bridge=at('峡谷桥')
  let start=ridge
  while(start<bridge&&!road.sample(start).landing)start++
  let stop=start
  while(stop<bridge&&road.sample(stop).landing)stop++

  it(course+' 起步平缓，真实折返的各层不交叠，维修直段避开落区',()=>{
    expect(road.length).toBe({express:4000,quick:8000,long:25000}[course])
    expect(road.sample(300).heading).toBe(0)
    expect(road.sample(300).slope).toBe(0)
    expect(road.sample(bridge).bridge).toBe(true)
    expect(road.sample(road.length).zone).toBe('山口终点')
    if(course==='long')expect(road.landmarks!.slice(0,5).map(p=>p.s)).toEqual([0,5000,10000,15000,20000])
    expect(road.repairs).toHaveLength(course==='long'?2:0)
    for(const point of road.repairs!){
      for(let s=point.s-130;s<=point.s+55;s+=5){
        expect(road.sample(s).landing).toBe(false)
        expect(road.sample(s).curvature).toBeCloseTo(0,5)
      }
    }
    const samples=Array.from({length:Math.ceil((ridge-turns)/8)},(_,i)=>road.sample(turns+8*i))
    expect(Math.max(...samples.map(p=>p.heading))-samples[0].heading).toBeGreaterThan(2.7)
    expect(Math.min(...samples.map(p=>p.curvature))).toBeLessThan(-.0055)
    expect(Math.max(...samples.map(p=>Math.abs(p.curvature)))).toBeLessThan(.0065)
    // 正常前后相邻的点不纳入跨层距离。两侧各 52 米的地形裙边也必须相离。
    let distance=Infinity
    for(const a of samples)for(const b of samples)if(b.s-a.s>=240){
      distance=Math.min(distance,Math.hypot(b.center.x-a.center.x,b.center.z-a.center.z))
    }
    expect(distance).toBeGreaterThan(104)
    expect(stop-start).toBeGreaterThan(250)
    for(let i=start;i<stop;i+=4){
      const p=road.sample(i)
      expect(p.safe).toBe(false)
      expect(p.pressure).toBe(0)
      expect(Math.abs(p.curvature)).toBeLessThan(.00001)
    }
  })

  for(const speed of [38,50,70])it(course+' 以 '+speed+' m/s 进坡时仅离地一次，镜头能看见落区和后续直路',()=>{
    const state=race(course),player=state.riders[0]
    Object.assign(player,{s:start+10,speed,d:0})
    const camera=new PerspectiveCamera(54,2.16)
    const rig=createCameraRig(camera,road)
    const input={...neutral(),throttle:1,nitro:speed>60}
    let jump=0,land=0,maxHeight=0,peak=0,launch=0
    let eye:PerspectiveCamera|undefined
    const sightLines:{s:number;eye:Vector3}[]=[]
    const visible=(camera:PerspectiveCamera,s:number)=>{
      const {x,y,z}=road.sample(s).center
      const screen=new Vector3(x,y,z).project(camera)
      expect(Math.max(Math.abs(screen.x),Math.abs(screen.y))).toBeLessThan(.88)
      expect(screen.z).toBeGreaterThan(-1)
      expect(screen.z).toBeLessThan(1)
    }
    for(let i=0;i<600&&player.s<stop;i++){
      const height=player.h
      drive(player,input,road)
      state.time+=DT
      rig.update(state,DT)
      camera.updateMatrixWorld()
      expect(Math.abs(player.h-height)).toBeLessThan(.22)
      if(player.h>0 && !height){
        expect(jump).toBe(0)
        jump=player.s
        launch=player.speed
        eye=camera.clone()
      }
      if(player.h>0)sightLines.push({s:player.s,eye:camera.position.clone()})
      if(player.h>maxHeight){maxHeight=player.h;peak=player.s}
      if(!player.h && height){
        land=player.s
        visible(eye!,land)
        visible(camera,land+45)
      }
    }
    // 落地点投影在画面内还不够，检查空中每帧相机到真实落点的视线未被坡顶挡住。
    const target=road.sample(land).center
    for(const {s,eye} of sightLines){
      const distance=Math.hypot(target.x-eye.x,target.z-eye.z)
      let margin=Infinity
      for(let t=s;t<land-1;t+=.5){
        const p=road.sample(t).center
        const u=Math.hypot(p.x-eye.x,p.z-eye.z)/distance
        margin=Math.min(margin,eye.y+u*(target.y-eye.y)-p.y)
      }
      expect(margin).toBeGreaterThan(0)
    }
    expect(jump).toBeGreaterThan(start)
    expect(maxHeight).toBeGreaterThan(.02)
    expect(land).toBeGreaterThan(peak)
    expect(land).toBeLessThan(stop-50)
    expect(player.s).toBeGreaterThanOrEqual(stop)
    expect(player.h).toBe(0)
    expect(Math.abs(player.d)).toBeLessThan(.08)
    if(process.env.HIGHLAND_REPORT)console.log({course,speed,launch,jump,maxHeight,peak,land,stop})
    rig.dispose()
  })

  it(course+' 折返两层不接触，摔车后人和车留在原弯道',()=>{
    const state=race(course)
    const [a,b]=state.riders
    Object.assign(a,{s:turns+350,d:4,speed:46})
    Object.assign(b,{s:turns+1050,d:4,speed:46})
    const check=()=>contacts([a,b],[{...a,s:a.s+.75},{...b,s:b.s+.75}],road)
    expect(Math.abs(road.sample(b.s).center.y-road.sample(a.s).center.y)).toBeGreaterThan(10)
    expect(check()).toHaveLength(0)
    b.s=a.s
    b.h=3
    expect(check()).toHaveLength(0)
    b.h=0
    expect(check()).toMatchObject([{type:'rider'}])
    b.s=turns+1050
    crash(state,a,road,()=>{},0)
    expect(a.recovery).toBeTruthy()
    for(let frame=0;frame<250&&a.recovery;frame++){
      for(const p of [a.recovery.person,a.recovery.bike]){
        const lane=road.sample(p.s)
        expect(Math.abs(p.s-turns-350)).toBeLessThan(20)
        expect(Math.abs(p.d)).toBeLessThan(lane.width/2+lane.shoulder)
      }
      advanceRecovery(state,a,road,()=>{})
    }
    expect(a.recovery).toBeNull()
    expect(a.protection).toBeGreaterThan(0)
    expect(Math.abs(a.s-turns-350)).toBeLessThan(20)
  })

  it(course+' 高低画质均保留护栏、坡顶提醒和峡谷桥，按块限制几何数量',()=>{
    for(const detailed of [false,true]){
      let largest=0,signs=0
      for(const s of [-120,0,at('松林爬升'),turns,Math.floor(start/4)*4-152,bridge+32,road.length+120]){
        const b=new Batch()
        for(let m=s;m<s+120;m+=4)decorate(b.at(road.sample(m)),road,m,detailed,()=>.42)
        const g=b.finish()
        const pos=g.getAttribute('position'),uv=g.getAttribute('uv')
        largest=Math.max(pos.count,largest)
        expect(pos.array.every(Number.isFinite)).toBe(true)
        expect(pos.count).toBeGreaterThan(480)
        for(let i=0;i<uv.count;i++)if(uv.getX(i)>=0)signs++
        if(s===bridge+32){
          g.computeBoundingBox()
          const y=road.sample(s).center.y
          expect(g.boundingBox!.max.y-y).toBeGreaterThan(29)
          expect(g.boundingBox!.min.y-y).toBeLessThan(-62)
        }
        g.dispose()
      }
      if(process.env.HIGHLAND_REPORT)console.log({course,detailed,largest})
      expect(signs).toBe(8)
      expect(largest).toBeLessThan(15000)
    }
  })
}
