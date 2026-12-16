import {test,expect} from '@playwright/test'
import {bikes,courses,courseLength,tracks,isOriginal} from '../src/config/catalog'
import type {TrackId,Course,BikeId} from '../src/core/types'

test.use({hasTouch:true,isMobile:true,viewport:{width:844,height:390},deviceScaleFactor:1})
test('真实画布连续选择十二个赛程、五台车，核验发车阵容、暂停和跨主题资源',async({page,browserName},info)=>{
  test.setTimeout(180_000)
  const faults:string[]=[]
  page.on('pageerror',e=>faults.push(e.message))
  page.on('console',m=>{if(m.type()==='error')faults.push(m.text())})
  const cdp=browserName==='chromium'?await page.context().newCDPSession(page):undefined
  await cdp?.send('Performance.enable')
  await page.goto('/')
  const photo=async(name:string)=>{
    if(process.env.ROUTE_IMAGES)await page.screenshot({path:info.outputPath(name+'.png')})
  }
  const button=(name:string)=>page.getByRole('button',{name,exact:true})
  await expect(button('开始比赛')).toBeVisible()
  await photo('home')
  const screen=page.locator('.sr-select')
  const fleet=Object.keys(bikes) as BikeId[]
  const samples=[]
  let i=0
  for(const course of Object.keys(courses) as Course[])for(const track of Object.keys(tracks) as TrackId[]){
    const bike=fleet[i++%fleet.length]
    await button('选择赛道').tap()
    await screen.locator('[data-track='+track+']').tap()
    await screen.locator('[data-course='+course+']').tap()
    await expect(screen.locator('[data-course='+course+'] strong')).toHaveText(courseLength(track,course)/1000+' KM')
    if(course==='long')await photo(track+'-preview')
    await screen.locator('[data-open=garage]').tap()
    await screen.locator('[data-bike='+bike+']').tap()
    const spin=page.getByRole('slider',{name:'旋转机车'})
    await expect(spin).toBeVisible()
    if(i<=5)await photo(bike+'-garage')
    await spin.press('ArrowRight')
    await expect(spin).not.toHaveAttribute('aria-valuenow','0')
    await screen.locator('.sr-accept').tap()
    await expect(page.locator('#view')).toHaveAttribute('aria-label',tracks[track].name+'三维赛道')
    if(course==='long')await photo(track+'-home')
    await button('开始比赛').tap()
    await page.waitForFunction(()=>window.__moto.state.phase==='countdown'&&window.__moto.state.countdown<2.8)
    const {state,render,audio}=await page.evaluate(()=>window.__moto) as typeof window.__moto & {
      render:{quality:string;geometries:number;textures:number;blocks:number}
      audio:{short:number;sirens:number}
    }
    expect(state.config).toMatchObject({course,track,bike,length:courseLength(track,course),difficulty:'standard'})
    expect(state.riders[0]).toMatchObject({bike,rank:19,durability:100,crashes:0})
    expect(state.riders).toHaveLength(29)
    expect(new Set(state.riders.slice(1).map(v=>v.bike)).size).toBe(isOriginal(state.config)?1:5)
    expect(state.police).toEqual([])
    expect(render.quality).toBe('light')
    expect(render.blocks).toBe(5)
    expect(audio.sirens).toBe(0)
    await button('暂停').tap()
    const paused=await page.evaluate(()=>window.__moto.state.step)
    if(i===2){
      await page.setViewportSize({width:390,height:844})
      await page.setViewportSize({width:844,height:390})
      expect(await page.evaluate(()=>window.__moto.state.step)).toBe(paused)
      await button('恢复').tap()
      // 恢复后的 400 毫秒会拦截旧触点与误双击。
      await page.waitForFunction(step=>window.__moto.state.step>step+30,paused)
      await button('暂停').tap()
    }
    await button('放弃比赛').tap()
    await button('确认放弃').tap()
    await expect(button('开始比赛')).toBeVisible()
    await expect(page.locator('.sr-home [data-open=garage] b')).toHaveText(bikes[bike].name)
    expect(await page.evaluate(()=>(window.__moto as any).audio)).toBeUndefined()
    await cdp?.send('HeapProfiler.collectGarbage')
    const sample=await cdp?.send('Performance.getMetrics')
    const listeners=sample?.metrics.find(m=>m.name==='JSEventListeners')?.value
    samples.push({track,course,bike,listeners,geometries:render.geometries,textures:render.textures,sirens:audio.sirens})
  }
  console.log('换路资源',JSON.stringify(samples))
  if(cdp){
    const counts=samples.map(r=>r.listeners!)
    expect(Math.max(...counts)-Math.min(...counts)).toBeLessThanOrEqual(2)
    await cdp.detach()
  }
  expect(new Set(samples.map(r=>r.textures)).size).toBe(1)
  expect(faults).toEqual([])
})
