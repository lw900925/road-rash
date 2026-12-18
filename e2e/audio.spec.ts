import { test,expect,type Page } from '@playwright/test'

type Probe = {
  music:{state:string;current:string|null;time:number;garage:boolean}
  audio?:{sampleEngineLayers:number;sampleLoads:number;sampleFailures:number;sampleShortPlays:number}
}
const read=(page:Page)=>page.evaluate(()=>{
  const {music,audio}=window.__moto as unknown as Probe
  return {music,audio}
})

test('首屏无媒体请求，车库试车，山鹰高原发车、出拳与手动恢复',async({page})=>{
  const media:string[]=[], failures:string[]=[]
  page.on('request',r=>{
    if(['media','fetch'].includes(r.resourceType())&&/\.(?:mp3|m4a)(?:\?|$)/.test(r.url()))
      media.push(new URL(r.url()).pathname)
  })
  page.on('pageerror',e=>failures.push(e.message))
  await page.goto('/')
  await expect(page.getByRole('button',{name:'开始比赛'})).toBeVisible()
  expect(media).toEqual([])
  const button=(name:string)=>page.getByRole('button',{name,exact:true})
  await button('选择赛道').click()
  await expect.poll(async()=>(await read(page)).music.state).toBe('playing')
  expect((await read(page)).music.current).toBe('music/menu/gearhead')
  await page.locator('[data-track=highland]').click()
  await page.locator('.sr-select [data-open=garage]').click()
  await page.locator('[data-bike=eagle]').click()
  await button('试车').click()
  await expect.poll(async()=>(await read(page)).audio?.sampleEngineLayers).toBeGreaterThan(0)
  expect((await read(page)).music.garage).toBe(true)
  await button('确认选择').click()
  expect((await read(page)).audio).toBeUndefined()
  await button('开始比赛').click()
  await expect.poll(async()=>(await read(page)).music.state).toBe('playing')
  expect((await read(page)).music.current).toBe('music/highland/highland')
  await page.waitForFunction(()=>window.__moto.state.phase==='racing')
  await page.keyboard.press('j',{delay:80})
  await expect.poll(async()=>(await read(page)).audio?.sampleShortPlays).toBeGreaterThan(0)
  const playing=await read(page)
  expect(playing.audio?.sampleLoads).toBeGreaterThan(0)
  expect(playing.audio?.sampleFailures).toBe(0)
  await page.keyboard.press('p')
  const stopped=await read(page)
  expect(stopped.music.state).toBe('paused')
  await page.evaluate(()=>{window.dispatchEvent(new Event('blur'));window.dispatchEvent(new Event('focus'))})
  await page.waitForTimeout(450)
  expect((await read(page)).music.time).toBeCloseTo(stopped.music.time,1)
  await button('恢复').click()
  await expect.poll(async()=>(await read(page)).music.time).toBeGreaterThan(stopped.music.time)
  expect(media.some(p=>p.endsWith('/engines/eagle/idle.mp3'))).toBeTruthy()
  expect(media.some(p=>/\/(?:neon|snow|sunset|construction|neolith)\.mp3/.test(p))).toBeFalsy()
  expect(failures).toEqual([])
})

for(const [music,effects] of [[false,true],[true,false],[false,false]]) {
  test('分组开关控制请求，音乐 '+music+'，音效 '+effects,async({page})=>{
    await page.addInitScript(values=>{
      localStorage.setItem('moto.profile',JSON.stringify({version:1,settings:values}))
    },{music,effects})
    const groups=new Set<string>()
    page.on('request',req=>{
      const group=new URL(req.url()).pathname.match(/\/assets\/audio\/(music|sfx|engines)\//)?.[1]
      if(group&&['media','fetch'].includes(req.resourceType()))groups.add(group==='music'?'music':'effects')
    })
    await page.goto('/')
    await page.locator('.sr-home .sr-primary').click()
    await page.waitForFunction(()=>window.__moto.state.phase==='racing')
    expect(groups.has('music')).toBe(music)
    expect(groups.has('effects')).toBe(effects)
    const probe=await read(page)
    expect(probe.music.state).toBe(music?'playing':'off')
    expect((probe.audio?.sampleLoads??0)>0).toBe(effects)
  })
}

test('音频请求失败仍可驾驶和暂停',async({page})=>{
  await page.route(/\.(mp3|m4a)(\?|$)/,route=>
    ['media','fetch'].includes(route.request().resourceType())?route.abort():route.continue())
  await page.goto('/')
  await page.locator('.sr-home .sr-primary').click()
  await page.keyboard.down('w')
  await page.waitForFunction(()=>window.__moto.state.riders[0].speed>2)
  expect((await read(page)).audio?.sampleFailures).toBeGreaterThan(0)
  await page.keyboard.press('p')
  await expect(page.getByRole('button',{name:'恢复',exact:true})).toBeVisible()
})
