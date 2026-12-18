import {expect, test} from '@playwright/test'
import {cornerGrip} from '../src/core/physics'
import type {RaceEvent, RoadSample} from '../src/core/types'
import type {Profile} from '../src/platform/profile'

// 正常的浏览器时钟与驾驶输入。仅固定发车种子，逐次收集只读事件以独立复算成绩。
test.use({trace:'off', viewport:{width:1280,height:720}})
for(const scenario of ['arrested','broken','temporary'] as const){
  const temporary=scenario==='temporary'
  const reason=temporary?'broken':scenario
  const arrest=reason==='arrested', label=arrest?'被捕':'车辆损坏'
  test('无尽实赛'+label+(temporary?'遇写入失败':'')+'、复算、重开与历史纪录',async({page},info)=>{
    test.skip(process.env.ENDLESS_RESULTS!=='1','设置 ENDLESS_RESULTS=1 跑无尽两种终局')
    test.setTimeout(330_000)
    const errors:string[]=[]
    page.on('pageerror',e=>errors.push(e.message))
    const photo=(name:string)=>page.screenshot({path:info.outputPath(name+'.png')})
    const button=(name:string)=>page.getByRole('button',{name,exact:true})
    const profile=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('moto.profile')!) as Profile)
    const held=new Set<string>()
    async function key(k:string,down:boolean){
      if(down===held.has(k))return
      if(down){await page.keyboard.down(k);held.add(k)}
      else{await page.keyboard.up(k);held.delete(k)}
    }
    const release=async()=>{for(const k of [...held])await key(k,false)}
    if(temporary)await page.addInitScript(()=>{
      const write=Storage.prototype.setItem
      Storage.prototype.setItem=function(key,value){
        // 允许赛前设置落盘，只在写本局正式成绩时模拟配额耗尽。
        if(key==='moto.profile'&&JSON.parse(value).count)throw new DOMException('空间不足','QuotaExceededError')
        return write.call(this,key,value)
      }
    })
    await page.goto('/')
    await button('无尽乱斗').click()
    await button(arrest?'标准':'挑战').click()
    await button('选择机车').click()
    await page.locator(arrest?'[data-bike=flame]':'[data-bike=shadow]').click()
    await page.locator('.sr-accept').click()
    await page.evaluate(()=>{
      const original=crypto.getRandomValues.bind(crypto)
      Object.defineProperty(crypto,'getRandomValues',{configurable:true,value:(a:ArrayBufferView<ArrayBuffer>)=>{
        if(!(a instanceof Uint32Array)||a.length!==1)return original(a)
        Reflect.deleteProperty(crypto,'getRandomValues')
        a[0]=4219
        return a
      }})
    })
    await button('开始比赛').click()
    await page.waitForFunction(()=>window.__moto.state.phase==='racing')
    let braking=false, nextKick=0, next=0, paused=false, lastStep=-1
    let waitingSince=0, brakeAfter=0
    const ledger:RaceEvent[]=[]
    for(;;){
      const {state:s,events,ahead}=await page.evaluate(()=>window.__moto as typeof window.__moto & {ahead:RoadSample})
      const p=s.riders[0]
      for(const e of events)if(e.step>lastStep&&e.source===0&&
        ['nearMiss','knockdown','crash','arrested','broken'].includes(e.type))ledger.push(e)
      lastStep=s.step
      if(s.result){
        const r=s.result
        await release()
        const locked=await profile()
        await page.waitForFunction(()=>(window.__moto.render as unknown as {cinematicTime:number}).cinematicTime>1)
        expect(await page.evaluate(()=>(window.__moto.render as unknown as {cinematicShot:string}).cinematicShot)).toBe(arrest?'arrest':'slide')
        expect(await profile()).toEqual(locked)
        expect(await page.evaluate(()=>window.__moto.state.result)).toEqual(r)
        await photo(scenario)
        let points=Math.floor(r.distance/100)*10, combo=0, best=0, previous=-Infinity
        for(const e of ledger){
          if(e.type==='crash'){combo=0; continue}
          if(e.type!=='nearMiss'&&e.type!=='knockdown')continue
          const t=e.step+e.at
          combo=t-previous<=300+1e-7?combo+1:1
          previous=t
          best=Math.max(best,combo)
          const base=e.type==='nearMiss'?20:(e.target??0)>=100?80:50
          points+=Math.floor(base*Math.min(2,1+(combo-1)/4))
        }
        console.log('无尽结算',JSON.stringify({config:s.config,result:r,ledger,points,best,paused,temporary}))
        expect(s.config.seed).toBe(4219)
        expect(ledger.at(-1)?.type).toBe(reason)
        expect(r).toMatchObject({reason,rank:null,score:points,bestCombo:best})
        expect(r.distance).toBe(s.endless!.distance)
        await expect(page.locator('[data-label=reason]')).toHaveText(label)
        await expect(page.locator('[data-label=total]')).toHaveText(String(points))
        await expect(page.locator('.sr-place')).toBeHidden()
        await expect(page.locator('[data-label=improvements]')).toContainText('最高分')
        const stored=await profile()
        if(temporary){
          await expect(page.locator('.sr-storage')).toContainText('本次成绩仅在当前页面保留')
          expect(stored).toMatchObject({count:0,recent:[],best:[]})
        }else{
          expect(stored.count).toBe(1)
          expect(stored.recent[0]).toMatchObject({mode:'endless',reason,rank:null,score:points,distance:r.distance,bestCombo:best})
          expect(stored.best).toEqual([{mode:'endless',version:s.config.version,track:'sunset',
            difficulty:s.config.difficulty,score:points,distance:r.distance,combo:best}])
        }
        expect(await page.evaluate(()=>sessionStorage.getItem('moto.active'))).toBeNull()
        await button('再来一局').click()
        const fresh=await page.evaluate(()=>window.__moto.state)
        expect(fresh.config.seed).not.toBe(s.config.seed)
        expect(fresh).toMatchObject({config:{mode:'endless',bike:p.bike},score:0,endless:{combo:0,distance:0},police:[],result:null})
        await page.keyboard.press('p')
        await button('放弃比赛').click()
        await button('确认放弃').click()
        if(!temporary)await page.reload()
        await button('个人纪录').click()
        await expect(page.locator('.rp-records tbody td').first()).toHaveText(String(points))
        await button('最近比赛').click()
        await expect(page.locator('.rp-records article')).toHaveCount(1)
        await expect(page.locator('.rp-records article')).toContainText(label)
        await expect(page.locator('.rp-records article')).toContainText(points+' 分')
        await photo('history')
        if(temporary){
          await expect(page.locator('.rp-status')).toContainText('本次成绩仅在当前页面保留')
          await page.reload()
          await button('个人纪录').click()
          await expect(page.locator('.rp-empty')).toBeVisible()
        }
        expect((await profile()).recent).toEqual(stored.recent)
        expect((await profile()).count).toBe(temporary?0:1)
        expect(errors).toEqual([])
        break
      }
      if(s.time>=next){
        console.log('驾驶',JSON.stringify({time:s.time,distance:p.s,durability:p.durability,stars:s.pursuit.stars,score:s.score}))
        next+=20
      }
      if(s.time>265)throw Error('没有得到预期终局 '+label)
      if(p.recovery){
        await release()
        if(!paused){
          await page.keyboard.press('p')
          const frozen=await page.evaluate(()=>window.__moto.state)
          await page.waitForTimeout(550)
          expect(await page.evaluate(()=>window.__moto.state)).toEqual(frozen)
          await photo('crash-pause')
          await button('恢复').click()
          paused=true
        }
      }else{
        if(arrest&&s.time>=brakeAfter&&s.police.some(c=>c.duty==='pursuit'&&Math.abs(c.s-p.s)<14))braking=true
        // 有时警摩错过停车点，所在路段又不允许增援驶入。重新驶入下一段后再刹车。
        if(braking&&p.speed<1&&!s.pursuit.arrest){
          waitingSince||=s.time
          if(s.time-waitingSince>8){
            console.log('停车未进入施压，继续驾驶',p.s,s.police.map(c=>[c.duty,c.s-p.s,c.d-p.d]))
            braking=false
            brakeAfter=s.time+6
          }
        }else waitingSince=0
        if(!s.pursuit.stars)braking=false
        const obstacle=!arrest&&s.traffic.filter(c=>c.s>p.s&&c.s-p.s<(c.speed<0?230:135))
          .sort((a,b)=>(a.s-p.s)/Math.max(1,p.speed-a.speed)-(b.s-p.s)/Math.max(1,p.speed-b.speed))[0]
        const target=obstacle?obstacle.d:0
        const turn=ahead.curvature*p.speed*p.speed/cornerGrip(p.bike,ahead.grip)+.33*(target-p.d)-p.yaw*2.7-p.steer*.32
        await key('w',!braking)
        await key('s',braking)
        await key('a',turn<-.15)
        await key('d',turn>.15)
        if(arrest&&(braking||s.time>=nextKick)){
          await key('j',false)
          await key('k',false)
          if(!braking&&(p.targets.left!==null||p.targets.right!==null)){
            await key(p.targets.left!==null?'j':'k',true)
            nextKick=s.time+1.45
          }
        }
      }
      await page.waitForTimeout(42)
    }
  })
}
