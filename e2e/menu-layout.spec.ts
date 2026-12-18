import {test, expect, type Page} from '@playwright/test'
import type {GameMode, Retirement} from '../src/core/types'

// 单独挂载真实界面和触控层，覆盖正常比赛中不容易同时出现的极值。
async function menu(page:Page) {
  await page.route('**/menu-preview', route => route.fulfill({contentType:'text/html', body:
    '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<div id="app"><div id="ui" class="game-overlay"></div><div id="controls" class="game-overlay"></div><div id="panels" class="game-overlay"></div></div>'}))
  await page.goto('/menu-preview')
  return page.evaluateHandle(async () => {
    const load = (module:string) => import('/src/' + module)
    await load('base.css')
    const {createHud}:typeof import('../src/ui/race') = await load('ui/race/index.ts')
    const {createView}:typeof import('../src/ui/controls/view') = await load('ui/controls/view.ts')
    const {createPanels}:typeof import('../src/ui/profile') = await load('ui/profile/index.ts')
    const {defaults}:typeof import('../src/platform/profile') = await load('platform/profile.ts')
    const {initialRace,configFor,endlessConfig,ENDLESS_VERSION,RACE_VERSION}:typeof import('../src/config/race') = await load('config/race.ts')
    const profile:import('../src/platform/profile').Profile = {
      count:3, distance:42_000, recent:[],
      settings:{...defaults, mode:'endless',course:'long',track:'snow',bike:'aurora',steering:'stick'},
      best:[
        {mode:'endless',track:'snow',difficulty:'standard',version:'4.0',score:42000},
        {mode:'endless',track:'snow',difficulty:'challenge',version:ENDLESS_VERSION,score:800},
        {mode:'endless',track:'snow',difficulty:'standard',version:ENDLESS_VERSION,score:12530},
        {mode:'race',track:'neon',course:'long',difficulty:'challenge',version:'3.0',time:190,rank:1},
        {mode:'race',track:'neon',course:'long',difficulty:'challenge',version:RACE_VERSION,time:220,rank:2}
      ]
    }
    const starts:unknown[][] = [], opened:string[] = [], tested:string[] = []
    const panels = createPanels(document.querySelector('#panels')!, {
      read:() => profile, change:patch => Object.assign(profile.settings,patch),
      close:() => {}, temporary:() => false
    })
    const controls = createView(document.querySelector('#controls')!)
    const mobile = matchMedia('(pointer: coarse)').matches
    const hud = createHud(document.querySelector('#ui')!,{
      profile:() => profile, change:patch => Object.assign(profile.settings,patch),
      start:(...args) => starts.push(args),
      open:page => { opened.push(page); if (page === 'help') panels.open(page) },
      testBike:bike => tested.push(bike), home
    })
    const status = {temporary:true,improvements:[]}
    let id = 0
    function driving(active:boolean) {
      controls.update({active,paused:false,driveable:true,automatic:true,muted:false,confirming:false,
        reason:'manual',surface:{mobile,visible:true,focused:true,portrait:innerHeight>innerWidth}})
    }
    function home() {
      driving(false)
      hud.update(initialRace(0,configFor(42)),mobile)
    }
    home()
    hud.refresh(status,true)
    return {
      profile, starts, opened, tested, home,
      settings() {
        Object.assign(profile.settings,{automatic:false,steering:'buttons',seenHelp:true})
        hud.refresh(status)
      },
      show(mode:GameMode, reason?: Retirement|'finish') {
        const {settings} = profile
        const config = mode === 'endless' ? endlessConfig(42,settings.difficulty,settings) :
          configFor(42,settings.difficulty,true,settings)
        const s = initialRace(++id,config)
        s.time = 1799.96
        s.phase = reason ? 'finished' : 'racing'
        if (s.endless) {
          s.score = 250030
          Object.assign(s.endless,{distance:65432.23,combo:7,bestCombo:21,multiplier:2,
            until:s.time+2.5,last:{kind:'police',points:160,at:s.time}})
        }
        if (reason) s.result = {
          reason,raceId:id,rank:reason==='finish'?1:null,time:s.time,distance:s.endless?.distance ?? config.length,
          maxSpeed:66,hits:180,crashes:20,knockdowns:65,nearMisses:38,maxStars:3,bestCombo:21,
          policeKnockdowns:25,score:s.endless ? s.score : undefined,retirements:[{id:2,reason:'broken'}]
        }
        driving(!reason)
        hud.update(s,mobile,[],{temporary:true,improvements:mode==='endless' ? ['最高分','最远里程','最长连击'] :
          reason==='finish' ? ['车型最佳用时','车型最高名次'] : []})
      }
    }
  })
}

const sizes = [[480,320],[640,300],[740,360],[844,390],[1024,768]]
async function verifyLayout(page:Page,selectors:string[]) {
  for (const [width,height] of sizes) {
    await page.setViewportSize({width,height})
    const issues = await page.evaluate(names => {
      const boxes = names.map(name => document.querySelector(name)!.getBoundingClientRect())
      const conflicts:string[] = []
      boxes.forEach((a,i) => {
        if (!a.width || !a.height || a.x<0 || a.y<0 || a.right>innerWidth || a.bottom>innerHeight)
          conflicts.push(names[i]+' 越界')
        boxes.slice(0,i).forEach((b,j) => {
          if (a.x<b.right && b.x<a.right && a.y<b.bottom && b.y<a.bottom)
            conflicts.push(names[i]+' 遮挡 '+names[j])
        })
      })
      return conflicts
    },selectors)
    expect(issues, width+' × '+height).toEqual([])
  }
}

test('电脑首页恢复配置，区分同主题的历史版本和难度，切回竞速保留赛程', async ({page}) => {
  const app = await menu(page)
  const button = (name:string) => page.getByRole('button',{name,exact:true})
  await expect(page.getByRole('heading',{name:'亡命车手'})).toBeVisible()
  await expect(button('无尽乱斗')).toHaveAttribute('aria-pressed','true')
  await expect(page.locator('.sr-keyboard')).toContainText('点按出拳或用道具，按住连续侧踢')
  await expect(page.locator('.sr-brand')).toContainText('12530 分')
  await button('设置').click()
  await button('个人纪录').click()
  expect(await app.evaluate(f=>f.opened)).toEqual(['settings','records'])
  await button('挑战').click()
  await expect(page.locator('.sr-brand')).toContainText('800 分')
  await button('选择赛道').click()
  await expect(page.locator('.sr-courses')).toBeHidden()
  await expect(page.locator('.sr-personal-best')).toContainText('800 分')
  await expect(page.locator('.sr-rules')).toContainText('击倒警摩 +80')
  await expect(page.locator('.sr-rules')).toContainText('车辆损坏或被捕时结算')
  await button('霓虹都市').click()
  await expect(page.locator('.sr-personal-best')).toContainText('暂无纪录')
  await app.evaluate(f=>f.settings())
  await expect(button('霓虹都市')).toHaveAttribute('aria-pressed','true')
  expect(await app.evaluate(f=>f.profile.settings.track)).toBe('snow')
  await button('确认选择').click()
  await button('开始比赛').click()
  await button('经典竞速').click()
  await expect(button('选择赛道')).toContainText('经典长途 22 KM')
  await expect(page.locator('.sr-brand')).toContainText('最佳 · 03:40.00')
  await button('选择赛道').click()
  await expect(page.locator('.sr-personal-best')).toContainText('03:40.00')
  await expect(page.locator('.sr-rules')).toBeHidden()
  await button('取消选择').click()
  await button('开始比赛').click()
  const choice = {track:'neon',course:'long',bike:'aurora'}
  expect(await app.evaluate(f=>f.starts)).toEqual([
    ['challenge','buttons',choice,'endless'],['challenge','buttons',choice,'race']
  ])
})

test.describe('横屏双模式切换', () => {
  test.use({hasTouch:true,isMobile:true,viewport:{width:480,height:320}})
  test('保留首局提示、异常保存与模式入口，主题选择隐藏赛程', async ({page}) => {
    const app = await menu(page)
    await expect(page.locator('.sr-storage')).toContainText('上局未完成')
    await expect(page.locator('.sr-touch')).toContainText('左手转向')
    await verifyLayout(page,['.sr-brand','.sr-tools','.sr-headline','.sr-modes','.sr-spec','.sr-difficulty',
      '.sr-steering','.sr-home .sr-primary','.sr-tips','.sr-storage'])
    await app.evaluate(f=>f.settings())
    await expect(page.locator('.sr-touch')).toContainText('按住油门')
    await page.getByRole('button',{name:'选择赛道'}).tap()
    await expect(page.locator('.sr-tools')).toBeHidden()
    await expect(page.locator('.sr-route-note')).toContainText('8 公里')
    await verifyLayout(page,['.sr-options nav','.sr-landscapes','.sr-personal-best','.sr-accept','.sr-duration','.sr-route-note'])
  })
  test('得分、倍率、两种无尽结局与竞速结算互不串用', async ({page}) => {
    const app = await menu(page)
    await app.evaluate(f=>f.show('endless'))
    await expect(page.locator('.sr-score')).toContainText('250030 分')
    await expect(page.locator('.sr-score')).toContainText('65.43 KM')
    await expect(page.locator('.sr-chain')).toContainText('7 连击 ×2')
    await expect(page.locator('[data-bar=window]')).toHaveAttribute('data-scale','0.5000')
    await expect(page.locator('.sr-pass')).toHaveText('击倒警摩 +160')
    await expect(page.locator('.sr-rank')).toBeHidden()
    await expect(page.locator('.sr-route')).toBeHidden()
    await verifyLayout(page,['.sr-position','.sr-condition','.sr-pass','.ride-controls__toggle'])
    for (const reason of ['broken','arrested'] as const) {
      await app.evaluate((f,reason)=>f.show('endless',reason),reason)
      await expect(page.locator('.sr-total')).toHaveText('250030 分')
      await expect(page.locator('[data-label=reason]')).toHaveText(reason==='broken'?'车辆损坏':'被捕')
      await expect(page.locator('.sr-place')).toBeHidden()
      await expect(page.locator('.sr-retirements')).toBeHidden()
      await expect(page.locator('.sr-personal')).toContainText('最高分 / 最远里程 / 最长连击')
      await expect(page.locator('.sr-storage')).toHaveText('本次成绩仅在当前页面保留')
      await verifyLayout(page,['.sr-brand','.sr-storage','.sr-result'])
    }
    await page.getByRole('button',{name:'再来一局'}).tap()
    expect(await app.evaluate(f=>f.starts.at(-1)?.[3])).toBe('endless')
    await app.evaluate(f=>f.show('race'))
    await expect(page.locator('.sr-score')).toBeHidden()
    await expect(page.locator('.sr-rank')).toBeVisible()
    await app.evaluate(f=>f.show('race','finish'))
    await expect(page.locator('.sr-total')).toBeHidden()
    await expect(page.locator('.sr-place')).toHaveText('第 1 名')
    await verifyLayout(page,['.sr-brand','.sr-storage','.sr-result','.sr-retirements'])
  })
})


test('帮助可用键盘关闭并返回问号，试车使用车库当前草稿车型', async ({page},info) => {
  const app = await menu(page)
  const help = page.getByRole('button',{name:'操作说明'})
  await help.focus()
  await help.press('Enter')
  const dialog = page.getByRole('dialog',{name:'操作说明'})
  await expect(dialog.getByRole('button',{name:'关闭操作说明'})).toBeFocused()
  await expect(dialog.getByRole('button',{name:'电脑'})).toHaveAttribute('aria-pressed','true')
  await expect(dialog).toContainText('空格')
  await expect(dialog).toContainText('0.8 秒')
  await expect(dialog.getByRole('link')).toHaveAttribute('href','/audio-credits.html')
  if (process.env.PROFILE_IMAGES) await page.screenshot({path:info.outputPath('help-desktop.png')})
  await dialog.getByRole('button',{name:'手机和平板'}).click()
  await expect(dialog).toContainText('从落指处向左或向右拖动')
  await page.keyboard.press('Escape')
  await expect(help).toBeFocused()
  await page.getByRole('button',{name:'选择机车'}).click()
  await page.getByRole('button',{name:'山鹰越野'}).click()
  if (process.env.PROFILE_IMAGES) await page.screenshot({path:info.outputPath('garage-desktop.png')})
  await page.getByRole('button',{name:'试车',exact:true}).click()
  expect(await app.evaluate(f=>f.tested)).toEqual(['eagle'])
  expect(await app.evaluate(f=>f.profile.settings.bike)).toBe('aurora')
})

test.describe('触屏帮助', () => {
  test.use({hasTouch:true,isMobile:true,viewport:{width:390,height:844}})
  test('竖屏横屏都可打开帮助，内容随转向和油门配置变化', async ({page},info) => {
    const app = await menu(page)
    await expect(page.getByRole('heading',{name:'请旋转至横屏'})).toBeVisible()
    const help = page.getByRole('button',{name:'操作说明'})
    if (process.env.PROFILE_IMAGES) await page.screenshot({path:info.outputPath('home-portrait.png')})
    await help.tap()
    const dialog = page.getByRole('dialog',{name:'操作说明'})
    await expect(dialog.getByRole('button',{name:'手机和平板'})).toHaveAttribute('aria-pressed','true')
    await expect(dialog).toContainText('自动给油')
    await expect(dialog).toContainText('从落指处向左或向右拖动')
    if (process.env.PROFILE_IMAGES) await page.screenshot({path:info.outputPath('help-portrait.png')})
    await dialog.getByRole('button',{name:'关闭操作说明'}).tap()
    await app.evaluate(f=>f.settings())
    await page.setViewportSize({width:480,height:320})
    await app.evaluate(f=>f.home())
    if (process.env.PROFILE_IMAGES) await page.screenshot({path:info.outputPath('home-landscape.png')})
    await help.tap()
    await expect(dialog).toContainText('按住左侧油门')
    await expect(dialog).toContainText('点按方向键微调')
    if (process.env.PROFILE_IMAGES) await page.screenshot({path:info.outputPath('help-landscape.png')})
    await dialog.getByRole('button',{name:'电脑'}).tap()
    await expect(dialog).toContainText('Esc')
    await dialog.getByRole('button',{name:'关闭操作说明'}).tap()
    await page.getByRole('button',{name:'选择机车'}).tap()
    if (process.env.PROFILE_IMAGES) await page.screenshot({path:info.outputPath('garage-landscape.png')})
    await page.getByRole('button',{name:'试车',exact:true}).tap()
    expect(await app.evaluate(f=>f.tested)).toEqual(['aurora'])
  })
})
