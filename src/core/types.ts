/** 以米、秒、弧度为单位。s 顺道路增加，d 向右为正。世界坐标 Y 向上，直路沿 -Z。 */
export const DT = 1 / 60
export const PLAYER = 0
export type Side = 'left' | 'right'
export type Phase = 'ready' | 'countdown' | 'racing' | 'finished' | 'abandoned'
export interface RaceConfig {
  version: string; mode:'race'; track:'sunset'; bike:'flame'; difficulty:'standard'
  seed:number; length:number; rivals:number
}
export interface Vec { x:number; y:number; z:number }
export interface RoadSample {
  s:number; center:Vec; forward:Vec; right:Vec
  /** heading 从 -Z 向 +X 为正，slope 为上坡角，curvature 正值右弯 */
  heading:number; slope:number; curvature:number; width:number; shoulder:number; safe:boolean
  surface:'asphalt'|'gravel'; zone:string
}
export interface Road { length:number; sample(s:number): RoadSample }
export interface BikeGeometry {
  id:string; wheelbase:number; radius:number; width:number; length:number; height:number
  origin:Vec
}
export interface ActionIntent { id:number; side:Side; kind:'short'|'long'; timeMs:number; repeat?:boolean }
export interface InputFrame {
  step:number; steer:number; throttle:number; brake:number; nitro:boolean; actions:ActionIntent[]
}
export interface Pose {
  /** h 是道路上方离地高度，yaw 为相对道路朝向，向右转为正，speed 为带符号的车速 */
  s:number; d:number; h:number; yaw:number; speed:number
}
export interface RiderAction {
  id:number; side:Side; kind:'short'|'long'; elapsed:number; duration:number
  phase:'windup'|'active'|'return'; hit:boolean
}
export interface Recovery {
  phase:'roll'|'rise'|'run'|'mount'
  elapsed:number; duration:number; person:Pose; start:Pose; bike:Pose
}
export interface RiderState extends Pose {
  id:number; name:string; color:number; activeRival:boolean
  vy:number; lean:number; wheelDistance:number; steer:number; throttle:number; brake:number
  gear:number; rpm:number; nitro:number; boosting:boolean
  stamina:number; durability:number; protection:number; stun:number; skid:number
  action:RiderAction|null; queued:ActionIntent|null; recovery:Recovery|null
  hitCooldown:number; warning:Side|null; targets:Record<Side,number|null>
  rank:number; finishTime:number|null; hits:number; crashes:number; maxSpeed:number
}
export interface TrafficState extends Pose {
  id:number; kind:'sedan'|'pickup'; width:number; length:number; height:number; color:number
}
export interface Result {
  raceId:number; reason:'finish'|'abandon'; rank:number|null; time:number; distance:number
  hits:number; crashes:number; maxSpeed:number
}
export interface RaceState {
  raceId:number; config:Readonly<RaceConfig>; phase:Phase; step:number; time:number; countdown:number
  /** 玩家始终为 riders[0]，其他选手按编号排列，不按名次调整数组顺序 */
  riders:RiderState[]; traffic:TrafficState[]; result:Result|null
  random:{rivals:number;traffic:number;road:number}; heat:number; score:number; sprintStarted?:boolean
}
export type EventKind = 'countdown'|'start'|'boost'|'action'|'hit'|'miss'|'contact'|'skid'|'crash'|'rise'|'run'|'mount'|'recover'|'finish'|'abandon'|'sprint'|'warning'|'land'
export interface RaceEvent {
  raceId:number; step:number; seq:number; type:EventKind; source:number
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
