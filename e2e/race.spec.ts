import {test,expect,type Page} from '@playwright/test'
import type {Snapshot,RaceEvent,SteeringMode} from '../src/core/types'
type Probe = {state:Snapshot;paused:boolean;events:RaceEvent[];render:{calls:number}}
declare global { interface Window {__moto: Probe} }

const probe=(page:Page)=>page.evaluate(()=>window.__moto)
async function launch(page:Page, steering?:SteeringMode) {
  const errors:string[]=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto('/')
  await expect(page.getByRole('button',{name:'开始比赛'})).toBeVisible()
  expect((await probe(page)).render.calls).toBeGreaterThan(0)
  if(steering) {
    await expect(page.locator('[data-steering=buttons]')).toHaveAttribute('aria-pressed','true')
    await page.locator('[data-steering='+steering+']').tap()
    await expect(page.locator('[data-steering='+steering+']')).toHaveAttribute('aria-pressed','true')
  }
  await page.getByRole('button',{name:'开始比赛'}).click()
  return errors
}
test('桌面发车、驾驶、左右操作、暂停与主动放弃',async({page})=>{
  const errors=await launch(page)
  await page.keyboard.down('w')
  await page.waitForFunction(()=>window.__moto.state.phase==='racing'&&window.__moto.state.riders[0].speed>2)
  await page.keyboard.press('j',{delay:75})
  await page.waitForFunction(()=>window.__moto.events.some(e=>e.source===0&&e.type==='action'&&e.kind==='short'&&e.side==='left'))
  await page.keyboard.down('k')
  await page.waitForFunction(()=>window.__moto.events.some(e=>e.source===0&&e.type==='action'&&e.kind==='long'&&e.side==='right'))
  await page.keyboard.up('k')
  await page.keyboard.press('Escape')
  const paused=await probe(page)
  expect(paused.paused).toBe(true)
  for(const k of ['Escape','p','Enter','Space','ArrowUp'])await page.keyboard.press(k)
  await page.mouse.click(20,20)
  expect((await probe(page)).state).toEqual(paused.state)
  await page.getByRole('button',{name:'恢复'}).dblclick()
  await page.waitForFunction(step=>window.__moto.state.step>step+4,paused.state.step)
  const resumed=await probe(page)
  expect(resumed.state.riders[0].throttle).toBe(0)
  expect(resumed.events.filter(e=>e.type==='action'&&e.source===0)).toHaveLength(2)
  await page.keyboard.up('w')
  await page.keyboard.press('p')
  await page.getByRole('button',{name:'放弃比赛'}).click()
  await page.getByRole('button',{name:'取消'}).click()
  expect((await probe(page)).paused).toBeTruthy()
  await page.getByRole('button',{name:'放弃比赛'}).click()
  await page.getByRole('button',{name:'确认放弃'}).click()
  await expect(page.getByRole('button',{name:'开始比赛'})).toBeVisible()
  expect((await probe(page)).state.result).toBeNull()
  expect(errors).toEqual([])
})
test('按住键盘每秒踢三次，松开和暂停都终止连踢',async({page})=>{
  const errors=await launch(page)
  await page.waitForFunction(()=>window.__moto.state.phase==='racing')
  const kicks=async()=>(await probe(page)).events.filter(e=>e.type==='action'&&e.source===0)
  await page.keyboard.down('k')
  await page.waitForFunction(()=>window.__moto.events.filter(e=>e.type==='action'&&e.source===0).length>=6)
  await page.keyboard.up('k')
  await page.waitForTimeout(620)
  const actual=await kicks()
  expect(actual).toHaveLength(6)
  expect(actual.every(e=>e.side==='right'&&e.kind==='long')).toBe(true)
  expect(new Set(actual.map(e=>e.actionId)).size).toBe(6)
  for(const [i,e] of actual.entries())expect(e.step-actual[0].step).toBe(20*i)
  await page.keyboard.down('j')
  await page.waitForFunction(()=>window.__moto.events.some(e=>e.type==='action'&&e.source===0&&e.side==='left'))
  await page.keyboard.press('p')
  await page.getByRole('button',{name:'恢复'}).click()
  await page.waitForTimeout(650)
  await page.keyboard.up('j')
  expect(await kicks()).toHaveLength(7)
  expect(errors).toEqual([])
})
test('倒计时失焦后不自动恢复，长按候选跨暂停作废',async({page})=>{
  const errors=await launch(page)
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')))
  const frozen=await probe(page)
  expect(frozen.state.phase).toBe('countdown')
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await page.waitForTimeout(350)
  expect((await probe(page)).state.step).toBe(frozen.state.step)
  await page.getByRole('button',{name:'恢复'}).click()
  await page.waitForFunction(()=>window.__moto.state.phase==='racing')
  await page.keyboard.down('j')
  await page.keyboard.press('p')
  await page.waitForTimeout(360)
  await page.getByRole('button',{name:'恢复'}).click()
  await page.keyboard.up('j')
  await page.waitForTimeout(300)
  expect((await probe(page)).events.some(e=>e.source===0&&e.type==='action')).toBeFalsy()
  expect(errors).toEqual([])
})
test.describe('横屏模拟',()=>{
  test.use({isMobile:true,hasTouch:true,viewport:{width:740,height:360}})
  test('默认只显示左右键，轻点微调、按住持续转向，不遮挡速度表',async({page})=>{
    const errors=await launch(page,'buttons')
    const left=page.getByRole('button',{name:'左转'}),right=page.getByRole('button',{name:'右转'})
    await expect(page.locator('[data-control=turn]')).toBeHidden()
    for(const [width,height] of [[480,320],[568,320],[667,320],[740,360],[956,440],[1024,768]]){
      await page.setViewportSize({width,height})
      const [a,b,hud]=await Promise.all([left,right,page.locator('.sr-speed')].map(async el=>(await el.boundingBox())!))
      expect(a.width).toBeGreaterThanOrEqual(56)
      expect(a.width).toBe(b.width)
      expect(a.x+a.width).toBeLessThan(b.x)
      expect(b.x+b.width).toBeLessThan(hud.x)
    }
    await page.setViewportSize({width:740,height:360})
    await page.waitForFunction(()=>window.__moto.state.riders[0].speed>6)
    const origin=(await probe(page)).state.riders[0].d
    await left.tap()
    await page.waitForFunction(d=>window.__moto.state.riders[0].d<d-.08,origin)
    await right.tap()
    await page.waitForFunction(()=>window.__moto.state.riders[0].steer>.05)
    const a=(await left.boundingBox())!
    await page.mouse.move(a.x+a.width/2,a.y+a.height/2)
    await page.mouse.down()
    await page.waitForFunction(()=>window.__moto.state.riders[0].steer<-.80)
    await page.mouse.up()
    await page.waitForFunction(()=>Math.abs(window.__moto.state.riders[0].steer)<.03)
    await expect(page.locator('[data-control].pressed')).toHaveCount(0)
    expect(errors).toEqual([])
  })
  test('选择摇杆只显示滑动区，重开保留选择，切回按键不遗留触点',async({page})=>{
    const errors=await launch(page,'stick')
    const stick=page.getByRole('button',{name:'横向滑动转向'})
    await expect(page.locator('[data-control=steerLeft]')).toBeHidden()
    await expect(page.locator('[data-control=steerRight]')).toBeHidden()
    for(const [width,height] of [[480,320],[568,320],[740,360],[956,440],[1024,768]]){
      await page.setViewportSize({width,height})
      const rect=(await stick.boundingBox())!
      expect(rect.width).toBeGreaterThanOrEqual(128)
      expect(rect.x+rect.width).toBeLessThan((await page.locator('.sr-speed').boundingBox())!.x)
    }
    await page.setViewportSize({width:740,height:360})
    await page.waitForFunction(()=>window.__moto.state.phase==='racing')
    const a=(await stick.boundingBox())!
    await page.mouse.move(a.x+a.width/2,a.y+a.height/2)
    await page.mouse.down()
    await page.mouse.move(a.x+a.width*.82,a.y+a.height/2)
    await page.waitForFunction(()=>window.__moto.state.riders[0].steer>.6)
    await page.mouse.up()
    await page.waitForFunction(()=>Math.abs(window.__moto.state.riders[0].steer)<.03)
    await page.getByRole('button',{name:'暂停'}).tap()
    await page.getByRole('button',{name:'放弃比赛'}).tap()
    await page.getByRole('button',{name:'确认放弃'}).tap()
    await expect(page.locator('[data-steering=stick]')).toHaveAttribute('aria-pressed','true')
    await page.locator('[data-steering=buttons]').tap()
    await page.getByRole('button',{name:'开始比赛'}).tap()
    await expect(page.locator('[data-control=turn]')).toBeHidden()
    await expect(page.locator('[data-control=steerLeft]')).toBeVisible()
    await expect(page.locator('[data-control].pressed')).toHaveCount(0)
    expect(errors).toEqual([])
  })
  test('一指按住氮气直至空瓶仍可加速，手动油门下也能用空瓶键给油',async({page})=>{
    const errors=await launch(page)
    await page.waitForFunction(()=>window.__moto.state.phase==='racing')
    const nitro=page.locator('[data-control=nitro]')
    await expect(nitro).toHaveText('氮气')
    const rect=(await nitro.boundingBox())!
    await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2)
    await page.mouse.down()
    await page.waitForFunction(()=>window.__moto.state.riders[0].boosting)
    await page.waitForFunction(()=>window.__moto.state.riders[0].nitro===0)
    await expect(nitro).toHaveText('加速')
    await expect(nitro).toHaveClass(/pressed/)
    await expect(nitro).toBeEnabled()
    await page.mouse.up()
    await page.getByRole('button',{name:'暂停'}).tap()
    await page.getByRole('switch',{name:'自动油门'}).tap()
    await page.getByRole('button',{name:'恢复'}).tap()
    await page.waitForFunction(()=>window.__moto.state.riders[0].throttle===0)
    await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2)
    await page.mouse.down()
    await page.waitForFunction(()=>window.__moto.state.riders[0].throttle===1)
    expect((await probe(page)).state.riders[0]).toMatchObject({nitro:0,boosting:false})
    await page.mouse.up()
    await page.waitForFunction(()=>window.__moto.state.riders[0].throttle===0)
    expect(errors).toEqual([])
  })
  test('连续点按左右攻及按钮间隙不会放大画面，菜单仍能点击',async({page})=>{
    const errors:string[]=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto('/')
    await page.getByRole('button',{name:'开始比赛'}).tap()
    await page.waitForFunction(()=>window.__moto.state.phase==='racing')
    const left=page.locator('[data-control=left]'), right=page.locator('[data-control=right]')
    const a=(await left.boundingBox())!, b=(await right.boundingBox())!
    const x1=a.x+a.width/2,x2=b.x+b.width/2,y=a.y+a.height/2
    const initial=await page.evaluate(()=>{
      const events:string[]=[]
      for(const type of ['pointerdown','pointerup','touchstart','touchend']) {
        document.addEventListener(type,e=>events.push(type+':'+Number(e.defaultPrevented)))
      }
      Object.assign(window,{gestureLog:events})
      return window.visualViewport!.scale
    })
    for(const x of [x1,x1,x1,x2,x2,x2,x1,x2,(x1+x2)/2,(x1+x2)/2]){
      await page.touchscreen.tap(x,y)
      await page.waitForTimeout(70)
    }
    await page.waitForTimeout(380)
    const result=await page.evaluate(()=>{
      const events=(window as unknown as {gestureLog:string[]}).gestureLog
      return {scale:window.visualViewport!.scale,events,
        actions:window.__moto.events.filter(e=>e.type==='action'&&e.source===0),
        guarded:['[data-control=left]','[data-control=right]','#view'].map(selector=>{
          const target=document.querySelector(selector)!
          return getComputedStyle(target).touchAction==='none' &&
            ['gesturestart','gesturechange','dblclick'].every(type=>
              !target.dispatchEvent(new Event(type,{cancelable:true,bubbles:true})))
        })}
    })
    expect(result.scale).toBeCloseTo(initial,3)
    expect(result.guarded).toEqual([true,true,true])
    for(const type of ['touchstart:1','touchend:1','pointerup:0']){
      expect(result.events.filter(e=>e===type)).toHaveLength(10)
    }
    expect(result.actions.length).toBeGreaterThan(0)
    expect(result.actions.every(e=>e.kind==='short')).toBe(true)
    await page.getByRole('button',{name:'暂停'}).tap()
    await page.getByRole('switch',{name:'自动油门'}).tap()
    await page.getByRole('button',{name:'恢复'}).tap()
    await expect(page.locator('[data-control=gas]')).toBeVisible()
    expect(errors).toEqual([])
  })
  test('按住右转可独立刹车和连踢，松手回正',async({page,browserName})=>{
    test.skip(browserName!=='chromium','独立触点需要 Chrome 调试协议')
    const errors=await launch(page)
    const cdp=await page.context().newCDPSession(page)
    const point=async(name:string,id:number)=>{
      const box=(await page.locator('[data-control='+name+']').boundingBox())!
      return {x:box.x+box.width/2,y:box.y+box.height/2,id}
    }
    const right=await point('steerRight',1),brake=await point('brake',2),kick=await point('left',3)
    const touch=(type:'touchStart'|'touchEnd',...touchPoints:typeof right[])=>
      cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
    await page.waitForFunction(()=>window.__moto.state.phase==='racing')
    await touch('touchStart',right)
    await touch('touchStart',right,brake)
    await page.waitForFunction(()=>{
      const player=window.__moto.state.riders[0]
      return player.steer>.8&&player.brake===1&&player.throttle===0
    })
    await touch('touchEnd',brake)
    await touch('touchStart',right,kick)
    await page.waitForFunction(()=>window.__moto.events.filter(e=>e.source===0&&e.kind==='long'&&e.type==='action').length>=2)
    await touch('touchEnd',kick)
    const player=(await probe(page)).state.riders[0]
    expect(player.steer).toBeGreaterThan(.95)
    expect(player.throttle).toBe(1)
    await touch('touchEnd')
    await page.waitForFunction(()=>window.__moto.state.riders[0].steer<.02)
    await expect(page.locator('[data-control].pressed')).toHaveCount(0)
    expect(errors).toEqual([])
  })
  test('双指保持转向并独立连点、长按，放开右指不丢左指',async({page,browserName})=>{
    test.skip(browserName!=='chromium','双指事件通过 Chrome 调试协议发送')
    const errors=await launch(page,'stick')
    await page.waitForFunction(()=>window.__moto.state.riders[0].speed>1)
    const cdp=await page.context().newCDPSession(page)
    const point=async(name:string,id:number)=>{
      const r=(await page.locator('[data-control='+name+']').boundingBox())!
      return {x:r.x+r.width/2,y:r.y+r.height/2,id}
    }
    const turn=await point('turn',1), right=await point('right',2),left=await point('left',3)
    const touch=(type:'touchStart'|'touchMove'|'touchEnd',...touchPoints:typeof turn[])=>
      cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
    const scale=await page.evaluate(()=>visualViewport!.scale)
    await touch('touchStart',turn)
    turn.x-=4
    await touch('touchMove',turn)
    for(let i=0;i<3;i++){
      await touch('touchStart',turn,right)
      await page.waitForTimeout(55)
      await touch('touchEnd',right)
      await page.waitForTimeout(55)
    }
    await page.waitForTimeout(550)
    await touch('touchStart',turn,left)
    await page.waitForFunction(()=>window.__moto.events.filter(e=>e.type==='action'&&e.source===0&&e.kind==='long').length>=3)
    await touch('touchEnd',left)
    const state=await probe(page)
    expect(state.state.riders[0].steer).toBeLessThan(0)
    await expect(page.locator('[data-control=turn]')).toHaveClass(/pressed/)
    await touch('touchEnd')
    await page.waitForTimeout(650)
    const actions=(await probe(page)).events.filter(e=>e.type==='action'&&e.source===0)
    expect(actions.some(e=>e.kind==='short'&&e.side==='right')).toBe(true)
    const kicks=actions.filter(e=>e.side==='left')
    expect(kicks.map(e=>e.kind)).toEqual(['long','long','long'])
    expect(kicks.map(e=>e.step-kicks[0].step)).toEqual([0,20,40])
    await expect(page.locator('[data-control].pressed')).toHaveCount(0)
    expect(await page.evaluate(()=>visualViewport!.scale)).toBeCloseTo(scale,3)
    expect(errors).toEqual([])
  })
  test('旋转后只可点击恢复，静音跨暂停保留',async({page})=>{
    const errors=await launch(page)
    await page.waitForFunction(()=>window.__moto.state.riders[0].speed>1)
    await page.locator('[data-control=right]').tap()
    await page.waitForFunction(()=>window.__moto.events.some(e=>e.source===0&&e.type==='action'&&e.side==='right'))
    await page.setViewportSize({width:360,height:740})
    await expect(page.getByText('请旋转至横屏')).toBeVisible()
    const a=await probe(page)
    expect(a.paused).toBe(true)
    await expect(page.getByRole('button',{name:'恢复'})).toBeDisabled()
    await page.setViewportSize({width:667,height:320})
    await expect(page.getByRole('button',{name:'恢复'})).toBeEnabled()
    await page.getByRole('switch',{name:'声音'}).tap()
    await page.waitForTimeout(260)
    expect((await probe(page)).state).toEqual(a.state)
    await page.getByRole('button',{name:'恢复'}).tap()
    await page.waitForFunction(step=>window.__moto.state.step>step+2,a.state.step)
    await page.waitForTimeout(420)
    await page.getByRole('button',{name:'暂停'}).tap()
    await expect(page.getByRole('switch',{name:'声音'})).toHaveAttribute('aria-checked','false')
    expect(errors).toEqual([])
  })
  test('竖屏首次进入和切后台期间旋转，回到前台仍需同一次有效恢复点击',async({page})=>{
    await page.setViewportSize({width:360,height:740})
    await page.goto('/')
    await expect(page.getByText('请旋转至横屏')).toBeVisible()
    expect((await probe(page)).state.phase).toBe('ready')
    await page.setViewportSize({width:740,height:360})
    await page.getByRole('button',{name:'开始比赛'}).tap()
    await page.waitForFunction(()=>window.__moto.state.riders[0].speed>1)
    const orient=async(portrait:boolean)=>page.setViewportSize(portrait ?
      {width:360,height:740}:{width:740,height:360})
    for(const verticalFirst of [true,false]){
      if(verticalFirst)await orient(true)
      await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')))
      const frozen=await probe(page)
      expect(frozen.paused).toBe(true)
      await orient(!verticalFirst)
      await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')))
      const resume=page.getByRole('button',{name:'恢复'})
      if(!verticalFirst) {
        await expect(resume).toBeDisabled()
        await orient(false)
      }
      await expect(resume).toBeEnabled()
      const rect=(await resume.boundingBox())!
      await page.mouse.move(14,130)
      await page.mouse.down()
      await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2)
      await page.mouse.up()
      await page.waitForTimeout(verticalFirst?10_000:300)
      expect((await probe(page)).state).toEqual(frozen.state)
      await resume.tap()
      await page.waitForFunction(n=>window.__moto.state.step>n+1,frozen.state.step)
      await page.setViewportSize({width:740,height:335})
      expect((await probe(page)).paused).toBe(false)
    }
  })
})
test('图形环境不可用时给出重试提示',async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(HTMLCanvasElement.prototype,'getContext',{value:()=>null}))
  await page.goto('/')
  await expect(page.getByText(/无法启动三维画面/)).toBeVisible()
  await expect(page.getByRole('button',{name:'重新加载'})).toBeVisible()
})

test('主入口选择难度，放弃返回保留选择，新局清空资源与追捕',async({page})=>{
  await page.goto('/')
  await expect(page.getByRole('button',{name:'标准',exact:true})).toHaveAttribute('aria-pressed','true')
  let previous=0
  for(const [label,difficulty] of [['挑战','challenge'],['休闲','casual'],['标准','standard']] as const){
    const choice=page.getByRole('button',{name:label,exact:true})
    await choice.click()
    await page.getByRole('button',{name:'开始比赛'}).click()
    const {state:s}=await probe(page)
    expect(s.raceId).toBeGreaterThan(previous)
    previous=s.raceId
    expect(s.config).toMatchObject({difficulty,rivals:28,version:'3.0'})
    expect(s.riders).toHaveLength(29)
    expect(s.police).toHaveLength(0)
    expect(s.riders[0]).toMatchObject({item:null,uses:0,stamina:100,durability:100,nitro:50,bestCombo:0})
    expect(s.duel.target).toBeNull()
    await page.keyboard.press('p')
    await page.getByRole('button',{name:'放弃比赛'}).click()
    await page.getByRole('button',{name:'确认放弃'}).click()
    await expect(choice).toHaveAttribute('aria-pressed','true')
  }
})

test('连续重开保留难度，检查几何、纹理、音源与页面监听器',async({page,browserName})=>{
  test.skip(browserName!=='chromium','监听器计数使用 Chrome 调试协议')
  const session=await page.context().newCDPSession(page)
  await session.send('Performance.enable')
  await page.goto('/')
  await page.getByRole('button',{name:'挑战',exact:true}).click()
  const samples=[]
  for(let i=0;i<4;i++){
    await page.getByRole('button',{name:'开始比赛'}).click()
    // 倒计时和首页没有随机驾驶造成的远近景切换，适合逐局对照。另留行驶中的样本。
    await page.waitForFunction(()=>window.__moto.state.phase==='countdown'&&window.__moto.state.countdown<2.7)
    const grid=(await probe(page)).render as Probe['render'] & {geometries:number}
    await page.waitForFunction(()=>window.__moto.state.phase==='racing')
    await page.waitForTimeout(670)
    const {state,render,audio}=await probe(page) as Probe & {
      render:{geometries:number;textures:number}
      audio:{short:number;sirens:number;peakShort:number}
    }
    expect(state.config.difficulty).toBe('challenge')
    await session.send('HeapProfiler.collectGarbage')
    const {metrics}=await session.send('Performance.getMetrics')
    const listeners=metrics.find(m=>m.name==='JSEventListeners')?.value
    expect(listeners).toBeGreaterThan(0)
    await page.keyboard.press('p')
    await page.getByRole('button',{name:'放弃比赛'}).click()
    await page.getByRole('button',{name:'确认放弃'}).click()
    await page.waitForFunction(()=>window.__moto.state.phase==='ready')
    await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
    const home=(await probe(page)).render as Probe['render'] & {geometries:number}
    samples.push({id:state.raceId,seed:state.config.seed,geometries:grid.geometries,
      driving:render.geometries,home:home.geometries,textures:render.textures,short:audio.short,
      sirens:audio.sirens,peakShort:audio.peakShort,listeners})
  }
  console.log('重开资源',JSON.stringify(samples))
  expect(new Set(samples.map(r=>r.seed)).size).toBe(4)
  for(const sample of samples.slice(1)){
    expect(sample.geometries).toBeLessThanOrEqual(samples[0].geometries+2)
    expect(sample.home).toBe(samples[0].home)
    expect(sample.textures).toBe(samples[0].textures)
    expect(sample.sirens).toBe(0)
    expect(sample.short).toBeLessThanOrEqual(1)
    expect(sample.listeners!).toBeLessThanOrEqual(samples[0].listeners!+1)
  }
  await session.detach()
})
