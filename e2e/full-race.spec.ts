import {test,expect} from '@playwright/test'
import type {Snapshot,RaceEvent,RoadSample} from '../src/core/types'

// 通过键盘做完整的实时时间回归。只读开发页快照，不能改比赛状态或时钟。
test('8 公里实时驾驶、结算与连续重开三局',async({page},info)=>{
  test.skip(process.env.FULL_RACE!=='1','设置 FULL_RACE=1 执行约 4 分钟的实时驾驶')
  test.setTimeout(660_000)
  const errors:string[]=[]
  page.on('pageerror',e=>errors.push(e.message))
  const photo=(name:string)=>page.screenshot({path:info.outputPath(name+'.png')})
  const probe=()=>page.evaluate(()=>{
    const {state,render,paused,events,ahead,reports}=(window as any).__moto
    return {state,render,paused,events,ahead,reports}
  }) as Promise<{state:Snapshot;render:Record<string,number>;paused:boolean;events:RaceEvent[];ahead:RoadSample;reports:unknown[]}>
  await page.goto('/')
  await page.getByRole('button',{name:'开始比赛'}).waitFor()
  await photo('home')
  await page.getByRole('button',{name:'开始比赛'}).click()
  await photo('grid')
  const held=new Set<string>()
  async function key(k:string,down:boolean){
    if(down===held.has(k))return
    if(down){await page.keyboard.down(k);held.add(k)}
    else{await page.keyboard.up(k);held.delete(k)}
  }
  const milestone=[120,1550,3430,5074,6620,7870]
  const samples:unknown[]=[]
  let nextAction=0,stage=0,crash=false,attempt=false,ran=false
  let earlyKicks:number[]|undefined
  let first=0, carried=false, strike=false, boost=false, patrol=false
  for(;;){
    const {state:s,render,paused,ahead,reports,events}=await probe()
    const r=s.riders[0]
    first||=s.raceId
    if(s.result){
      console.log('第一次完赛',JSON.stringify(reports))
      expect(s.result.distance).toBe(8000)
      expect(s.result.reason).toBe('finish')
      const profile=await page.evaluate(()=>JSON.parse(localStorage.getItem('moto.profile')!))
      expect(profile).toMatchObject({count:1,distance:8000,recent:[{mode:'race',reason:'finish',time:s.result.time,rank:s.result.rank}]})
      expect(profile.best).toHaveLength(2)
      expect(profile.best[1]).toMatchObject({bike:'flame',time:s.result.time,rank:s.result.rank})
      await photo('result')
      break
    }
    if(paused)throw new Error('窗口意外失去焦点')
    const t=s.time, speed=r.speed
    if(!strike && r.action?.hit && r.action.item){
      strike=true
      await photo('hit')
    }
    if(!carried && r.item && r.uses>0){
      carried=true
      await photo('loadout')
    }
    if(!boost && r.boosting && speed>59){
      boost=true
      await photo('boost')
    }
    if(!patrol && s.police.some(c=>Math.abs(c.s-r.s)<3 && c.duty==='pursuit')){
      patrol=true
      await photo('patrol')
    }
    if(r.recovery){
      for(const k of [...held])await key(k,false)
      if(!crash){crash=true;await photo('separation')}
      if(!ran&&r.recovery.phase==='run'){ran=true;await photo('run')}
      await page.waitForTimeout(60);continue
    }
    const car=s.traffic.find(v=>v.speed<0 && v.s>r.s && v.s-r.s<230)
    if(!attempt && r.s>980 && r.s<2300 && car)attempt=true
    const target=attempt&&!crash&&r.s<2690?-5.15:0
    const curvature=ahead.curvature*speed*speed/18.5
    const turn=curvature+.33*(target-r.d)-r.yaw*2.7-r.steer*.32
    await key('w',speed<47.5||r.s>7100)
    await key('a',turn<-.15)
    await key('d',turn>.15)
    await key('Space',r.s>7420)
    // 发车后提前按住，在实际行驶中检查连踢，再恢复按目标短按。
    if(s.phase==='racing'&&t<2.4){
      await key('j',true)
    }else if(t>=2.4&&!earlyKicks){
      await key('j',false)
      earlyKicks=events.filter(e=>e.source===0&&e.type==='action'&&e.kind==='long').map(e=>e.step)
      console.log('连踢步号',JSON.stringify(earlyKicks))
      expect(earlyKicks.length).toBeGreaterThanOrEqual(5)
      for(let i=1;i<earlyKicks.length;i++)expect(earlyKicks[i]-earlyKicks[i-1]).toBe(20)
    }
    if(t>=Math.max(nextAction,2.8)&&(r.targets.left!==null||r.targets.right!==null)){
      await page.keyboard.press(r.targets.left!==null?'j':'k',{delay:55})
      nextAction=t+.46
    }
    if(stage<milestone.length&&r.s>=milestone[stage]){
      const m={s:r.s,t,rank:r.rank,hits:r.hits,crashes:r.crashes,render}
      samples.push(m);console.log('路段',JSON.stringify(m))
      await photo('km'+milestone[stage++])
    }
    await page.waitForTimeout(48)
  }
  for(const k of [...held]) await key(k,false)
  const restarts=[]
  for(let i=0;i<3;i++){
    if(i){
      await page.keyboard.press('p')
      await page.getByRole('button',{name:'放弃比赛'}).click()
      await page.getByRole('button',{name:'确认放弃'}).click()
    }
    await page.getByRole('button',{name:i?'开始比赛':'再来一局'}).click()
    await page.waitForTimeout(900)
    const {state,render}=await probe()
    expect(state.raceId).toBeGreaterThan(first)
    expect(state.phase).toBe('countdown')
    expect(state.riders).toHaveLength(29)
    expect(state.riders[0]).toMatchObject({hits:0,item:null,uses:0,knockdowns:0,nearMisses:0,durability:100})
    expect(state.heat).toBe(0)
    expect(state.police).toHaveLength(0)
    expect(state.config.difficulty).toBe('standard')
    expect(state.result).toBeNull()
    first=state.raceId
    restarts.push({id:first,render})
  }
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('moto.profile')!).count)).toBe(1)
  console.log('连续重开',JSON.stringify(restarts))
  for(const entry of restarts){
    expect(Math.abs(entry.render.geometries-restarts[0].render.geometries)).toBeLessThanOrEqual(2)
  }
  expect(errors).toEqual([])
})
