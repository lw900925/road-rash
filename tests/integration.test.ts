import {expect,it} from 'vitest'
import {configFor,neutral} from '../src/config/race'
import {raceUpdate} from '../src/core/simulate'
import {createRoad} from '../src/core/road'
import {steeringForCurve} from '../src/core/physics'
import {Engine} from '../src/core/engine'
import {Session} from '../src/app/session'
import type {InputFrame,RaceEvent} from '../src/core/types'

const road=createRoad()
const create=()=>new Session(new Engine(configFor(4219),raceUpdate(road)))

it('真实道路、车队、车流、动作和事故全程回放，30/60/120 帧同结果',()=>{
  const recording:InputFrame[]=[]
  function replay(fps:number){
    const sim=create()
    const events:RaceEvent[]=[]
    const log={traffic:0,interactions:0,altitude:0,near:[0,0,0],frames:[0,0,0]}
    for(let i=0; !sim.current.result && i<=fps*390;i++){
      events.push(...sim.frame(i*1000/fps,step=>{
        if(recording[step])return recording[step]
        const p=sim.current.riders[0]
        const f=neutral(step)
        const bend=road.sample(p.s+p.speed*.13)
        f.throttle=p.speed<45?1:.62
        f.steer=Math.max(-1,Math.min(1,steeringForCurve(p.speed,bend.curvature)+(0-p.d)*.25-p.yaw*1.8))
        if(p.s>7590) f.nitro=true
        if(step%22===0)f.actions.push({id:step,side:p.targets.left!==null?'left':'right',kind:step%44?'short':'long',timeMs:step*1000/60})
        recording[step]=f
        return f
      }))
      const s=sim.current, p=s.riders[0]
      const index=p.s<2400?0:p.s<5600?1:2
      log.altitude=Math.max(log.altitude,p.h)
      log.near[index]+=s.riders.filter(r=>r.id&&Math.abs(p.s-r.s)<45).length
      log.frames[index]++
      log.traffic=Math.max(log.traffic,s.traffic.length)
      if(p.targets.left!==null||p.targets.right!==null)log.interactions++
    }
    const {result}=sim.current
    if(process.env.RACE_TRACE)console.info(fps,result,log,
      events.filter(e=>e.type==='crash'||e.type==='hit'||e.type==='warning').map(e=>[e.step,e.type,e.source,e.target]))
    expect(sim.current.phase).toBe('finished')
    expect(sim.current.riders).toHaveLength(29)
    expect(result?.distance).toBe(8000)
    expect(events.filter(e=>e.type==='finish'&&e.source===0)).toHaveLength(1)
    expect(events.filter(e=>e.type==='sprint')).toHaveLength(1)
    expect(log.traffic).toBeGreaterThan(0)
    expect(log.interactions).toBeGreaterThan(0)
    expect(sim.frame(1e7,neutral)).toEqual([])
    return {events:events.map(({raceId,...e})=>e),result:{...result,raceId:0}}
  }
  const reference=replay(60)
  expect(replay(30)).toEqual(reference)
  expect(replay(120)).toEqual(reference)
},30_000)
