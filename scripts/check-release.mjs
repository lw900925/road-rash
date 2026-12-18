// 只提供 dist/。不读取调试快照，用菜单、播放器的实际进度和存档验证正式构建。
import {strict as assert} from 'node:assert'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {chromium} from '@playwright/test'
import {serveAssets} from './serve-assets.mjs'

const server=createServer(serveAssets('dist'))
server.listen(0,'127.0.0.1')
await once(server,'listening')
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
try {
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  const errors=[],responses=[],samples=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('response',r=>{
    if(r.status()>=400)errors.push(r.url())
    if(r.headers()['content-type']?.startsWith('audio/'))responses.push(r.status())
  })
  await page.addInitScript(()=>{
    const players=new Set(),contexts=new Set()
    window.Audio=class extends Audio {
      constructor(...args){super(...args);players.add(this)}
    }
    window.AudioContext=class extends AudioContext {
      constructor(...args){
        super(...args)
        contexts.add(this)
        this.addEventListener('statechange',()=>{if(this.state==='closed')contexts.delete(this)})
      }
    }
    window.playing=()=>[...players].filter(el=>el.src&&!el.paused)
    window.openContexts=()=>contexts.size
  })
  const devtools=await page.context().newCDPSession(page)
  await devtools.send('Performance.enable')
  const click=name=>page.getByRole('button',{name,exact:true}).click()
  const playing=name=>page.waitForFunction(file=>{
    const current=window.playing()
    return current.length===1&&current[0].src.includes('/'+file+'-')&&
      current[0].readyState>=2&&!current[0].seeking&&current[0].currentTime>.12
  },name,{timeout:12000})
  await page.goto('http://127.0.0.1:'+server.address().port+'/')
  await page.locator('.sr-home .sr-primary').waitFor()
  assert.match(await page.title(),/^亡命车手/)
  assert.equal(await page.evaluate(()=>'__moto' in window),false)
  assert.deepEqual(responses,[])
  const tracks=['sunset','neon','highland','snow']
  const fleet=['flame','storm','shadow','eagle','aurora']
  const rotations=['super-wreck-roadway','xenon-phoenix','construction','boss-battle-9-opening']
  for(let i=0;i<10;i++){
    const track=tracks[i%4],bike=fleet[i%5],quality=['高画质','均衡','轻量'][i%3]
    await click(i%2?'无尽乱斗':'经典竞速')
    await click('设置')
    await click('画面')
    await click(quality)
    await click('关闭设置')
    await click('选择赛道')
    await page.locator('.sr-select [data-track='+track+']').click()
    await page.locator('.sr-select [data-open=garage]').click()
    await page.locator('.sr-select [data-bike='+bike+']').click()
    await playing('gearhead')
    await click('确认选择')
    await click('开始比赛')
    await playing(track)
    await page.waitForFunction(()=>window.openContexts()===2)
    if(i<4){
      // 仅将媒体进度移到收尾处，赛车仍按正常时钟行驶。
      await page.evaluate(t=>{window.playing()[0].currentTime=t},[178.7,178.8,167.8,107.99][i])
      await playing(rotations[i])
    }
    await click('暂停')
    await page.waitForFunction(()=>window.playing().length===0)
    await click('放弃比赛')
    await click('确认放弃')
    await playing('gearhead')
    await page.waitForFunction(()=>window.openContexts()===1)
    await devtools.send('HeapProfiler.collectGarbage')
    const {metrics}=await devtools.send('Performance.getMetrics')
    const listeners=metrics.find(m=>m.name==='JSEventListeners').value
    const {count,settings}=await page.evaluate(()=>JSON.parse(localStorage.getItem('moto.profile')))
    assert.equal(count,0)
    assert.equal(settings.track,track)
    assert.equal(settings.bike,bike)
    assert.equal(settings.mode,i%2?'endless':'race')
    assert.equal(settings.quality,['full','balanced','light'][i%3])
    samples.push(listeners)
    console.log(i+1,track,bike,quality,settings.mode,listeners)
  }
  assert.ok(Math.max(...samples)-Math.min(...samples)<=2,'多次重开后监听器数量有异常波动')
  assert.ok(responses.includes(206),'音乐未按字节范围播放')
  assert.deepEqual(errors,[])
  console.log('十次重开与四图换曲通过，媒体响应数',responses.length)
}finally{
  await browser.close()
  server.close()
}
