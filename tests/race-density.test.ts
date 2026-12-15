import { expect, it } from 'vitest'
import { configFor, initialRace, neutral } from '../src/config/race'
import { createRoad } from '../src/core/road'
import { raceUpdate } from '../src/core/simulate'
import { Metrics } from '../src/app/metrics'

const road=createRoad()
const seeds=[469352875,4219,621,12345,42,98431,77221,90210]

// 每四步重新采集一次键盘方向，按正式回归相同的车流条件、巡航和冲刺阈值驾驶。
function run(seed:number,seekCrash:boolean) {
  const state=initialRace(1,configFor(seed))
  const drive=raceUpdate(road), stats=new Metrics()
  const p=state.riders[0]
  let attempt=false, nextAction=0, nextUpdate=0
  const input=neutral()
  while(!state.result && state.step<60*360) {
    input.step=++state.step
    input.actions=[]
    if (p.recovery) {
      input.throttle=input.steer=0
      input.nitro=false
    } else if (state.step>=nextUpdate) {
      nextUpdate=state.step+4
      if(seekCrash && p.s>980 && p.s<2300 && state.traffic.some(v=>v.speed<0 && v.s>p.s && v.s-p.s<230)) attempt=true
      const target=attempt && !p.crashes && p.s<2690 ? -5.15:0
      const curve=road.sample(p.s+7).curvature*p.speed*p.speed/18.5
      const turn=curve+.33*(target-p.d)-p.yaw*2.7-p.steer*.32
      input.throttle=Number(p.speed<47.5 || p.s>7100)
      input.steer=turn<-.15 ? -1 : turn>.15 ? 1 : 0
      input.nitro=p.s>7420
      if(state.time>=nextAction && (p.targets.left!==null || p.targets.right!==null)) {
        input.actions.push({id:input.step,side:p.targets.left!==null?'left':'right',kind:'short',timeMs:state.time*1000})
        nextAction=state.time+.46
        nextUpdate+=3
      }
    }
    drive(state,input,()=>{})
    stats.sample(state,0)
  }
  expect(state.result?.reason).toBe('finish')
  return {seed,rank:p.rank,seconds:+state.time.toFixed(2),crashes:p.crashes,hits:p.hits,
    split:stats.report().sections.map(x=>[+x.meanNearby.toFixed(2),x.windows,+x.longestAlone.toFixed(2)])}
}
it('完整碰撞与近身互动下回放多组随机种子，记录后程争位',()=>{
  for (const seekCrash of [true,false]) {
    const group=seekCrash ? seeds : seeds.slice(0,4)
    const results=group.map(seed=>run(seed,seekCrash))
    const mean=(fn:(r:typeof results[number])=>number)=>results.reduce((n,r)=>n+fn(r),0)/results.length
    const nearby=mean(r=>r.split[2][0])
    const windows=mean(r=>r.split[2][1])
    const gap=mean(r=>r.split[2][2])
    if(process.env.PACK_REPORT) {
      console.log('seed',JSON.stringify({seekCrash,nearby,windows,gap,results}))
    }
    // 只对多场统计设回归线，允许单场脱离车群、被甩开或未遇到互动机会。
    if (seekCrash) expect(results.every(r=>r.crashes>=1)).toBe(true)
    expect(nearby).toBeGreaterThan(.7)
    expect(gap).toBeLessThan(20)
    if (seekCrash) expect(windows).toBeGreaterThan(1)
  }
},30000)
