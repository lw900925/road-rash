import {it,expect} from 'vitest'
import {Session} from '../src/app/session'
import {configFor,neutral} from '../src/config/race'
import {Engine} from '../src/core/engine'
import {raceUpdate} from '../src/core/simulate'
import {steeringForCurve} from '../src/core/physics'
import {createRoad} from '../src/core/road'
import type {RaceEvent,InputFrame,Selection} from '../src/core/types'

const runs:Selection[]=[
  {track:'sunset',course:'express',bike:'storm'},
  {track:'neon',course:'express',bike:'shadow'},
  {track:'highland',course:'express',bike:'eagle'},
  {track:'snow',course:'long',bike:'aurora'}
]

for(const choice of runs)it.runIf(process.env.ROUTE_REPLAY)(choice.track+' 三档帧率复现赛程、道具与冲线顺序',()=>{
  const road=createRoad(choice), inputs:InputFrame[]=[]
  function play(fps:number){
    const sim=new Session(new Engine(configFor(42,'standard',true,choice),raceUpdate(road)))
    const events:Omit<RaceEvent,'raceId'>[]=[]
    for(let i=0;i<fps*900&&!sim.current.result;i++){
      const tick=sim.frame(i*1000/fps,step=>{
        if(inputs[step])return inputs[step]
        const p=sim.current.riders[0], f=neutral(step)
        const lane=road.sample(p.s+p.speed*.13)
        const stop=road.repairs?.find(r=>r.s>p.s&&r.s-p.s<160)
        const goal=stop?stop.d*Math.min(1,(160-stop.s+p.s)/75):0
        const turn=steeringForCurve(p.speed,lane.curvature,p.bike,lane.grip)
        f.steer=Math.max(-1,Math.min(1,turn+(goal-p.d)*.33-p.yaw*2.35-p.steer*.05))
        f.automatic=true
        f.throttle=1
        return inputs[step]=f
      })
      for(const {raceId,...event} of tick)events.push(event)
    }
    const result=sim.current.result
    expect(result?.reason).toBe('finish')
    expect(result?.distance).toBe(road.length)
    const kicks=events.filter(e=>e.type==='hit'&&e.kind==='long').length
    expect(kicks).toBeGreaterThan(0)
    const player=events.filter(e=>e.source===0)
    const wrenches=player.filter(e=>e.type==='repairPickup').length
    expect(wrenches).toBe(choice.course==='long'?2:0)
    expect(player.filter(e=>e.type==='sprint')).toHaveLength(1)
    expect(player.filter(e=>e.type==='finish')).toHaveLength(1)
    console.log('replay-data '+JSON.stringify({...choice,fps,steps:sim.current.step,events:events.length,kicks,wrenches,
      time:result?.time,rank:result?.rank}))
    sim.dispose()
    return {events,result:{...result,raceId:0}}
  }
  const reference=play(60)
  expect(play(30)).toEqual(reference)
  expect(play(120)).toEqual(reference)
},240_000)
