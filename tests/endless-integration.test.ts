import {expect,it} from 'vitest'
import {Metrics} from '../src/app/metrics'
import {Session} from '../src/app/session'
import {endlessConfig,configFor,initialRace,neutral,rider} from '../src/config/race'
import {Engine} from '../src/core/engine'
import {breakBike,arrestPlayer,rankAndFinish} from '../src/core/modes/race'
import {createEndlessRoad} from '../src/core/road/endless'
import {raceUpdate} from '../src/core/simulate'
import {DT,type RaceEvent,type TrackId} from '../src/core/types'
import {createProfileStore} from '../src/platform/storage'
import {createWorld} from '../src/render/world'
import {Scene,Mesh} from 'three'

for(const reason of ['broken','arrested'] as const)it('无尽终局只冻结一份有效成绩 · '+reason,()=>{
  const config=endlessConfig(4219)
  const engine=new Engine(config,(s,_,emit)=>{
    s.phase='racing'
    const p=s.riders[0]
    if(s.step===1){
      p.s=299
      p.nearMisses++
      p.bestCombo=12 // 物理连击不能混入得分连击
      emit('nearMiss',0,{at:.1,target:1000})
      s.time+=DT
      return
    }
    p.s=301
    rankAndFinish(s,[{type:'finish',at:0,a:0,b:-1,side:'left',relativeSpeed:0,normalSpeed:0}],emit)
    p.knockdowns++
    emit('knockdown',0,{at:.2,target:1})
    if(reason==='broken'){
      p.durability=0
      breakBike(s,p,.75,emit,299)
    }else{
      s.pursuit.arrest=1
      s.police=[{...rider(100),duty:'pursuit'}]
      arrestPlayer(s,.75,emit,299)
    }
  })
  engine.advance(neutral(1))
  const events=engine.advance(neutral(2))
  expect(events.map(e=>e.type)).toEqual(['knockdown',reason])
  const result=engine.snapshot().result!
  expect(result).toMatchObject({rank:null,reason,distance:300.5,score:112,bestCombo:2,knockdowns:1,nearMisses:1})
  expect(engine.advance(neutral(3))).toEqual([])
  engine.abandon()
  expect(engine.snapshot().result).toEqual(result)
  const store=createProfileStore(null)
  expect(store.record('test',config,result).temporary).toBe(true)
  store.record('test',config,result)
  expect(store.read()).toMatchObject({count:1,distance:300.5,best:[{score:112,combo:2,distance:300.5}]})
})

it('真实无尽比赛按 30、60、120 帧回放，暂停不补步，放弃后竞速没有残留',()=>{
  function play(fps:number){
    const config=endlessConfig(4219,'casual',{track:'sunset',bike:'storm'})
    const sim=new Session(new Engine(config,raceUpdate(createEndlessRoad(config.track,config.seed))))
    const events:Omit<RaceEvent,'raceId'>[]=[]
    let offset=0
    const read=(step:number)=>({...neutral(step),throttle:1,automatic:true,actions:step%24?[]:
      [{id:step,side:'right' as const,kind:'long' as const,timeMs:step*1000/60}]})
    for(let t=0;t<=fps*26;t++){
      let now=offset+t*1000/fps
      for(const {raceId,...event} of sim.frame(now,read))events.push(event)
      if(t===fps*12){
        sim.freeze()
        const frozen=structuredClone(sim.current)
        offset+=60000;now+=60000
        expect(sim.frame(now,read)).toEqual([])
        expect(sim.current).toEqual(frozen)
        sim.resume()
        expect(sim.frame(now,read)).toEqual([])
      }
    }
    expect(sim.current.result).toBeNull()
    expect(sim.current.score).toBeGreaterThanOrEqual(10)
    expect(events.some(e=>e.type==='sprint'||e.type==='finish')).toBe(false)
    const {score,endless,step}=sim.current
    sim.abandon()
    const abandoned=sim.current.result!
    expect(abandoned.reason).toBe('abandon')
    const store=createProfileStore(null)
    store.record('exit',config,abandoned)
    expect(store.read().count).toBe(0)
    sim.dispose()
    return {score,endless,step,events}
  }
  const reference=play(60)
  expect(play(30)).toEqual(reference)
  expect(play(120)).toEqual(reference)
  const race=initialRace(3,configFor(42))
  expect(race.endless).toBeUndefined()
  expect(race.score).toBe(0)
},30_000)

it('无尽性能采样保留固定窗口，不因长时间游玩线性增长',()=>{
  const s=initialRace(1,endlessConfig(101))
  const metrics=new Metrics()
  s.time=10
  for(let n=0;n<20_000;n++)metrics.sample(s,n<11_808?55:16)
  expect(metrics.report().draw).toEqual({frames:8192,median:16,p95:16,slow:0})
})

for(const track of ['sunset','neon','highland','snow'] as TrackId[])it(track+' 无尽跨越多次道路回收，局部顶点与路面采样一致',()=>{
  const road=createEndlessRoad(track,621)
  const s=initialRace(1,endlessConfig(621,'standard',{track,bike:'flame'}))
  const scene=new Scene()
  const world=createWorld(scene,road,'light')
  for(const m of [0,7950,8200,15750,28430,48520,80400,100000]){
    s.riders[0].s=m
    road.advance!(m)
    world.update(s)
    expect(world.stats().blocks).toBe(5)
    const start=Math.floor(m/120)*120
    const deck=scene.getObjectByName('路面 '+start) as Mesh
    const positions=deck.geometry.getAttribute('position')
    const end=road.sample(start+120).center
    const index=positions.count-7
    expect(deck.position.x+positions.getX(index)).toBeCloseTo(end.x,4)
    expect(deck.position.y+positions.getY(index)).toBeCloseTo(end.y,4)
    expect(deck.position.z+positions.getZ(index)).toBeCloseTo(end.z,4)
    expect(Number.isFinite(deck.position.z)).toBe(true)
  }
  world.dispose()
  expect(scene.children).toHaveLength(0)
})
