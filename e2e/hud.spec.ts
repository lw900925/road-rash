import { expect, test, type Page } from '@playwright/test'
import { bikes, courses, DEFAULT_SELECTION, tracks } from '../src/config/catalog'
import type { Difficulty, Retirement, Selection, SteeringMode } from '../src/core/types'

// 使用独立页面挂载真实 HUD 与触控层，不向游戏注入状态或时钟。
async function fixture(page: Page) {
  await page.route('**/hud-preview', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><div id="app"><div id="ui" class="game-overlay"></div><div id="controls" class="game-overlay"></div></div>'
  }))
  await page.goto('/hud-preview')
  return page.evaluateHandle(async () => {
    const load = (url: string) => import('/src/' + url)
    await load('base.css')
    const {createHud}: typeof import('../src/ui/race') = await load('ui/race/index.ts')
    const {createView}: typeof import('../src/ui/controls/view') = await load('ui/controls/view.ts')
    const {configFor, initialRace, rider}: typeof import('../src/config/race') = await load('config/race.ts')
    const startLog: Difficulty[] = [], steeringLog: (SteeringMode | undefined)[] = []
    const choiceLog: (Selection | undefined)[] = []
    const previewLog: {choice: Selection; page: string; angle: number}[] = []
    const hud = createHud(document.getElementById('ui')!, {
      start(level, mode, choice) { startLog.push(level); steeringLog.push(mode); choiceLog.push(choice) },
      preview(choice, page, angle) { previewLog.push({choice, page, angle}) },
      home
    })
    const controls = createView(document.getElementById('controls')!)
    const mobile = matchMedia('(pointer: coarse)').matches
    function view(active: boolean) {
      controls.update({active, paused:false, driveable:true, automatic:true, muted:true, confirming:false,
        reason:'manual', surface:{mobile, visible:true, focused:true, portrait:false}})
    }
    function home() {
      view(false)
      hud.update(initialRace(0, configFor(42)), mobile)
    }
    home()
    let id = 0
    return {
      startLog, steeringLog, choiceLog, previewLog, home,
      repair(value: number) {
        const s = initialRace(++id, configFor(42, 'challenge', true, {track:'snow', course:'long', bike:'aurora'}))
        s.phase = 'racing'
        s.time = 42
        view(true)
        hud.update(s, mobile, [{raceId:id, type:'repairPickup', step:100, at:1, seq:1, source:0, value}])
      },
      race(pressure: boolean) {
        const s = initialRace(++id, configFor(42, 'challenge'))
        s.phase = 'racing'
        s.time = 242.58
        s.step = 100
        if (pressure) {
          Object.assign(s.riders[0], {rank:20, item:'bat', uses:5, stamina:48, durability:20, warning:'left',
            s:4001, speed:60, nitro:42, targets:{left:1, right:3}})
          Object.assign(s.pursuit, {direction:'right', stars:3, arrest:.998})
          s.police.push(
            {...rider(100), duty:'pursuit', s:3990, d:s.riders[0].d + 1.5, telegraph:'left', attackTarget:0},
            {...rider(101), duty:'pursuit', s:4015, d:s.riders[0].d - 2},
            {...rider(102), duty:'leaving', s:4000, d:s.riders[0].d + 1}
          )
        }
        view(true)
        hud.update(s, mobile, pressure ? [
          {raceId:id, type:'counter', success:true, item:'bat', step:100, seq:0, at:0, source:0},
          {raceId:id, type:'nearMiss', step:100, seq:1, at:1, source:0}
        ] : [])
      },
      match(available: boolean) {
        const s = initialRace(++id, configFor(42))
        s.phase = 'racing'
        s.time = 8
        s.duel.target = 1
        s.riders[0].targets.left = available ? 1 : null
        view(true)
        hud.update(s, mobile)
      },
      finish(reason: 'finish' | Retirement, choice?: Selection) {
        const s = initialRace(++id, configFor(42, 'challenge', true, choice))
        s.phase = 'finished'
        s.result = {raceId:id, reason, rank:reason === 'finish' ? 15 : null, time:243.05,
          bestCombo:3, policeKnockdowns:1, knockdowns:3, nearMisses:9, maxStars:2, hits:72, crashes:2, maxSpeed:71,
          distance:reason === 'finish' ? s.config.length : 7234, retirements:[{id:1, reason:'broken'}]}
        view(false)
        hud.update(s, mobile)
      }
    }
  })
}

async function separated(page: Page, selectors: string[]) {
  const conflicts = await page.evaluate(selectors => {
    const boxes = selectors.map(selector => ({selector, box:document.querySelector(selector)!.getBoundingClientRect()}))
    const problems: string[] = []
    boxes.forEach(({selector, box}, i) => {
      if (box.left < 0 || box.right > innerWidth || box.top < 0 || box.bottom > innerHeight || !box.width || !box.height) {
        problems.push(selector + ' 不在视口内')
      }
      for (const other of boxes.slice(0, i)) {
        const b = other.box
        if (box.left < b.right && box.right > b.left && box.top < b.bottom && box.bottom > b.top) {
          problems.push(selector + ' 与 ' + other.selector + ' 重叠')
        }
      }
    })
    return problems
  }, selectors)
  expect(conflicts, JSON.stringify(page.viewportSize())).toEqual([])
}

test('默认标准，三档难度传给发车，再赛和返回首页保留选择', async ({page}) => {
  const app = await fixture(page)
  const button = (name:string) => page.getByRole('button', {name, exact:true})
  await expect(button('按键')).toBeHidden()
  await expect(button('摇杆')).toBeHidden()
  await expect(button('标准')).toHaveAttribute('aria-pressed', 'true')
  for (const name of ['休闲','标准','挑战']) {
    await button(name).click()
    await expect(button(name)).toHaveAttribute('aria-pressed', 'true')
    await button('开始比赛').click()
  }
  await app.evaluate(f => f.finish('finish'))
  await expect(page.locator('.sr-place')).toHaveText('第 15 名')
  await expect(page.locator('.sr-time')).toHaveText('04:03.05')
  await expect(page.locator('.sr-title')).toHaveText('无法无天')
  await expect(page.locator('[data-label=combo]')).toHaveText('3')
  await expect(page.locator('[data-label=patrols]')).toHaveText('1')
  await expect(page.locator('.sr-retirements li')).toContainText('车辆损坏')
  await button('再来一局').click()
  expect(await app.evaluate(f => f.startLog)).toEqual(['casual','standard','challenge','challenge'])
  await button('返回首页').click()
  await expect(button('挑战')).toHaveAttribute('aria-pressed', 'true')
})

test('选路同步更新里程、预计用时、路况与推荐，取消回到已确认的配置', async ({page}) => {
  const app = await fixture(page)
  const button = (name:string) => page.getByRole('button',{name,exact:true})
  await button('开始比赛').click()
  expect(await app.evaluate(f => f.choiceLog[0])).toEqual(DEFAULT_SELECTION)
  await button('选择赛道').click()
  await expect(button('开始比赛')).toBeHidden()
  for (const [track, km, minutes] of [
    ['sunset',20,'8～9'], ['neon',22,'9～10'], ['highland',25,'10～12'], ['snow',28,'11～13']
  ] as const) {
    const road = tracks[track]
    await button(road.name).click()
    await expect(button(road.name)).toHaveAttribute('aria-pressed','true')
    await expect(page.locator('.sr-route-note')).toContainText(road.landmarks)
    await expect(page.locator('.sr-route-note')).toContainText(road.feature)
    await expect(page.locator('.sr-route-note')).toContainText(bikes[road.recommend].name)
    for (const [course, length, time] of [['express',4,'1～2'],['quick',8,'3～4'],['long',km, minutes]] as const) {
      const option = button(courses[course])
      await option.click()
      await expect(option).toHaveAttribute('aria-pressed','true')
      await expect(option).toContainText(length + ' KM')
      await expect(page.locator('.sr-duration')).toHaveText('预计 ' + time + ' 分钟')
      await expect(page.locator('.sr-route-note small')).toBeVisible({visible:course === 'long'})
      expect(await app.evaluate(f => f.previewLog.at(-1))).toEqual({choice:{track,course,bike:'flame'},page:'tracks',angle:0})
    }
  }
  await button('车库').click()
  for (const model of Object.values(bikes)) {
    await button(model.name).click()
    await expect(button(model.name)).toHaveAttribute('aria-pressed','true')
    await expect(page.locator('.sr-bike-note')).toContainText(model.note)
    await expect(page.locator('.sr-ratings strong')).toHaveText(model.ratings.map(String))
    expect(await app.evaluate(f => f.previewLog.at(-1)?.choice.bike)).toBe(model.id)
  }
  const spin = page.getByRole('slider',{name:'旋转机车'})
  const box = (await spin.boundingBox())!
  await page.mouse.move(box.x + box.width * .25, box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * .75, box.height / 2, {steps:4})
  await page.mouse.up()
  expect(await app.evaluate(f => f.previewLog.at(-1)?.angle)).toBeCloseTo(Math.PI,1)
  await spin.press('Home')
  await spin.press('ArrowLeft')
  await expect(spin).toHaveAttribute('aria-valuenow','345')
  await page.keyboard.press('Escape')
  await expect(button('开始比赛')).toBeVisible()
  expect(await app.evaluate(f => f.previewLog.at(-1))).toEqual({choice:DEFAULT_SELECTION,page:'home',angle:0})
  await button('开始比赛').click()
  expect(await app.evaluate(f => f.choiceLog.at(-1))).toEqual(DEFAULT_SELECTION)
})

const phoneSizes = [[480,320],[568,320],[640,300],[667,320],[740,360],[812,375],[844,390],[956,440],[1024,768]]

test.describe('模拟手机比赛界面', () => {
  test.use({isMobile:true, hasTouch:true, viewport:{width:480, height:320}})
  test('手机赛前二选一，发车、再赛和返回首页沿用转向方式', async ({page}) => {
    const app = await fixture(page)
    const button = (name:string) => page.getByRole('button',{name,exact:true})
    await expect(button('按键')).toHaveAttribute('aria-pressed', 'true')
    await expect(button('摇杆')).toHaveAttribute('aria-pressed', 'false')
    for (const [width, height] of phoneSizes) {
      await page.setViewportSize({width,height})
      expect((await page.locator('.sr-wordmark').boundingBox())!.height).toBeGreaterThan(30)
      await separated(page, ['.sr-brand','.sr-headline','.sr-spec','.sr-difficulty','.sr-steering','.sr-home .sr-primary','.sr-tips'])
    }
    await button('开始比赛').tap()
    await button('摇杆').tap()
    await expect(button('按键')).toHaveAttribute('aria-pressed', 'false')
    await button('挑战').tap()
    await button('开始比赛').tap()
    await app.evaluate(f => f.finish('finish'))
    await button('再来一局').tap()
    expect(await app.evaluate(f => f.steeringLog)).toEqual(['buttons', 'stick', 'stick'])
    await button('返回首页').tap()
    await expect(button('摇杆')).toHaveAttribute('aria-pressed', 'true')
    await expect(button('挑战')).toHaveAttribute('aria-pressed', 'true')
  })
  test('横屏连续换车换路，维修提示、结算、再赛与回首页沿用完整配置', async ({page}) => {
    const app = await fixture(page)
    const button = (name:string) => page.getByRole('button',{name,exact:true})
    const choice: Selection = {track:'snow', course:'long', bike:'aurora'}
    await button('挑战').tap()
    await button('摇杆').tap()
    await button('选择机车').tap()
    await button('极光战车').tap()
    for (const [width, height] of phoneSizes) {
      await page.setViewportSize({width,height})
      await separated(page, ['.sr-options nav','.sr-bikes','.sr-ratings','.sr-accept','.sr-spin'])
      await separated(page, ['.sr-options','.sr-bike-note','.sr-spin span'])
    }
    await button('赛道').tap()
    await button('雪山悬崖').tap()
    await button('经典长途').tap()
    await app.evaluate(f => f.home())
    await expect(button('雪山悬崖')).toHaveAttribute('aria-pressed','true')
    for (const [width, height] of [...phoneSizes].reverse()) {
      await page.setViewportSize({width,height})
      await separated(page, ['.sr-options nav','.sr-landscapes','.sr-courses','.sr-accept','.sr-duration','.sr-route-note'])
      expect((await page.locator('.sr-accept strong').boundingBox())!.height).toBeLessThan(34)
    }
    await button('确认选择').tap()
    await expect(page.getByRole('heading',{name:'亡命车手'})).toBeVisible()
    await expect(button('选择赛道')).toContainText('雪山悬崖')
    await expect(button('选择赛道')).toContainText('经典长途 28 KM')
    await expect(button('选择机车')).toContainText('极光战车')
    await button('开始比赛').tap()
    expect(await app.evaluate(f => f.choiceLog[0])).toEqual(choice)
    await app.evaluate(f => f.repair(16))
    await expect(page.locator('.sr-pass')).toHaveText('维修 · 耐久 +16')
    await app.evaluate(f => f.repair(0))
    await expect(page.locator('.sr-pass')).toHaveText('耐久已满')
    await app.evaluate((f, choice) => f.finish('finish', choice), choice)
    await expect(page.locator('[data-label=mode]')).toHaveText('雪山悬崖 · 挑战 · 完赛')
    await expect(page.locator('.sr-result-selection')).toHaveText('经典长途 · 28 KM · 极光战车')
    await separated(page, ['.sr-brand','.sr-result','.sr-retirements'])
    await button('再来一局').tap()
    expect(await app.evaluate(f => f.choiceLog.at(-1))).toEqual(choice)
    await app.evaluate((f, choice) => f.finish('broken', choice), choice)
    await button('更换赛道或机车').tap()
    await expect(button('雪山悬崖')).toHaveAttribute('aria-pressed','true')
    await button('霓虹都市').tap()
    await button('极速体验').tap()
    await button('确认选择').tap()
    await button('选择机车').tap()
    await button('暴风重机').tap()
    await button('取消选择').tap()
    await button('开始比赛').tap()
    expect(await app.evaluate(f => f.choiceLog.at(-1))).toEqual({track:'neon', course:'express', bike:'aurora'})
    expect(await app.evaluate(f => f.steeringLog)).toEqual(['stick','stick','stick'])
    expect(await app.evaluate(f => f.startLog)).toEqual(['challenge','challenge','challenge'])
    await app.evaluate((f, choice) => f.finish('arrested', choice), choice)
    await button('返回首页').tap()
    await expect(button('选择赛道')).toContainText('经典长途 28 KM')
    await expect(button('选择机车')).toContainText('极光战车')
  })

  test('高压路况提示互不遮挡，退赛隐藏名次，下一局清除旧提示', async ({page}) => {
    const app = await fixture(page)
    await app.evaluate(f => f.match(false))
    await expect(page.locator('.sr-indicator.sr-left')).toBeHidden()
    await app.evaluate(f => f.match(true))
    await expect(page.locator('.sr-indicator.sr-left')).toHaveText('左攻 · 跟速')
    await app.evaluate(f => f.race(true))
    await expect(page.locator('.sr-stars .sr-lit')).toHaveCount(3)
    await expect(page.locator('.sr-pursuit')).toHaveText('追捕中 2/3 · 右后 11 m')
    await expect(page.locator('.sr-arrest')).toContainText('99%')
    await expect(page.locator('.sr-item')).toContainText('×5')
    await expect(page.locator('.sr-indicator.sr-left')).toHaveText('左侧来袭')
    await expect(page.locator('.sr-indicator.sr-right')).toHaveText('右侧警摩来袭')
    await expect(page.locator('.sr-pass')).toHaveText('惊险超车')
    for (const [width, height] of [[480,320],[568,320],[667,320],[740,360],[956,440],[1024,768]]) {
      await page.setViewportSize({width,height})
      await separated(page, ['.sr-position','.sr-condition','.sr-pursuit','.sr-indicator.sr-right',
        '.sr-indicator.sr-left','.sr-speed','.sr-item','.sr-pass','.sr-notice','.ride-controls__toggle',
        '.ride-controls__cluster','.ride-controls__steer'])
    }
    await app.evaluate(f => f.finish('finish'))
    for (const [width, height] of [[1024,768],[844,390],[740,360],[640,300],[480,320]]) {
      await page.setViewportSize({width,height})
      await separated(page, ['.sr-brand','.sr-result','.sr-retirements'])
    }
    for (const reason of ['broken','arrested'] as const) {
      await app.evaluate((f, reason) => f.finish(reason), reason)
      await expect(page.locator('.sr-place')).toBeHidden()
      await expect(page.locator('.sr-time')).toBeHidden()
      await expect(page.locator('[data-label=reason]')).toHaveText(reason === 'broken' ? '车辆损坏' : '被捕')
      await expect(page.locator('[data-label=distance]')).toHaveText('7.23 KM')
      await separated(page, ['.sr-brand','.sr-result','.sr-retirements'])
    }
    await app.evaluate(f => f.race(false))
    for (const key of ['.sr-item','.sr-arrest','.sr-pursuit','.sr-notice','.sr-pass']) {
      await expect(page.locator(key)).toBeHidden()
    }
  })
})
