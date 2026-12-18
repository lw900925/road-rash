import { expect, test, type Page } from '@playwright/test'
import type { HistoryEntry, Profile } from '../src/platform/profile'

// 独立挂载真实面板，注入跨车型成绩和有缺项的旧纪录。比赛和存储的联调由整场用例覆盖。
async function fixture(page: Page) {
  await page.route('**/profile-preview', route => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <div id="app"><div class="game-overlay"><div class="ride-controls">
      <button class="ride-controls__toggle ride-controls__toggle--resume">恢复</button></div></div>
      <div class="game-overlay" id="panels"></div></div>`
  }))
  await page.goto('/profile-preview')
  return page.evaluateHandle(async () => {
    const load = (url: string) => import('/src/' + url)
    await load('base.css')
    await load('ui/controls/controls.css')
    const {createPanels}: typeof import('../src/ui/profile') = await load('ui/profile/index.ts')
    const {defaults}: typeof import('../src/platform/profile') = await load('platform/profile.ts')
    const {ENDLESS_VERSION}: typeof import('../src/config/race') = await load('config/race.ts')
    const profile: Profile = {settings:{...defaults}, best:[], recent:[], count:0, distance:0}
    const calls = {closed:0, resumed:0, temporary:false}
    const resume = document.querySelector('button')!
    resume.onclick = () => calls.resumed++
    const panels = createPanels(document.getElementById('panels')!, {
      read: () => profile,
      change: patch => Object.assign(profile.settings, patch),
      close: () => calls.closed++,
      temporary: () => calls.temporary
    })
    function fill() {
      const circuit = {mode:'race', track:'snow', course:'long', difficulty:'standard', version:'3.0'} as const
      const endless = {mode:'endless', track:'neon', difficulty:'challenge', version:'4.0'} as const
      profile.best = [
        {...circuit, bike:'aurora', time:584, rank:7}, {...circuit, time:584, rank:5},
        {...circuit, bike:'shadow', time:642.18, rank:5},
        {...endless, score:5900, distance:48250, combo:6},
        {...endless, version:ENDLESS_VERSION, score:2100, distance:18400, combo:2},
        {...endless, track:'sunset', difficulty:'casual', score:112}
      ]
      profile.count = 29
      profile.distance = 300500
      const entry: HistoryEntry = {...endless, id:'1', time:590, distance:28710, maxSpeed:62, rank:null,
        reason:'arrested', score:3860, bike:'eagle', crashes:2, knockdowns:1, nearMisses:7, bestCombo:4, maxStars:3}
      profile.recent = Array.from({length:20}, (_,i) => ({...entry, id:String(i), score:3860-i}))
    }
    return {panels, profile, calls, fill}
  })
}

test('设置及时生效，暂停面板不泄漏按键、恢复点击或重复关闭', async ({page}) => {
  const app = await fixture(page)
  const dialog = page.getByRole('dialog')
  await app.evaluate(f => f.panels.open('settings'))
  await dialog.getByRole('button', {name:'摇杆'}).click()
  await dialog.getByRole('switch', {name:'自动油门'}).click()
  await dialog.getByRole('slider', {name:'按钮大小'}).press('End')
  await dialog.getByRole('slider', {name:'按钮透明度'}).press('Home')
  await dialog.getByRole('button', {name:'画面'}).click()
  await dialog.getByRole('button', {name:'均衡'}).click()
  for (const name of ['动态视野', '震屏', '低闪烁']) await dialog.getByRole('switch', {name}).click()
  await dialog.getByRole('button', {name:'声音'}).click()
  const music = dialog.getByRole('switch', {name:'音乐',exact:true})
  const effects = dialog.getByRole('switch', {name:'音效',exact:true})
  await music.click()
  await expect(effects).toHaveAttribute('aria-checked','true')
  await effects.click()
  await expect(music).toHaveAttribute('aria-checked','false')
  await dialog.getByRole('switch', {name:'静音'}).click()
  await app.evaluate(f => f.calls.temporary = true)
  await dialog.getByRole('slider', {name:'音量'}).press('ArrowLeft')
  await expect(dialog.getByRole('status')).toHaveText('设置仅在当前页面保留')
  expect(await app.evaluate(f => f.profile.settings)).toMatchObject({
    steering:'stick', automatic:false, size:120, opacity:35, quality:'balanced',
    dynamicFov:false, shake:false, lowFlash:true, muted:true, music:false, effects:false, volume:99
  })
  const box = (await page.locator('.ride-controls__toggle').boundingBox())!
  await page.mouse.click(box.x + 8, box.y + 8)
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await app.evaluate(f => f.panels.open('settings'))
  await expect(dialog.getByRole('switch', {name:'自动油门'})).toHaveAttribute('aria-checked','false')
  await app.evaluate(f => f.panels.hide())
  expect(await app.evaluate(f => f.calls)).toMatchObject({closed:1, resumed:0})
  await app.evaluate(f => f.panels.dispose())
  await expect(page.locator('dialog')).toHaveCount(0)
})

test('个人纪录按模式和车型区分，局部损坏不补零，未信任的版本文本不构成标记', async ({page}) => {
  const app = await fixture(page)
  const dialog = page.getByRole('dialog')
  await app.evaluate(f => f.panels.open('records'))
  await expect(dialog).toContainText('暂无个人纪录')
  await dialog.getByRole('button', {name:'关闭个人纪录'}).click()
  await app.evaluate(f => {
    f.fill()
    f.profile.best[2].version = '<em>测试</em>'
    f.calls.temporary = true
    f.panels.open('records')
  })
  await expect(dialog.getByRole('status')).toContainText('本次成绩仅在当前页面保留')
  await expect(dialog.getByRole('status')).toContainText('累计 29 场 · 300.50 km')
  await expect(dialog).toContainText('<em>测试</em>')
  await expect(dialog.locator('em')).toHaveCount(0)
  await expect(dialog.locator('tbody tr').first()).toContainText('全部机车09:44.00第 5 名')
  await expect(dialog.locator('tbody tr').nth(1)).toContainText('极光战车09:44.00第 7 名')
  await dialog.getByRole('button', {name:'无尽乱斗'}).click()
  await expect(dialog.getByRole('cell', {name:'—'})).toHaveCount(2)
  await expect(dialog.locator('article').first()).toContainText('现行规则 v5.0')
  await expect(dialog.locator('article').first()).toContainText('210018.40 km2 次')
  await expect(dialog.locator('article').nth(1)).toContainText('历史规则 v4.0')
  await expect(dialog).toContainText('590048.25 km6 次')
  await dialog.getByRole('button', {name:'最近比赛'}).click()
  await expect(dialog.locator('article')).toHaveCount(20)
  await expect(dialog.locator('article').first()).toContainText('山鹰越野 · 09:50.00 · 被捕3860 分')
  await expect(dialog.locator('article').first()).toContainText('平均 175 km/h')
})

for (const [width, height] of [[480,320], [844,390], [1280,720]]) {
  test(`设置与纪录适配 ${width}×${height}，不覆盖上方恢复入口`, async ({page}, info) => {
    await page.setViewportSize({width,height})
    const app = await fixture(page)
    await app.evaluate(f => f.fill())
    for (const key of ['settings','records'] as const) {
      await app.evaluate((f, page) => f.panels.open(page), key)
      const dialog = page.getByRole('dialog')
      const buttons = dialog.getByRole('navigation').getByRole('button')
      for (let i = 0; i < 3; i++) {
        await buttons.nth(i).click()
        const issues = await dialog.evaluate(el => {
          const box = el.getBoundingClientRect()
          const top = document.querySelector('.ride-controls__toggle')!.getBoundingClientRect()
          const errors: string[] = []
          if (box.top < top.bottom || box.bottom > innerHeight || box.left < 0 || box.right > innerWidth)
            errors.push('弹窗越界或挡住恢复')
          for (const node of el.querySelectorAll('button,input,header,section,.rp-settings > div')) {
            const rect = node.getBoundingClientRect()
            if (rect.left < box.left || rect.right > box.right || rect.top < box.top || rect.bottom > box.bottom ||
                node.scrollWidth > node.clientWidth + 1) errors.push(node.tagName + ' ' + node.textContent?.slice(0,20))
          }
          return errors
        })
        expect(issues).toEqual([])
        if (process.env.PROFILE_IMAGES) await page.screenshot({path:info.outputPath(key + '-' + i + '.png')})
      }
      await dialog.locator('.rp-close').click()
    }
  })
}

test.describe('触屏操作', () => {
  test.use({hasTouch:true, isMobile:true, viewport:{width:480, height:320}})
  test('按钮与滑杆可触控，长列表允许向上滑动', async ({page, browserName}) => {
    const app = await fixture(page)
    await app.evaluate(f => f.panels.open('settings'))
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', {name:'摇杆'}).tap()
    await dialog.getByRole('slider', {name:'按钮透明度'}).tap({position:{x:15,y:20}})
    const settings = await app.evaluate(f => f.profile.settings)
    expect(settings.steering).toBe('stick')
    expect(settings.opacity).toBeLessThan(60)
    await dialog.locator('.rp-close').tap()
    await app.evaluate(f => { f.fill(); f.panels.open('records') })
    await dialog.getByRole('button', {name:'最近比赛'}).tap()
    if (browserName === 'chromium') {
      const cdp = await page.context().newCDPSession(page)
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:300,y:270}]})
      for (const y of [250,220,190,160,130]) {
        await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:300,y}]})
      }
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
      await expect.poll(() => dialog.locator('.rp-list').evaluate(el => el.scrollTop)).toBeGreaterThan(0)
    }
    await dialog.locator('.rp-close').tap()
    expect(await app.evaluate(f => f.calls)).toMatchObject({closed:2, resumed:0})
  })
})
