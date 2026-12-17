/** 以米、秒、弧度为单位。s 顺道路增加，d 向右为正。世界坐标 Y 向上，直路沿 -Z。 */
export const DT = 1 / 60
export const PLAYER = 0
export type Side = 'left' | 'right'
export type SteeringMode = 'buttons' | 'stick'
export type Personality = 'ordinary' | 'brawler' | 'grudge' | 'reckless' | 'technical' | 'champion'
export type Difficulty = 'casual' | 'standard' | 'challenge'
export type Style = 'player' | 'race' | 'aggressive' | 'defensive' | 'technical' | 'leader' | 'police'
export type Item = 'bat' | 'baton' | 'chain'
export type Severity = 'light' | 'medium' | 'severe'
export type Retirement = 'broken' | 'arrested'
export type Phase = 'ready' | 'countdown' | 'racing' | 'finished' | 'abandoned'
export type TrackId = 'sunset'|'neon'|'highland'|'snow'
export type Course = 'express'|'quick'|'long'
export type BikeId = 'flame'|'storm'|'shadow'|'eagle'|'aurora'
export interface Selection { track:TrackId; course:Course; bike:BikeId }
export type GameMode = 'race'|'endless'
interface GameConfig {
  version:string; difficulty:Difficulty; chase:boolean; transferChance:number
  seed:number; rivals:number; track:TrackId; bike:BikeId
}
export interface CircuitConfig extends GameConfig { mode:'race'; course:Course; length:number }
/** 无尽没有赛程。0 仅表示没有目标距离，不作为终点或除数。 */
export interface EndlessConfig extends GameConfig { mode:'endless'; course?:never; length:0 }
export type RaceConfig = CircuitConfig | EndlessConfig
export interface EndlessProgress {
  distance:number; combo:number; bestCombo:number; multiplier:number; until:number
  last:{kind:'distance'|'nearMiss'|'rider'|'police'; points:number; at:number}|null
}
export interface Vec { x:number; y:number; z:number }
export interface RoadSample {
  s:number; center:Vec; forward:Vec; right:Vec
  /** heading 从 -Z 向 +X 为正，slope 为上坡角，curvature 正值右弯 */
  heading:number; slope:number; curvature:number; width:number; shoulder:number; safe:boolean
  surface:'asphalt'|'gravel'|'wet'|'ice'; zone:string
  /** 已按路面过渡插值的抓地、前方可视米数、车流强度和环境。测试平路缺省为干地。 */
  grip?:number; sight?:number; pressure?:number; weather?:number; tunnel?:boolean
  bridge?:boolean; landing?:boolean; section?:number; bank?:number
}
export interface Landmark { s:number; zone:string }
export interface RepairPoint { id:number; s:number; d:number }
export interface Road {
  length:number; track?:TrackId; course?:Course; firstBendEnd?:number
  /** 无尽采样器的 length 为 Infinity。仅模拟步更新窗口，绘制采样不推进随机数。 */
  endless?:boolean; advance?(meters:number):void
  landmarks?:readonly Landmark[]; repairs?:readonly RepairPoint[]
  sample(s:number): RoadSample
}
export interface BikeGeometry {
  id:string; wheelbase:number; radius:number; width:number; length:number; height:number
  origin:Vec
}
export interface ActionIntent { id:number; side:Side; kind:'short'|'long'; timeMs:number; repeat?:boolean }
export interface InputFrame {
  automatic?:boolean; step:number; steer:number; throttle:number; brake:number; nitro:boolean; actions:ActionIntent[]
}
export interface Pose {
  /** h 是道路上方离地高度，yaw 为相对道路朝向，向右转为正，speed 为带符号的车速 */
  s:number; d:number; h:number; yaw:number; speed:number
}
export interface RiderAction {
  id:number; side:Side; kind:'short'|'long'; elapsed:number; duration:number
  item?:Item|null; phase:'windup'|'active'|'return'; hit:boolean
}
export interface Recovery {
  phase:'roll'|'rise'|'run'|'mount'
  elapsed:number; duration:number; person:Pose; start:Pose; bike:Pose
}
export interface RiderState extends Pose {
  bike:BikeId
  id:number; name:string; color:number; activeRival:boolean; style:Style
  personality:Personality
  /** 仇恨对象和到期比赛时间。击倒后从重新上车起算。 */
  vendetta:{target:number; until:number; afterRecovery?:number}|null
  comboTarget:number|null; comboCount:number; comboAt:number; bestCombo:number; policeKnockdowns:number
  /** 预警中的实际目标，多名攻击者互不占用对方的动作。 */
  attackTarget:number|null
  item:Item|null; uses:number; knockdowns:number; nearMisses:number; retired:Retirement|null
  /** 主动车手的出招方向与玩家收到的来袭提示分别保存。 */
  telegraph:Side|null; lastHit:{source:number; time:number; actionId:number}|null
  vy:number; lean:number; wheelDistance:number; steer:number; throttle:number; brake:number
  gear:number; rpm:number; nitro:number; boosting:boolean
  stamina:number; durability:number; protection:number; stun:number; skid:number
  action:RiderAction|null; queued:ActionIntent|null; recovery:Recovery|null
  hitCooldown:number; warning:Side|null; targets:Record<Side,number|null>
  rank:number; finishTime:number|null; hits:number; crashes:number; maxSpeed:number
}
export interface PoliceState extends RiderState { duty:'pursuit'|'leaving' }
export interface NitroSupply { id:number; s:number; d:number; claimed:number[] }
export interface Supply { id:number; item:Item; s:number; d:number }
export interface Pursuit {
  stars:number; maxStars:number; arrest:number; speeding:number; unseen:number
  /** arrest 为 0～1 的比例，其他时长按秒计。 */
  direction:Side|null
}
export interface TrafficState extends Pose {
  id:number; kind:'sedan'|'pickup'|'truck'; width:number; length:number; height:number; color:number
}
export interface Result {
  score?:number
  raceId:number; reason:'finish'|'abandon'|Retirement; rank:number|null; time:number; distance:number
  hits:number; crashes:number; maxSpeed:number
  knockdowns:number; nearMisses:number; maxStars:number; bestCombo:number; policeKnockdowns:number
  retirements:ReadonlyArray<{id:number; reason:Retirement}>
}
export interface RaceState {
  endless?:EndlessProgress
  raceId:number; config:Readonly<RaceConfig>; phase:Phase; step:number; time:number; countdown:number
  /** 玩家始终为 riders[0]，其他选手按编号排列，不按名次调整数组顺序 */
  riders:RiderState[]; traffic:TrafficState[]; result:Result|null
  police:PoliceState[]; pursuit:Pursuit; supplies:Supply[]; nitroSupplies:NitroSupply[]
  repairs:(RepairPoint & {claimed:number[]})[]
  duel:{target:number|null; since:number; until:number; releaseUntil:number; entrySpeed?:number}
  random:{rivals:number;traffic:number;road:number;supplies:number;transfer:number}; heat:number; score:number; sprintStarted?:boolean
}
export function motorcycle(s:RaceState,id:number):RiderState|undefined {
  return s.riders[id] ?? s.police.find(v=>v.id===id)
}
export interface Scheduled { at:number; priority?:number; run:()=>void }
export type EventKind = 'repairPickup'|'nitroPickup'|'pickup'|'counter'|'knockdown'|'nearMiss'|'heat'|'stars'|'chase'|'escape'|'broken'|'arrested'|
  'countdown'|'start'|'boost'|'action'|'hit'|'miss'|'contact'|'skid'|'crash'|'rise'|'run'|'mount'|'recover'|'finish'|'abandon'|'sprint'|'warning'|'land'
export interface RaceEvent {
  raceId:number; step:number; seq:number; type:EventKind; source:number
  combo?:number; item?:Item|null; success?:boolean; severity?:Severity; object?:Contact['type']
  /** 反馈使用发生时的道路坐标，避免补帧后火星跟随车身漂移。 */
  point?:{s:number;d:number;h:number}
  target?:number; side?:Side; kind?:ActionIntent['kind']; actionId?:number; value?:number
  /** 步内发生时刻，0 到 1 的比例 */
  at:number
}
export type Emit = (type:EventKind, source:number, extra?:Partial<Omit<RaceEvent,'type'|'source'|'step'|'seq'|'raceId'>>)=>void
export interface Contact {
  a:number; b:number; type:'rider'|'traffic'|'rail'|'finish'
  at:number; side:Side; relativeSpeed:number; normalSpeed:number
}
export type RaceUpdate = (state:RaceState, input:InputFrame, emit:Emit)=>void
export type ReadonlyDeep<T> = T extends object ? { readonly [K in keyof T]:ReadonlyDeep<T[K]> } : T
export type Snapshot = ReadonlyDeep<RaceState>
