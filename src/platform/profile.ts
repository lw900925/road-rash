import { DEFAULT_SELECTION } from '../config/catalog'
import type { BikeId, Course, Difficulty, GameMode, RaceConfig, Result, Selection, SteeringMode, TrackId } from '../core/types'

/** 菜单保留上次竞速的赛程，组装无尽比赛时不传入。 */
export interface Preferences extends Selection {
  mode:GameMode; difficulty:Difficulty; steering:SteeringMode; automatic:boolean
  size:number; opacity:number; volume:number; muted:boolean; music:boolean; effects:boolean
  quality:'auto'|'light'|'balanced'|'full'; dynamicFov:boolean; shake:boolean; lowFlash:boolean
  seenHelp:boolean
}
// 尺寸 80～120、透明度 35～100、音量 0～100，单位均为百分比。
export const defaults:Readonly<Preferences>=Object.freeze({
  ...DEFAULT_SELECTION,mode:'race',difficulty:'standard',steering:'buttons',automatic:true,
  size:100,opacity:100,volume:100,muted:false,music:true,effects:true,quality:'auto',dynamicFov:true,shake:true,lowFlash:false,seenHelp:false
})
export interface RecordGroup {
  mode:GameMode; version:string; track:TrackId; difficulty:Difficulty; course?:Course; bike?:BikeId
}
export interface Best extends RecordGroup {
  time?:number; rank?:number; score?:number; distance?:number; combo?:number
}
export interface HistoryEntry extends RecordGroup {
  id:string; bike:BikeId; reason:'finish'|'broken'|'arrested'; time:number; distance:number
  rank:number|null; score?:number; maxSpeed:number; crashes:number; knockdowns:number
  nearMisses:number; bestCombo:number; maxStars:number
}
export interface Profile {
  settings:Preferences; best:Best[]; recent:HistoryEntry[]; count:number; distance:number
}
export interface SaveStatus {
  temporary:boolean; improvements:string[]
}
export interface ProfileStore {
  read():Profile
  preferences(patch:Partial<Preferences>):SaveStatus
  record(id:string,config:Readonly<RaceConfig>,result:Readonly<Result>):SaveStatus
  readonly temporary:boolean
}
