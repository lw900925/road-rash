import {appendFile} from 'node:fs/promises'
import {setTimeout as wait} from 'node:timers/promises'
import {expect, test, type Page} from '@playwright/test'
import {stats} from '../src/app/metrics'
import {cornerGrip} from '../src/core/physics'
import type {RoadSample} from '../src/core/types'

const landscape={width:844,height:390}
// 长测每秒读取约 20 次快照，关闭逐次追踪，避免测试进程一直保留操作记录。
test.use({viewport:landscape,hasTouch:true,isMobile:true,deviceScaleFactor:1.5,trace:'off'})

function read(page:Page){
  return page.evaluate(()=>{
    const probe=window.__moto as typeof window.__moto & {
      ahead:RoadSample;future:RoadSample[];caps:number;dropped:number
      render:{blocks:number;geometries:number;textures:number}
      audio:{short:number;sirens:number;peakShort:number;peakSirens:number}
      music:{state:string;current:string|null;time:number}
    }
    const {state:s,paused,render,audio,music,ahead,future,events,caps,dropped}=probe
    const {time,step,config,phase,result,score,endless}=s
    const p=s.riders[0]
    return {time,step,config,phase,result,score,endless,paused,render,audio,music,caps,dropped,p,ahead,future,
      obstacle:s.traffic.filter(c=>c.s>p.s&&c.s-p.s<(c.speed<0?250:145))
        .sort((a,b)=>(a.s-p.s)/Math.max(1,p.speed-a.speed)-(b.s-p.s)/Math.max(1,p.speed-b.speed))[0],
      traffic:s.traffic.length,police:s.police.length,supplies:s.supplies.length,nitro:s.nitroSupplies.length,
      repairs:s.repairs,stars:s.pursuit.stars,
      repair:events.filter(e=>e.source===0&&e.type==='repairPickup').at(-1),
      finish:s.sprintStarted||events.some(e=>e.type==='finish'||e.type==='sprint')}
  })
}

// 每次读取后清空数组。记录浏览器帧间隔、按键到下一次帧回调的时间，均不含屏幕扫描延迟。
function watchFrames(page:Page){
  return page.evaluateHandle(()=>{
    let last=0, key=0, active=true
    let frames:number[]=[],inputs:number[]=[]
    addEventListener('keydown',e=>{
      if(active&&!e.repeat&&/^Key[ADSJK]$/.test(e.code))key||=e.timeStamp
    })
    function tick(now:number){
      if(active){
        if(last)frames.push(now-last)
        if(key)inputs.push(performance.now()-key)
        last=now
        key=0
      }
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    return {
      enable(value:boolean){active=value;last=key=0},
      take(){
        const heap=(performance as Performance & {memory?:{usedJSHeapSize:number}}).memory?.usedJSHeapSize
        const sample={frames,inputs,heap:heap??null}
        frames=[];inputs=[]
        return sample
      }
    }
  })
}

test('无尽乱斗按正常时钟驾驶，按分钟记录资源、得分与暂停恢复',async({page,browser},info)=>{
  test.skip(process.env.ENDLESS_REAL!=='1','设置 ENDLESS_REAL=1 运行无尽实赛，默认 30 分钟')
  const seekCrash=process.env.ENDLESS_CRASH==='1'
  const seconds=Number(process.env.ENDLESS_SECONDS??1800)
  if(!Number.isFinite(seconds)||seconds<=0)throw Error('ENDLESS_SECONDS 必须是正数')
  test.setTimeout(120_000+Math.ceil(seconds*2000))
  const errors:string[]=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  const output=info.outputPath('endless.jsonl')
  async function record(kind:string,data:object){
    const line=JSON.stringify({kind,...data})
    console.log(line)
    await appendFile(output,line+'\n')
  }
  await page.goto('/')
  await page.locator('[data-mode=endless]').tap()
  await page.locator('[data-difficulty=casual]').tap()
  await page.locator('.sr-home [data-open=tracks]').tap()
  const panel=page.locator('.sr-select')
  await panel.locator('[data-track=sunset]').tap()
  await panel.locator('[data-open=garage]').tap()
  await panel.locator('[data-bike=storm]').tap()
  await panel.locator('.sr-accept').tap()

  // 手动指定时只替换发车的那一个随机种子。其他随机调用、比赛输入和时钟照常。
  const seed=process.env.ENDLESS_SEED===undefined ? undefined : Number(process.env.ENDLESS_SEED)
  if(seed!==undefined){
    if(!Number.isInteger(seed)||seed<0||seed>0xffffffff)throw Error('ENDLESS_SEED 需要无符号 32 位整数')
    await page.evaluate(value=>{
      const original=crypto.getRandomValues.bind(crypto)
      Object.defineProperty(crypto,'getRandomValues',{configurable:true,value:(a:ArrayBufferView<ArrayBuffer>)=>{
        if(!(a instanceof Uint32Array)||a.length!==1)return original(a)
        Reflect.deleteProperty(crypto,'getRandomValues')
        a[0]=value
        return a
      }})
    },seed)
  }
  await page.getByRole('button',{name:'开始比赛'}).tap()
  const {config}=await read(page)
  expect(config).toMatchObject({mode:'endless',track:'sunset',bike:'storm',difficulty:'casual'})
  if(seed!==undefined)expect(config.seed).toBe(seed)
  await record('发车',{config,seconds,browser:browser.version(),viewport:landscape,fixedSeed:seed!==undefined,seekCrash})
  await page.waitForFunction(()=>window.__moto.state.phase==='racing')
  const monitor=await watchFrames(page)
  const held=new Set<string>()
  async function key(k:string,down:boolean){
    if(held.has(k)===down)return
    if(down){await page.keyboard.down(k);held.add(k)}
    else{await page.keyboard.up(k);held.delete(k)}
  }
  async function release(){for(const k of [...held])await key(k,false)}

  const pauses=new Set<string>()
  let next=0,lastRepair=-1,nextAction=0,distance=0,points=0
  for(;;){
    const s=await read(page)
    const {p,phase,score,endless,time,result,ahead,future,repair}=s
    if(s.paused)throw Error('测试外触发暂停，游戏秒数 '+time)
    if(!endless||s.finish||endless.distance<distance||score<points||!Number.isFinite(endless.distance+score))
      throw Error('无尽里程、计分或冲刺状态异常 '+JSON.stringify({time,score,endless,finish:s.finish}))
    distance=endless.distance;points=score
    if(repair&&repair.step!==lastRepair){
      lastRepair=repair.step
      await record('维修',{time,step:repair.step,meters:p.s,gain:repair.value,durability:p.durability})
    }
    if(time>=next||time>=seconds||result){
      const {frames,inputs,heap}=await monitor.evaluate(m=>m.take())
      await record('采样',{time,step:s.step,meters:p.s,distance,zone:ahead.zone,score,combo:endless.combo,bestCombo:endless.bestCombo,
        durability:p.durability,crashes:p.crashes,knockdowns:p.knockdowns,nearMisses:p.nearMisses,
        traffic:s.traffic,police:s.police,stars:s.stars,supplies:s.supplies,nitro:s.nitro,repairs:s.repairs.length,
        rafMs:stats(frames),keyToFrameMs:stats(inputs),heap,caps:s.caps,droppedMs:s.dropped,render:s.render,audio:s.audio,music:s.music})
      expect(s.render.blocks).toBeLessThanOrEqual(6)
      expect(s.audio.peakShort).toBeLessThanOrEqual(10)
      expect(s.audio.peakSirens).toBeLessThanOrEqual(2)
      next=next===0?5:next===5?60:next+60
    }
    if(result||time>=seconds){
      await release()
      const unobserved=['行驶','连击','事故'].filter(kind=>!pauses.has(kind))
      await record('结束',{time,distance,score,pauses:[...pauses],unobserved,result,errors})
      await page.screenshot({path:info.outputPath('endless-end.png')})
      expect(result,'达到目标时长前比赛已经结束').toBeNull()
      expect(time).toBeGreaterThanOrEqual(seconds)
      expect(distance).toBeGreaterThan(seconds>=1800?28_000:0)
      if(seconds>=1800){
        expect(pauses.has('行驶')).toBe(true)
        if(endless.bestCombo>=2)expect(pauses.has('连击')).toBe(true)
        if(seekCrash||p.crashes)expect(pauses.has('事故')).toBe(true)
      }
      expect(errors).toEqual([])
      break
    }
    const reason=p.recovery?'事故':endless.combo>=2?'连击':time>2?'行驶':''
    if(reason&&!pauses.has(reason)){
      await monitor.evaluate(m=>m.enable(false))
      await page.keyboard.press('p')
      await release()
      const frozen=await read(page)
      expect(frozen.paused).toBe(true)
      if(reason==='行驶'){
        await page.setViewportSize({width:390,height:844})
        await page.setViewportSize(landscape)
      }
      await page.evaluate(()=>{window.dispatchEvent(new Event('blur'));window.dispatchEvent(new Event('focus'))})
      await wait(600)
      const after=await read(page)
      expect(after.paused).toBe(true)
      expect(after.step).toBe(frozen.step)
      expect(after.endless).toEqual(frozen.endless)
      expect(after.p).toEqual(frozen.p)
      expect(after.score).toBe(frozen.score)
      expect(after.time).toBe(frozen.time)
      await page.screenshot({path:info.outputPath('endless-pause-'+reason+'.png')})
      await page.getByRole('button',{name:'恢复',exact:true}).tap()
      await page.waitForFunction(step=>!window.__moto.paused&&window.__moto.state.step>step,frozen.step)
      await monitor.evaluate(m=>m.enable(true))
      const actual=frozen.p.recovery?'事故':(frozen.endless?.combo??0)>=2?'连击':'行驶'
      pauses.add(actual)
      await record('暂停恢复',{reason:actual,step:frozen.step,time:frozen.time,score:frozen.score,
        combo:frozen.endless?.combo,phase:frozen.p.recovery?.phase,audio:after.audio})
      continue
    }
    if(phase==='racing'&&!p.recovery){
      const wrench=s.repairs.find(r=>r.s>p.s&&r.s-p.s<160)
      // 可选的事故回归只改变驾驶目标。避开维修区，发生第一次摔车后立即恢复正常驾驶。
      const obstacle=seekCrash&&!p.crashes&&p.s>1800&&p.durability>55&&s.obstacle
      const aim=wrench?wrench.d*Math.min(1,(160-(wrench.s-p.s))/75):obstacle?obstacle.d:0
      const v=p.speed
      const turn=ahead.curvature*v*v/cornerGrip(p.bike,ahead.grip)+.32*(aim-p.d)-p.yaw*2.7-p.steer*.27
      const cap=Math.min(...[ahead,...future].map(r=>Math.sqrt(
        .82*cornerGrip(p.bike,r.grip)/Math.max(.0001,Math.abs(r.curvature))+
        Math.max(0,r.s-p.s-15)*18*(r.grip??1))))
      await key('a',turn<-.14)
      await key('d',turn>.14)
      await key('s',v>cap+.5)
      if(time>=nextAction&&(p.targets.left!==null||p.targets.right!==null)){
        await page.keyboard.press(p.targets.left!==null?'j':'k')
        nextAction=time+.37
      }
    }else await release()
    await wait(40)
  }
})
