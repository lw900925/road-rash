import { expect, it, vi } from 'vitest'
import { configFor, endlessConfig } from '../src/config/race'
import type { Result } from '../src/core/types'
import { defaults } from '../src/platform/profile'
import { createProfileStore } from '../src/platform/storage'

function memory(initial:string|null=null) {
  const values=new Map<string,string>()
  if(initial!==null)values.set('moto.profile',initial)
  return {
    getItem:(key:string)=>values.get(key)??null,
    setItem:(key:string,value:string)=>{values.set(key,value)},
    saved:()=>values.get('moto.profile')
  }
}
const race=configFor(42)
const endless=endlessConfig(42)
function result(patch:Partial<Result>={}):Result {
  return Object.freeze({raceId:1,reason:'finish',rank:4,time:186.8,distance:8000,maxSpeed:62,crashes:1,
    hits:8,knockdowns:3,nearMisses:1,maxStars:2,bestCombo:4,policeKnockdowns:1,retirements:[],...patch})
}
const loss=result({reason:'broken',rank:null,time:11.5,distance:300,score:112,bestCombo:2})

it('从空白浏览器启动，部分设置合并后重载，外部修改读出的副本不会改变存档',()=>{
  const db=memory(),store=createProfileStore(db)
  expect(store.temporary).toBe(false)
  expect(store.read()).toEqual({settings:defaults,recent:[],best:[],count:0,distance:0})
  expect(db.saved()).toBeUndefined()
  store.preferences({mode:'endless',track:'snow',course:'long',bike:'eagle',difficulty:'casual',steering:'stick'})
  const status=store.preferences({automatic:false,volume:0,muted:true,size:120,opacity:35,
    quality:'balanced',music:false,effects:true,dynamicFov:false,shake:false,lowFlash:true,seenHelp:true})
  expect(status).toEqual({temporary:false,improvements:[]})
  const copy=store.read()
  copy.settings.track='neon'
  expect(store.read().settings.track).toBe('snow')
  expect(JSON.parse(db.saved()!).version).toBe(1)
  expect(createProfileStore(db).read().settings).toEqual({mode:'endless',track:'snow',course:'long',bike:'eagle',
    difficulty:'casual',steering:'stick',automatic:false,volume:0,muted:true,size:120,opacity:35,
    quality:'balanced',music:false,effects:true,dynamicFov:false,shake:false,lowFlash:true,seenHelp:true})
})

it('竞速的最佳用时、名次独立更新，同时维护跨车型与每款车的纪录',()=>{
  const db=memory(),store=createProfileStore(db)
  const second={...race,bike:'storm'} as const
  expect(store.record('a',race,result()).improvements).toEqual(['最佳用时','最高名次'])
  expect(store.record('b',race,result({time:182,rank:8})).improvements).toEqual(['最佳用时'])
  expect(store.record('c',race,result({time:192,rank:3})).improvements).toEqual(['最高名次'])
  expect(store.record('d',second,result({time:195,rank:7})).improvements).toEqual(['车型最佳用时','车型最高名次'])
  expect(store.record('e',second,result({time:189,rank:1})).improvements).toEqual(['车型最佳用时','最高名次'])
  expect(store.record('f',second,result({time:189,rank:1})).improvements).toEqual([])
  const profile=createProfileStore(db).read()
  const base={mode:'race',version:race.version,track:'sunset',course:'quick',difficulty:'standard'}
  expect(profile.best).toEqual([
    {...base,time:182,rank:1},
    {...base,bike:'flame',time:182,rank:3},
    {...base,bike:'storm',time:189,rank:1}
  ])
  expect(profile).toMatchObject({count:6,distance:48000})
  expect(profile.recent[0]).toEqual({...base,id:'f',reason:'finish',bike:'storm',rank:1,time:189,distance:8000,
    maxSpeed:62,crashes:1,knockdowns:3,nearMisses:1,maxStars:2,bestCombo:4})
})

it('两个模式、规则版本、赛道、难度、竞速赛程互不覆盖，无尽不同机车共用个人纪录',()=>{
  const db=memory(),store=createProfileStore(db)
  for(const [i,cfg] of [race,{...race,version:'2.1'},configFor(3,'challenge'),
    configFor(1,'standard',false,{...race,course:'long'}),{...race,track:'snow' as const}].entries()){
    store.record('r'+i,cfg,result({time:200-i,distance:cfg.length}))
  }
  expect(store.record('a',endless,loss).improvements).toEqual(['最高分','最远里程','最长连击'])
  expect(store.record('b',{...endless,bike:'storm'},{...loss,reason:'arrested',score:76,distance:600,bestCombo:1})
    .improvements).toEqual(['最远里程'])
  expect(store.record('c',endless,{...loss,score:199,distance:289,bestCombo:3}).improvements)
    .toEqual(['最高分','最长连击'])
  store.record('d',endlessConfig(1,'casual'),loss)
  store.record('e',{...endless,track:'highland'},loss)
  store.record('f',{...endless,version:'4.1'},loss)
  const {recent,best}=createProfileStore(db).read()
  expect(best.filter(row=>row.mode==='race' && !row.bike).map(b=>b.time)).toEqual([200,199,198,197,196])
  const scores=best.filter(row=>row.mode==='endless')
  expect(scores).toHaveLength(4)
  expect(scores[0]).toEqual({mode:'endless',version:endless.version,track:'sunset',difficulty:'standard',
    score:199,distance:600,combo:3})
  expect(recent.find(h=>h.id==='b')).toMatchObject({bike:'storm',reason:'arrested',score:76,rank:null})
})

it('旧存档按默认值开启新声音分组，保留静音、零音量和不同规则的最佳成绩',()=>{
  const oldRace={...race,version:'3.0'},oldEndless={...endless,version:'4.0'}
  const db=memory(),old=createProfileStore(db)
  old.record('old-race',oldRace,result({time:166,rank:2}))
  old.record('old-endless',oldEndless,{...loss,score:8200})
  const raw=JSON.parse(db.saved()!)
  raw.settings={...raw.settings,muted:true,volume:0,music:undefined,effects:undefined}
  const legacy=memory(JSON.stringify(raw)),store=createProfileStore(legacy)
  expect(store.read().settings).toMatchObject({muted:true,volume:0,music:true,effects:true})
  expect(store.record('new-endless',endless,{...loss,score:6200}).improvements)
    .toEqual(['最高分','最远里程','最长连击'])
  expect(store.record('new-race',race,result({time:199,rank:6})).improvements).toEqual(['最佳用时','最高名次'])
  store.preferences({effects:false})
  const saved=createProfileStore(legacy).read()
  expect(JSON.parse(legacy.saved()!).version).toBe(1)
  expect(saved.settings).toMatchObject({muted:true,volume:0,music:true,effects:false})
  expect(saved).toMatchObject({count:4,distance:16600})
  expect(saved.best.filter(b=>b.mode==='endless').map(b=>[b.version,b.score]))
    .toEqual([['4.0',8200],[endless.version,6200]])
  expect(saved.best.filter(b=>b.mode==='race'&&!b.bike).map(b=>[b.version,b.time,b.rank]))
    .toEqual([['3.0',166,2],[race.version,199,6]])
})

it('竞速两种退赛只入历史，放弃和不合法的结算类型不写入，零分无尽仍可结算',()=>{
  const db=memory(),store=createProfileStore(db)
  for(const config of [race,endless])store.record('drop',config,{...loss,reason:'abandon'})
  store.record('finish',endless,result())
  store.record('rank',race,result({rank:null}))
  store.record('score',endless,{...loss,score:NaN})
  store.record('',race,result())
  expect(db.saved()).toBeUndefined()
  store.record('broken',race,loss)
  store.record('arrested',race,{...loss,reason:'arrested'})
  const state=store.read()
  expect(state).toMatchObject({best:[],count:2,distance:600})
  expect(state.recent.map(row=>row.reason)).toEqual(['arrested','broken'])
  expect(state.recent[0]).not.toHaveProperty('score')
  store.record('zero',endless,{...loss,distance:0,score:0,bestCombo:0})
  expect(createProfileStore(db).read().best[0]).toMatchObject({score:0,distance:0,combo:0})
})

it('同局重复结算不累计，最近 20 场之外的旧局编号刷新后仍能去重',()=>{
  const db=memory(),store=createProfileStore(db)
  for(let i=0;i<23;i++)store.record('run-'+i,endless,loss)
  const after=store.read(),old=db.saved()
  expect(after.recent.map(row=>row.id)).toEqual(Array.from({length:20},(_,i)=>'run-'+(22-i)))
  expect(after).toMatchObject({count:23,distance:6900})
  const fresh=createProfileStore(db)
  for(const id of ['run-0','run-22']){
    expect(fresh.record(id,endless,{...loss,score:999}).improvements).toEqual([])
    expect(store.record(id,race,result()).improvements).toEqual([])
  }
  expect(fresh.read()).toEqual(after)
  expect(db.saved()).toBe(old)
})

it('两个标签页交替保存，不用过期菜单覆盖已写入的场次与设置',()=>{
  const db=memory(),first=createProfileStore(db),second=createProfileStore(db)
  first.preferences({track:'neon'})
  second.preferences({steering:'stick'})
  first.record('run1',race,result())
  second.record('run1',race,result({time:1}))
  second.record('run2',endless,loss)
  first.preferences({automatic:false})
  expect(createProfileStore(db).read()).toMatchObject({count:2,distance:8300,
    settings:{track:'neon',steering:'stick',automatic:false},recent:[{id:'run2'},{id:'run1',time:186.8}]})
})

it('旧版扁平设置按字段迁移，已移除的车和不合法取值回退，保留其余字段',()=>{
  const db=memory(JSON.stringify({version:0,track:'neon',bike:'removed',difficulty:'pro',course:'toString',
    steering:'stick',volume:'40',size:121,opacity:80,quality:'new',muted:1,automatic:false,lowFlash:true}))
  const store=createProfileStore(db)
  expect(store.read().settings).toEqual({...defaults,track:'neon',steering:'stick',opacity:80,automatic:false,lowFlash:true})
  expect(JSON.parse(db.saved()!).version).toBe(0)
  store.preferences({size:80})
  expect(JSON.parse(db.saved()!).version).toBe(1)
  expect(createProfileStore(db).read().settings).toMatchObject({size:80,lowFlash:true})
})

it('损坏的新存档只移除无效分组或字段，保留有效纪录并从正式历史恢复统计',()=>{
  const key={mode:'race',version:'3.0',track:'sunset',course:'quick',difficulty:'standard'}
  const entry={id:'kept',...key,...result({time:175}),bike:'flame',crashes:'unknown',maxStars:12}
  const store=createProfileStore(memory(JSON.stringify({version:1,settings:{track:'missing',difficulty:'casual',
    size:79,volume:101,opacity:0,automatic:'no',seenHelp:true},count:-1,distance:null,ids:[123,null,''],
    best:[{...key,rank:2,time:-1},{...key,rank:30,time:190},{...key,track:'missing',time:1},
      {...key,bike:'missing',time:5},{...key,version:null,rank:1},null,{}],
    recent:[null,entry,entry,{...entry,id:'gone',bike:'removed'},{...entry,id:'invalid',reason:'abandon'}]})))
  const p=store.read()
  expect(p.settings).toEqual({...defaults,difficulty:'casual',seenHelp:true})
  expect(p).toMatchObject({count:1,distance:8000,recent:[{id:'kept',crashes:0,maxStars:0}]})
  expect(p.best).toEqual([{...key,rank:2,time:175},{...key,bike:'flame',rank:4,time:175}])
})

it('无法解析的 JSON 可重新保存，未来版本不被当前程序覆盖',()=>{
  for(const damaged of ['{','null','false','[]','{"version":1,"best":{},"recent":false}']){
    const db=memory(damaged),store=createProfileStore(db)
    expect(store.read()).toEqual(createProfileStore(null).read())
    store.record('run',race,result())
    expect(createProfileStore(db).read().count).toBe(1)
  }
  const raw=JSON.stringify({version:2,settings:{size:120},special:'more'})
  const db=memory(raw),future=createProfileStore(db)
  expect(future.temporary).toBe(true)
  expect(future.preferences({size:89}).temporary).toBe(true)
  expect(future.record('a',race,result()).temporary).toBe(true)
  expect(future.read()).toMatchObject({count:1,settings:{size:89}})
  expect(db.saved()).toBe(raw)
})

it('禁用存储、读取被拒及浏览器 localStorage 属性抛错时，本页仍可修改设置和结算',()=>{
  const denied=()=>{throw new Error('拒绝访问')}
  vi.stubGlobal('window',Object.defineProperty({},'localStorage',{get:denied}))
  try {
    for(const store of [createProfileStore(null),createProfileStore(),createProfileStore({getItem:denied,setItem:denied})]){
      expect(store.temporary).toBe(true)
      expect(store.preferences({quality:'light'}).temporary).toBe(true)
      expect(store.record('run',endless,loss).temporary).toBe(true)
      expect(store.read()).toMatchObject({settings:{quality:'light'},count:1,recent:[{score:112}]})
    }
  } finally {vi.unstubAllGlobals()}
})

it('写满后保留已读和新成绩，临时存档在本页继续去重，重新加载只能看到原有数据',()=>{
  const db=memory(),store=createProfileStore(db)
  store.record('ok',race,result())
  db.setItem=()=>{throw new DOMException('full','QuotaExceededError')}
  expect(store.record('retry',endless,loss).temporary).toBe(true)
  expect(store.temporary).toBe(true)
  expect(store.record('retry',endless,loss)).toEqual({temporary:true,improvements:[]})
  store.preferences({track:'snow'})
  store.record('again',endless,loss)
  expect(store.read()).toMatchObject({count:3,distance:8600,settings:{track:'snow'}})
  expect(createProfileStore(db).read()).toMatchObject({count:1,distance:8000,settings:{track:'sunset'}})
})
