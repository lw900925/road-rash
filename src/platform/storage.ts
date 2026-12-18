import { bikes, courses, tracks } from '../config/catalog'
import { roster } from '../config/roster'
import type { Difficulty } from '../core/types'
import { defaults, type Best, type HistoryEntry, type Preferences, type Profile, type ProfileStore,
  type RecordGroup, type SaveStatus } from './profile'

const KEY='moto.profile'
const VERSION=1
const KEEP=20
type StoragePort=Pick<Storage,'getItem'|'setItem'>
type Fields=Record<string,unknown>

function fields(value:unknown):Fields {
  return value && typeof value==='object' && !Array.isArray(value) ? value as Fields : {}
}
const list=(value:unknown):unknown[]=>Array.isArray(value)?value:[]
const inRange=(v:unknown,min=0,max=Number.MAX_SAFE_INTEGER):v is number=>
  typeof v==='number' && v>=min && v<=max
const count=(v:unknown,max?:number):v is number=>inRange(v,0,max) && Number.isInteger(v)
const rank=(v:unknown):v is number=>count(v,roster.length+1) && v>0
const known=<T extends object>(values:T,v:unknown):v is keyof T=>typeof v==='string' && Object.hasOwn(values,v)
const difficulty=(v:unknown):v is Difficulty=>v==='casual'||v==='standard'||v==='challenge'
const validId=(v:unknown):v is string=>typeof v==='string' && !!v.trim()

function settings(value:unknown):Preferences {
  const p=fields(value)
  const bool=(key:'muted'|'music'|'effects'|'automatic'|'dynamicFov'|'shake'|'lowFlash'|'seenHelp')=>
    typeof p[key]==='boolean'?p[key]:defaults[key]
  return {
    mode:p.mode==='race'||p.mode==='endless'?p.mode:defaults.mode,
    track:known(tracks,p.track)?p.track:defaults.track,
    course:known(courses,p.course)?p.course:defaults.course,
    bike:known(bikes,p.bike)?p.bike:defaults.bike,
    difficulty:difficulty(p.difficulty)?p.difficulty:defaults.difficulty,
    steering:p.steering==='stick'||p.steering==='buttons'?p.steering:defaults.steering,
    size:inRange(p.size,80,120)?p.size:defaults.size,
    opacity:inRange(p.opacity,35,100)?p.opacity:defaults.opacity,
    volume:inRange(p.volume,0,100)?p.volume:defaults.volume,
    quality:p.quality==='light'||p.quality==='balanced'||p.quality==='full'||p.quality==='auto'?p.quality:defaults.quality,
    muted:bool('muted'), music:bool('music'), effects:bool('effects'), automatic:bool('automatic'), dynamicFov:bool('dynamicFov'),
    shake:bool('shake'), lowFlash:bool('lowFlash'), seenHelp:bool('seenHelp')
  }
}

// 旧车型或赛道的成绩不能算到默认车型或默认赛道上。
function group(p:Fields):RecordGroup|undefined {
  const {mode,track,course,bike,version}=p
  if(!known(tracks,track)||!difficulty(p.difficulty)||typeof version!=='string'||!/^\d+(\.\d+)*$/.test(version))return
  if(mode!=='race' && mode!=='endless')return
  const result:RecordGroup={mode,track,version,difficulty:p.difficulty}
  if(mode==='race'){
    if(!known(courses,course))return
    result.course=course
  }
  if(bike!==undefined){
    if(!known(bikes,bike))return
    result.bike=bike
  }
  return result
}

function summary(value:unknown):HistoryEntry|undefined {
  const p=fields(value), key=group(p)
  const {id,reason,time,distance,score}=p
  if(!key?.bike || !validId(id) || !inRange(time) || !inRange(distance))return
  let place:number|null=null
  if(reason==='finish'){
    if(key.mode!=='race'||!rank(p.rank)||!time)return
    place=p.rank
  }else if(reason!=='broken' && reason!=='arrested')return
  const item:HistoryEntry={
    ...key,bike:key.bike,id,reason,time,distance,rank:place,
    maxSpeed:inRange(p.maxSpeed)?p.maxSpeed:0, crashes:count(p.crashes)?p.crashes:0,
    knockdowns:count(p.knockdowns)?p.knockdowns:0, nearMisses:count(p.nearMisses)?p.nearMisses:0,
    bestCombo:count(p.bestCombo)?p.bestCombo:0, maxStars:count(p.maxStars,3)?p.maxStars:0
  }
  if(key.mode==='endless'){
    if(!count(score))return
    item.score=score
  }
  return item
}

function personalBest(best:Best[],group:RecordGroup) {
  const row=best.find(b=>b.mode===group.mode && b.version===group.version && b.track===group.track &&
    b.course===group.course && b.difficulty===group.difficulty && b.bike===group.bike)
  if(row)return row
  const added:Best={...group}
  best.push(added)
  return added
}

// 每个指标独立保留。更快的第二名不会覆盖已有的第一名。
function compare(best:Best[],key:RecordGroup,p:Fields) {
  const changes:string[]=[]
  if(key.mode==='race'){
    const time=inRange(p.time) && p.time>0?p.time:undefined
    const place=rank(p.rank)?p.rank:undefined
    if(!time && !place)return changes
    const row=personalBest(best,key)
    if(time && (!row.time||time<row.time)){row.time=time;changes.push('最佳用时')}
    if(place && (!row.rank||place<row.rank)){row.rank=place;changes.push('最高名次')}
  }else{
    if(key.bike || (!count(p.score)&&!inRange(p.distance)&&!count(p.combo)))return changes
    const row=personalBest(best,key)
    if(count(p.score) && p.score>(row.score??-1)){row.score=p.score;changes.push('最高分')}
    if(inRange(p.distance) && p.distance>(row.distance??-1)){row.distance=p.distance;changes.push('最远里程')}
    if(count(p.combo) && p.combo>(row.combo??-1)){row.combo=p.combo;changes.push('最长连击')}
  }
  return changes
}

function promote(best:Best[],entry:HistoryEntry) {
  const {mode,version,track,difficulty,course,bike}=entry
  const key:RecordGroup={mode,version,track,difficulty}
  if(mode==='endless')return compare(best,key,{score:entry.score,distance:entry.distance,combo:entry.bestCombo})
  if(entry.reason!=='finish')return []
  const result={time:entry.time,rank:entry.rank}
  const overall=compare(best,{...key,course},result)
  const model=compare(best,{...key,course,bike},result)
  return ['最佳用时','最高名次'].flatMap(label=>overall.includes(label)?[label]:model.includes(label)?['车型'+label]:[])
}

function decode(raw:string|null) {
  let data:Fields={}
  if(raw) {
    try {data=fields(JSON.parse(raw))} catch { /* 损坏的 JSON 等待下一次有效保存覆盖 */ }
  }
  // v0 兼容样例将设置平铺在顶层。存档版本与成绩中的比赛规则版本分别判断。
  const unsupported=data.version!==undefined && data.version!==0 && data.version!==VERSION
  if(unsupported)data={}
  const best:Best[]=[], recent:HistoryEntry[]=[]
  for(const candidate of list(data.best)){
    const p=fields(candidate), key=group(p)
    if(key)compare(best,key,p)
  }
  const ids=new Set<string>()
  let distance=0
  for(const v of list(data.recent)){
    const entry=summary(v)
    if(!entry || ids.has(entry.id))continue
    ids.add(entry.id)
    recent.push(entry)
    distance+=entry.distance
    promote(best,entry)
    if(recent.length===KEEP)break
  }
  // 仅保留旧局的编号，超过 20 场后重放旧结算也不重复累计。
  for(const id of list(data.ids))if(validId(id))ids.add(id)
  const profile:Profile={
    settings:settings(data.settings??(data.version===0?data:undefined)), best, recent,
    count:Math.max(ids.size,count(data.count)?data.count:0),
    distance:Math.max(distance,inRange(data.distance)?data.distance:0)
  }
  return {profile,ids,unsupported}
}

function browserStorage() {
  try {return window.localStorage} catch {return null}
}

export function createProfileStore(storage:StoragePort|null=browserStorage()):ProfileStore {
  function load(){
    try {return storage?.getItem(KEY)??null} catch {storage=null;return null}
  }
  let previous=load()
  let {profile,ids,unsupported}=decode(previous)
  if(unsupported)storage=null

  // 写前重读其他标签页已保存的成绩，避免旧菜单设置覆盖刚完成的比赛。
  function refresh(){
    if(!storage)return
    const raw=load()
    if(!storage||raw===previous)return
    const newer=decode(raw)
    if(newer.unsupported){storage=null;return}
    previous=raw
    profile=newer.profile
    ids=newer.ids
  }
  function save(improvements:string[]=[]):SaveStatus {
    if(storage){
      try {
        previous=JSON.stringify({version:VERSION,...profile,ids:[...ids]})
        storage.setItem(KEY,previous)
      } catch {
        // 写入失败后继续使用当前页的完整结果，不能从旧存档把本局覆盖掉。
        storage=null
      }
    }
    return {temporary:!storage,improvements}
  }
  return {
    get temporary(){return !storage},
    read(){return structuredClone(profile)},
    preferences(patch){
      refresh()
      profile.settings=settings({...profile.settings,...patch})
      return save()
    },
    record(id,config,result){
      refresh()
      const entry=summary({...config,...result,id})
      if(!entry || ids.has(id))return {temporary:!storage,improvements:[]}
      ids.add(id)
      profile.count++
      profile.distance+=entry.distance
      profile.recent.unshift(entry)
      if(profile.recent.length>KEEP)profile.recent.pop()
      return save(promote(profile.best,entry))
    }
  }
}
