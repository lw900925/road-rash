import { expect, test, type Page } from '@playwright/test'
import type { Preferences } from '../src/platform/profile'

test.use({isMobile:true,hasTouch:true,viewport:{width:480,height:320}})

// 在单独页面挂载真实输入和赛况层，检查不同设置，不依赖赛道或随机车况。
async function fixture(page:Page) {
  await page.route('**/controls-preview', route => route.fulfill({
    contentType:'text/html',
    body:'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><div id="app"><div class="game-overlay" id="ui"></div><div class="game-overlay" id="controls"></div></div>'
  }))
  await page.goto('/controls-preview')
  return page.evaluateHandle(async()=>{
    const load=(path:string)=>import('/src/'+path)
    await load('base.css')
    const {createControls}:typeof import('../src/input')=await load('input/index.ts')
    const {createHud}:typeof import('../src/ui/race')=await load('ui/race/index.ts')
    const {defaults}:typeof import('../src/platform/profile')=await load('platform/profile.ts')
    const {initialRace,configFor}:typeof import('../src/config/race')=await load('config/race.ts')
    const settings={...defaults}
    const changes:Partial<Preferences>[]=[]
    const log:string[]=[]
    const hud=createHud(document.querySelector('#ui')!,{start(){},home(){}})
    const controls=createControls(document.querySelector('#controls')!,{
      pause(){log.push('pause')},
      resume(){log.push('resume')},
      abandon(){log.push('abandon')},
      mute(flag){log.push(flag?'mute':'unmute')},
      settings(){log.push('settings');controls.setPanel(true)},
      change(patch){changes.push(patch);Object.assign(settings,patch)}
    })
    const s=initialRace(1,configFor(1))
    s.phase='racing'
    s.time=42
    Object.assign(s.riders[0],{speed:66,item:'bat',uses:5,targets:{left:1,right:2}})
    hud.update(s,true)
    controls.sync('racing',false,true)
    function configure(patch:Partial<Preferences>) {
      controls.configure(Object.assign(settings,patch))
    }
    let step=0
    return {log,changes,configure,panel:controls.setPanel,read:()=>controls.read(++step,performance.now())}
  })
}

test('触控尺寸与透明度分别生效，手动和自动油门均避让车速、装备和左右提示',async({page})=>{
  const app=await fixture(page)
  for(const [width,height] of [[480,320],[568,320],[640,300],[740,360],[844,390],[956,440],[1024,768]]) {
    await page.setViewportSize({width,height})
    const errors=await app.evaluate(({configure})=>{
      const errors:string[]=[]
      const box=(selector:string)=>document.querySelector(selector)!.getBoundingClientRect()
      const protectedAreas=['.sr-indicator.sr-left','.sr-indicator.sr-right','.sr-speed','.sr-item','.ride-controls__toggle']
      for(const steering of ['stick','buttons'] as const)for(const automatic of [true,false]){
        let last=0
        for(const size of [80,100,120]){
          configure({size,steering,automatic,opacity:size===80?35:100})
          const width=box('[data-control=left]').width
          if(width<=last)errors.push('尺寸未增大 '+size+' '+width)
          last=width
          const opacity=getComputedStyle(document.querySelector('.ride-controls__pads')!).opacity
          if(opacity!==(size===80?'0.35':'1'))errors.push('透明度错误')
          for(const control of document.querySelectorAll<HTMLElement>('[data-control]:not([hidden])')){
            const b=control.getBoundingClientRect()
            if(b.left<0||b.right>innerWidth||b.top<0||b.bottom>innerHeight||b.height<44)errors.push('按键尺寸越界 '+control.dataset.control)
            for(const selector of protectedAreas){
              const a=box(selector)
              if(a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom)
                errors.push([steering,automatic,size,control.dataset.control,selector].join(' '))
            }
          }
        }
      }
      return errors
    })
    expect.soft(errors,width+'×'+height).toEqual([])
  }
  expect(await app.evaluate(f=>f.changes)).toEqual([])
})

test('快捷设置只回写一次，面板期间及关闭后都不能复用之前的恢复点击',async({page})=>{
  const app=await fixture(page)
  await page.keyboard.down('w')
  await page.keyboard.down('j')
  await page.getByRole('button',{name:'暂停'}).tap()
  await page.getByRole('switch',{name:'声音'}).tap()
  await page.getByRole('switch',{name:'自动油门'}).tap()
  const resume=page.getByRole('button',{name:'恢复'})
  const rect=(await resume.boundingBox())!
  const x=rect.x+rect.width/2,y=rect.y+rect.height/2
  await page.mouse.move(x,y)
  await page.mouse.down()
  await page.getByRole('button',{name:'设置'}).tap()
  await expect(resume).toBeVisible()
  await expect(resume).toBeDisabled()
  await expect(page.getByRole('dialog')).toBeHidden()
  await app.evaluate(f=>f.configure({steering:'stick',size:120,opacity:35}))
  await page.setViewportSize({width:320,height:480})
  await expect(page.getByText('请旋转至横屏')).toBeVisible()
  await page.setViewportSize({width:480,height:320})
  await expect(resume).toBeDisabled()
  await app.evaluate(f=>f.panel(false))
  await page.mouse.up()
  await expect(resume).toBeEnabled()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  expect(await app.evaluate(f=>f.log)).toEqual(['pause','mute','settings'])
  expect(await app.evaluate(f=>f.changes)).toEqual([{muted:true},{automatic:false}])
  await resume.tap()
  await page.keyboard.up('w')
  await page.keyboard.up('j')
  await expect(page.locator('[data-control=gas]')).toBeVisible()
  await expect(page.locator('[data-control=turn]')).toBeVisible()
  expect(await app.evaluate(f=>f.read())).toMatchObject({steer:0,throttle:0,actions:[]})
  expect(await app.evaluate(f=>f.log)).toEqual(['pause','mute','settings','resume'])
})

test('最大尺寸下手动油门横拖兼顾转向，独立点按右攻不会丢掉左侧触点',async({page,browserName})=>{
  test.skip(browserName!=='chromium','双触点通过 Chrome 调试协议发送')
  const app=await fixture(page)
  await app.evaluate(f=>f.configure({automatic:false,size:120,opacity:35}))
  const cdp=await page.context().newCDPSession(page)
  async function point(selector:string,id:number){
    const b=(await page.locator('[data-control='+selector+']').boundingBox())!
    return {id,x:b.x+b.width/2,y:b.y+b.height/2}
  }
  const gas=await point('gas',1), attack=await point('right',2)
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[gas]})
  gas.x+=42
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[gas]})
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[gas,attack]})
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[attack]})
  const frame=await app.evaluate(f=>f.read())
  expect(frame.steer).toBeGreaterThan(.5)
  expect(frame).toMatchObject({throttle:1,actions:[{side:'right',kind:'short'}]})
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  expect(await app.evaluate(f=>f.read())).toMatchObject({steer:0,throttle:0,actions:[]})
})
