import {test,expect} from '@playwright/test'
import type {Snapshot} from '../src/core/types'
import {driver, type Strategy} from '../tests/fixtures/drive'

/** 只从开发页读取快照，逐次发送真实按键。比赛的随机种子、模拟时钟和状态完全由游戏决定。 */
for(const scenario of ['damage','stop'] as const){
  const title=scenario==='damage'?'连续事故、恢复与损坏退赛':'三星追捕、施压暂停和被捕退赛'
  test(title,async({page},info)=>{
    test.skip(process.env.STRESS!=='1','设置 STRESS=1 运行正常时间的两局退赛测试')
    test.setTimeout(320_000)
    const errors:string[]=[]
    page.on('pageerror',e=>errors.push(e.message))
    const photo=(name:string)=>page.screenshot({path:info.outputPath(name+'.png')})
    const held=new Set<string>()
    async function key(k:string,down:boolean){
      if(down===held.has(k))return
      if(down){await page.keyboard.down(k);held.add(k)}
      else{await page.keyboard.up(k);held.delete(k)}
    }
    function controls(strategy:Strategy){
      const drive=driver(strategy)
      return async (s:Snapshot)=>{
        const f=drive(s)
        await key('w',!!f.throttle)
        await key('s',!!f.brake)
        await key('a',f.steer<0)
        await key('d',f.steer>0)
      }
    }
    const fast=controls('sprint'),drive=controls(scenario)
    const read=()=>page.evaluate(()=>window.__moto.state)
    await page.goto('/')
    await page.getByRole('button',{name:'开始比赛'}).click()
    await page.keyboard.down('w')
    held.add('w')
    let kickingUntil=0
    let pressure=false, chase=false, braking=false, crash=false, item=false
    for(;;){
      const s=await read(), p=s.riders[0]
      if(s.result){
        const reports=await page.evaluate(()=>(window.__moto as unknown as {reports:unknown[]}).reports)
        console.log('退赛记录',JSON.stringify(reports))
        await photo(scenario)
        expect(s.result.reason).toBe(scenario==='stop'?'arrested':'broken')
        expect(s.result.rank).toBeNull()
        const profile=await page.evaluate(()=>JSON.parse(localStorage.getItem('moto.profile')!))
        expect(profile).toMatchObject({count:1,best:[],recent:[{mode:'race',reason:s.result.reason,rank:null}]})
        await expect(page.getByText(scenario==='stop'?'被捕':'车辆损坏',{exact:true}).first()).toBeVisible()
        break
      }
      if(s.time>255)throw Error('未出现预期退赛，最后位置 '+p.s)
      if(scenario==='stop'){
        if(s.police.length===3 && s.pursuit.stars===3 && !p.recovery){
          if(!chase)await photo('chase')
          chase=true
          if(s.police.some(c=>Math.abs(c.s-p.s)<15))braking=true
        }
        if(braking){
          await key('j',false)
          await key('k',false)
          await drive(s)
        }else{
          await fast(s)
          if(s.time>=kickingUntil || p.recovery || s.pursuit.stars===3){
            await key('j',false)
            await key('k',false)
            if(!p.recovery && s.pursuit.stars<3 && (p.targets.left!==null || p.targets.right!==null)){
              await key(p.targets.left!==null?'j':'k',true)
              kickingUntil=s.time+1.45
            }
          }
        }
        if(s.pursuit.arrest>.25&&!pressure){
          await page.keyboard.press('p')
          const paused=await read()
          expect(paused.pursuit.arrest).toBeGreaterThan(0)
          await page.waitForTimeout(650)
          expect((await read()).pursuit).toEqual(paused.pursuit)
          await page.getByRole('button',{name:'恢复'}).click()
          // 暂停会清空输入，松开旧按键后再制动。
          for(const k of [...held])await key(k,false)
          await key('s',true)
          await photo('pressure')
          pressure=true
        }
        if(!item&&s.supplies.some(v=>v.s-p.s>18&&v.s-p.s<33)){
          await photo('supplies')
          item=true
        }
      }else{
        if(p.recovery?.phase==='run'&&!crash){crash=true;await photo('return')}
        await drive(s)
      }
      await page.waitForTimeout(42)
    }
    if(scenario==='stop')expect(chase&&pressure).toBe(true)
    else expect(crash).toBe(true)
    for(const k of [...held])await key(k,false)
    await page.getByRole('button',{name:'再来一局'}).click()
    const next=await read()
    expect(next.pursuit.stars).toBe(0)
    expect(next.police).toHaveLength(0)
    expect(next.riders[0]).toMatchObject({item:null,uses:0,durability:100,knockdowns:0,nearMisses:0})
    expect(errors).toEqual([])
  })
}

test.describe('触屏驾驶',()=>{
  test.use({isMobile:true,hasTouch:true,viewport:{width:740,height:360},deviceScaleFactor:2})
  test('自动油门接近车流，完全通过只提示惊险超车，氮气来自路面补给',async({page},info)=>{
    test.skip(process.env.STRESS!=='1','设置 STRESS=1 运行正常时间的近距通过测试')
    test.setTimeout(150_000)
    const steer=driver('pass')
    await page.goto('/')
    await page.getByRole('button',{name:'开始比赛'}).tap()
    let last=0, total=50, after=-1
    for(;;){
      const {state:s,events}=await page.evaluate(()=>window.__moto)
      const player=s.riders[0]
      for(const e of events) {
        if(e.step<=after || e.source!==0 || e.type!=='nitroPickup')continue
        total+=e.value??0
      }
      after=s.step
      if(player.nearMisses){
        const passes=events.filter(e=>e.type==='nearMiss'&&e.source===0)
        expect(passes).toHaveLength(1)
        expect(passes[0].value).toBeUndefined()
        expect(player.nitro).toBe(total)
        await expect(page.locator('.sr-pass')).toContainText('惊险超车')
        await page.screenshot({path:info.outputPath('near.png')})
        console.log('触屏近距通过',JSON.stringify({seed:s.config.seed,distance:player.s,time:s.time,pass:passes[0]}))
        break
      }
      if(s.result || s.time>120)throw Error('没有进入近距通过范围')
      // 使用手机自动油门和屏幕左右方向键。每次换向先释放旧触点。
      const dir=steer(s).steer
      if(last!==dir){
        if(last)await page.mouse.up()
        if(dir){
          const button=page.getByRole('button',{name:dir<0?'左转':'右转'})
          const b=(await button.boundingBox())!
          await page.mouse.move(b.x+b.width/2,b.y+b.height/2)
          await page.mouse.down()
        }
        last=dir
      }
      await page.waitForTimeout(38)
    }
    if(last)await page.mouse.up()
  })
})
