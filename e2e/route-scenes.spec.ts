import {expect,test} from '@playwright/test'
import type {TrackId,Course} from '../src/core/types'

/** 独立画布取景。只用于比较路面、预告与滚动资源，不能当作实赛成绩。 */
for(const quality of ['light','full'] as const)test.describe(quality,()=>{
  test.use({hasTouch:quality==='light',isMobile:quality==='light',viewport:{width:1024,height:480},deviceScaleFactor:1})
  test('主题地标与 28 公里沿线分块回收',async({page},info)=>{
    test.skip(!process.env.ROUTE_IMAGES,'设置 ROUTE_IMAGES=1 生成取景和分块记录')
    test.setTimeout(180_000)
    const errors:string[]=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    await page.goto('/e2e/route-preview.html')
    const view=await page.evaluateHandle(async()=>{
      const load=(path:string)=>import('/src/'+path)
      await load('base.css')
      const {createStage}:typeof import('../src/app/scene')=await load('app/scene.ts')
      const {createRoad}:typeof import('../src/core/road')=await load('core/road/index.ts')
      const {configFor,initialRace}:typeof import('../src/config/race')=await load('config/race.ts')
      const {tracks}:typeof import('../src/config/catalog')=await load('config/catalog.ts')
      const {createHud}:typeof import('../src/ui/race')=await load('ui/race/index.ts')
      const hud=createHud(document.querySelector('#ui') as HTMLElement,{start(){},home(){}})
      let road=createRoad(), s=initialRace(1,configFor(42))
      const stage=createStage(document.querySelector('canvas')!,road)
      const mobile=matchMedia('(pointer:coarse)').matches
      return {
        prepare(track:TrackId,course:Course){
          const choice={track,course,bike:tracks[track].recommend}
          road=createRoad(choice)
          stage.preview(road,choice,'home',0)
          s=initialRace(s.raceId+1,configFor(42,'standard',true,choice))
          s.riders.length=5
          for(const r of s.riders)r.rank=s.riders.length-r.id
          s.phase='racing'
          s.repairs=road.repairs!.map(point=>({...point,claimed:[]}))
        },
        sample(m:number){
          s.time=10+m/46
          s.step=Math.round(s.time*60)
          for(const r of s.riders){
            r.s=m+5*r.id
            r.d=[0,-2,1.5,4,-4][r.id]
            r.speed=46
            r.wheelDistance=m
          }
          stage.draw(s,[],1/60)
          hud.update(s,mobile)
          return stage.info()
        },
        close(){hud.dispose();stage.dispose();return stage.info()}
      }
    })
    for(const [track,course,positions] of [
      ['sunset','long',[11628,13284,13870,15576,19925]],
      ['neon','quick',[0,1417,3550,5280,7717]],
      ['highland','long',[1030,6700,17640,17758,21850]],
      ['snow','long',[110,6400,9305,13590,18640,19360,20200,27930]]
    ] as const){
      await view.evaluate((scene,[track,course])=>scene.prepare(track,course),[track,course] as const)
      for(const m of positions){
        const data=await view.evaluate((scene,s)=>scene.sample(s),m)
        expect(data.quality).toBe(quality)
        await page.screenshot({path:info.outputPath(quality+'-'+track+'-'+m+'.png')})
      }
    }
    const values=await view.evaluate(async scene=>{
      const rows=[]
      for(let s=0;s<28000;s+=120){
        rows.push(scene.sample(s))
        if(s%1200===0)await new Promise(requestAnimationFrame)
      }
      rows.push(scene.sample(28000))
      return rows
    })
    const disposed=await view.evaluate(scene=>scene.close())
    const range=(key:'triangles'|'textures'|'geometries'|'blocks'|'calls')=>{
      const a=values.map(v=>v[key])
      return [Math.min(...a),Math.max(...a)]
    }
    console.log('分块数据',JSON.stringify({quality,frames:values.length,blocks:range('blocks'),geometries:range('geometries'),
      textures:range('textures'),calls:range('calls'),triangles:range('triangles'),disposed}))
    const count=quality==='light'?5:6
    expect(range('blocks')).toEqual([count,count])
    expect(range('geometries')[1]-range('geometries')[0]).toBeLessThanOrEqual(6)
    expect(disposed.geometries).toBe(0)
    expect(disposed.textures).toBe(0)
    expect(errors).toEqual([])
  })
})
