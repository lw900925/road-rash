import {expect, test} from '@playwright/test'
import {cornerGrip} from '../src/core/physics'
import type {RoadSample, Snapshot} from '../src/core/types'

// 使用真实渲染时钟、移动端自动给油和键盘转向。开发快照只读，无传送、无改速。
test.use({viewport:{width:844,height:390},hasTouch:true,isMobile:true,deviceScaleFactor:1.5})
for(const [track,course,bike,markers] of [
  ['snow','long','aurora',[135,6430,9162,9195,9305,9350,13520,18532,18640,18683,20100,27925]],
  ['neon','express','shadow',[70,1060,1820,2180,2690,3650]],
  ['highland','express','eagle',[150,950,1490,2820,2944,3620]]
] as const)test(track+' 横屏完整比赛',async({page},info)=>{
  test.skip(process.env.ROUTES_REAL!=='1','设置 ROUTES_REAL=1 执行实际驾驶')
  test.setTimeout(1_250_000)
  const errors:string[]=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  const photo=(name:string)=>page.screenshot({path:info.outputPath(track+'-'+name+'.png')})
  await page.goto('/')
  await page.getByRole('button',{name:'选择赛道'}).click()
  const panel=page.locator('.sr-select')
  await panel.locator('[data-track='+track+']').click()
  await panel.locator('[data-course='+course+']').click()
  await photo('route')
  await panel.locator('[data-open=garage]').click()
  await panel.locator('[data-bike='+bike+']').click()
  await photo('garage')
  await panel.locator('.sr-accept').click()
  await photo('home')
  await page.getByRole('button',{name:'开始比赛'}).click()
  const held=new Set<string>()
  async function key(k:string,down:boolean){
    if(held.has(k)===down)return
    if(down){await page.keyboard.down(k);held.add(k)}
    else {await page.keyboard.up(k);held.delete(k)}
  }
  let milestone=0, kilometer=0, nextAction=1,first=true
  for(;;){
    const {p,phase,config,time,result,repairs,ahead,future,paused,reports}=await page.evaluate(()=>{
      const {state,paused,ahead,future,reports}=(window as any).__moto as {
        state:Snapshot;paused:boolean;ahead:RoadSample;future:RoadSample[];reports:unknown[]
      }
      const {riders,phase,config,time,result,repairs}=state
      return {p:riders[0],phase,config,time,result,repairs,ahead,future,paused,reports}
    })
    if(first){
      console.log('发车',JSON.stringify(config))
      expect(config).toMatchObject({track,course,bike,difficulty:'standard'})
      first=false
    }
    if(result){
      const locked=await page.evaluate(()=>({state:window.__moto.state,archive:localStorage.getItem('moto.profile')}))
      await expect(page.getByRole('button',{name:'再来一局'})).toBeEnabled()
      for(const shot of ['roadside','front','wide']){
        await page.waitForFunction(name=>(window.__moto.render as {cinematicShot?:string}).cinematicShot===name,shot,{timeout:15000})
        await photo(shot)
      }
      expect(await page.evaluate(()=>({state:window.__moto.state,archive:localStorage.getItem('moto.profile')}))).toEqual(locked)
      await photo('result')
      console.log('实赛',JSON.stringify(reports.at(-1)))
      expect(result.reason).toBe('finish')
      expect(result.distance).toBe(config.length)
      expect(errors).toEqual([])
      break
    }
    if(paused)throw Error('窗口失焦或转为后台')
    if(phase==='racing'&&!p.recovery){
      const wrench=repairs.find(r=>r.s-p.s>0&&r.s-p.s<160)
      const aim=wrench?wrench.d*Math.min(1,(160-(wrench.s-p.s))/75):0
      const v=p.speed
      const turn=ahead.curvature*v*v/cornerGrip(bike,ahead.grip)+.32*(aim-p.d)-p.yaw*2.7-p.steer*.27
      const cap=Math.min(...[ahead,...future].map(r=>Math.sqrt(
        .82*cornerGrip(bike,r.grip)/Math.max(.0001,Math.abs(r.curvature))+
        Math.max(0,r.s-p.s-15)*18*(r.grip??1))))
      await key('a',turn<-.14)
      await key('d',turn>.14)
      await key('s',v>cap+.5)
      if(time>=nextAction&&(p.targets.left!==null||p.targets.right!==null)){
        await page.keyboard.press(p.targets.left!==null?'j':'k')
        nextAction=time+.44
      }
    }else for(const k of [...held])await key(k,false)
    if(p.s>=kilometer*1000){
      console.log('里程',track,kilometer++,Math.round(time),p.rank,p.crashes,p.durability)
    }
    if(milestone<markers.length&&p.s>=markers[milestone])await photo(String(markers[milestone++]))
    await page.waitForTimeout(38)
  }
})
