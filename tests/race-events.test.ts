import {expect,it} from 'vitest'
import {BIKE,configFor,initialRace,neutral,rider} from '../src/config/race'
import {raceUpdate} from '../src/core/simulate'
import {DT,type Emit,type EventKind} from '../src/core/types'
import {straight} from './fixtures/race'
import {LANE_FRACTION} from '../src/core/traffic/route'

// 不直接调用终局函数。每个样例都经过正式的车辆移动、接触检测、追捕与步内调度。
function scene(distance:number,speed:number){
  const state=initialRace(1,configFor(4219)), player=state.riders[0]
  state.phase='racing'
  Object.assign(player,{s:straight.length-distance,d:-12*LANE_FRACTION,speed,durability:25})
  const advance=raceUpdate(straight)
  const events:EventKind[]=[]
  const emit:Emit=(type,source)=>{if(!source)events.push(type)}
  function car(gap:number){
    state.traffic.push({id:2001,s:player.s+gap+(BIKE.length+4.55)/2,d:player.d,
      yaw:0,speed:-20,h:0,kind:'sedan',width:1.86,length:4.55,height:1.43,color:0})
  }
  function chase(remaining:number){
    state.heat=25
    Object.assign(state.pursuit,{stars:1,maxStars:1,arrest:1-remaining*DT/3})
    state.police.push({...rider(100),s:player.s-2,d:player.d+1.5,speed,duty:'pursuit'})
  }
  function tick(){
    advance(state,neutral(++state.step),emit)
    return state.result
  }
  return {state,events,player,tick,chase,car}
}

it('车头在同一步内越过终点和接触对向车，以先到的事件锁定成绩和热度',()=>{
  const early=scene(.4,45)
  early.car(.2)
  expect(early.tick()).toMatchObject({reason:'broken',rank:null})
  expect(early.state.result!.distance).toBeLessThan(8000)
  expect(early.events).toEqual(['contact','heat','broken'])
  expect(early.state.heat).toBe(8)
  const late=scene(.4,45)
  late.car(.95)
  expect(late.tick()).toMatchObject({reason:'finish',rank:1})
  expect(late.events).toEqual(['finish'])
  expect(late.state.heat).toBe(0)
  expect(late.player.durability).toBe(25)
})

it('可恢复事故截断本步冲线，同一对向车只增加一次热度',()=>{
  const {player,state,events,tick,car}=scene(.4,45)
  player.durability=100
  car(.25)
  for(let i=0;i<60;i++)expect(tick()).toBeNull()
  expect(player.recovery).not.toBeNull()
  expect(player.durability).toBe(75)
  expect(state.heat).toBe(8)
  expect(events.filter(t=>t==='heat'||t==='crash'||t==='finish')).toEqual(['heat','crash'])
})

it('近身施压即将满三秒时，提前冲线、被捕、先损坏各仅结算一次',()=>{
  for(const [remaining,reason] of [[.85,'finish'],[.2,'arrested'],[.35,'broken']] as const){
    const {chase,car,tick,events,state}=scene(.025,3)
    chase(remaining)
    if(reason==='broken')car(.05)
    const result=tick()
    expect(result?.reason).toBe(reason)
    expect(result?.rank).toBe(reason==='finish'?1:null)
    expect(events.filter(t=>['finish','broken','arrested'].includes(t))).toEqual([reason])
    expect(state.police[0].rank).toBe(0)
    expect(state.riders).toHaveLength(29)
  }
})
