import { courseLength } from '../../config/catalog'
import type { Course, RepairPoint, Road, RoadSample, TrackId } from '../types'

/** 曲线中的里程从当前段起点算起，角度用弧度。每个控制点的切线变化率为零。 */
export type Profile = readonly (readonly [number, number])[]
export interface Segment {
  zone:string
  length:number
  heading?:Profile
  slope?:Profile
  width?:number
  shoulder?:number
  surface?:'asphalt'|'wet'|'ice'
  weather?:number
  sight?:number
  pressure?:number
  tunnel?:boolean
  bridge?:boolean
  /** 从坡顶到落地缓冲区末端的本段里程，禁止投放车流和补给。 */
  landing?:readonly [number,number]
}

/** 保持隧道出入口等组合相连。各组起止均接平直切线，朝向可整体镜像。 */
export interface EndlessPool {
  start:Segment
  open:Segment[][]
  technical:Segment[][]
  service:string
}

const blend=(a:number,b:number,t:number)=>a+(b-a)*t
function curve(keys:Profile) {
  let i=1
  return (s:number)=>{
    while(i<keys.length-1 && s>keys[i][0])i++
    const [start,from]=keys[i-1], [end,to]=keys[i]
    const t=Math.PI*(s-start)/(end-start)
    return [blend(from,to,(1-Math.cos(t))*.5), Math.sin(t)*Math.PI*(to-from)/(2*(end-start))]
  }
}
const grip={asphalt:1,wet:.78,ice:.54}
const defaults=(seg:Segment)=>({
  width:seg.width??14.4,shoulder:seg.shoulder??1.4,grip:grip[seg.surface??'asphalt'],
  sight:seg.sight??425,pressure:seg.pressure??1,weather:seg.weather??0
})

/** 装配时一次性检查，错误带上路段和实际里程。夕阳 8 公里保留原采样器。 */
export function buildRoad(track:TrackId, course:Course, segments:readonly Segment[], firstBendEnd=640):Road {
  return bakeRoad(track,segments,courseLength(track,course),firstBendEnd,course)
}

/** 固定路线与无尽的局部路线共用接缝、落点及路面过渡检查。 */
export function bakeRoad(track:TrackId, segments:readonly Segment[], length:number, firstBendEnd=640, course?:Course):Road {
  const landmarks:{s:number;zone:string}[]=[]
  let start=0
  // 平滑数值按米缓存，比赛快照中只放路线编号。用双精度保留长途中心线。
  const data=()=>new Float64Array(length+1)
  const x=data(),y=data(),z=data(),fx=data(),fy=data(),fz=data(),angle=data(),slope=data(),bend=data()
  const width=data(),shoulder=data(),friction=data(),weather=data(),sight=data(),pressure=data()
  const section=new Uint16Array(length+1), landing=new Uint8Array(length+1)
  for(const [id,seg] of segments.entries()){
    const fail=(local:number,reason:string):never=>{
      throw new Error(track+'/'+(course??'endless')+' 第'+(id+1)+'段「'+seg.zone+'」'+(start+local)+' 米，'+reason)
    }
    const n=seg.length
    if(!Number.isInteger(n)||n<120||start+n>length)fail(n,'路段长度或总里程错误')
    landmarks.push({s:start,zone:seg.zone})
    const make=(keys:Profile|undefined,name:string,previous:number,rate:number)=>{
      keys??=[[0,0],[n,0]]
      if(keys.length<2||keys[0][0]!==0||keys[keys.length-1][0]!==n)fail(0,name+'缺少端点')
      if(Math.abs(keys[0][1]-previous)>1e-8)fail(0,name+'接缝断开')
      for(let i=0;i<keys.length;i++){
        const [m,v]=keys[i]
        if(!Number.isFinite(m)||!Number.isFinite(v)||(i && m<=keys[i-1][0]))fail(m,name+'控制点非法')
        if(i && Math.abs(v-keys[i-1][1])*Math.PI/2>(m-keys[i-1][0])*rate)fail(m,name+'变化过急')
        if(name==='坡度' && Math.abs(v)>.16)fail(m,'坡度过大')
      }
      return curve(keys)
    }
    const headingAt=make(seg.heading,'朝向',angle[start],.009)
    const slopeAt=make(seg.slope,'坡度',slope[start],.01)
    const a=defaults(segments[Math.max(0,id-1)]), b=defaults(seg)
    if(!Object.values(b).every(Number.isFinite) || b.width<8 || b.shoulder<.6 || b.sight<85 ||
       b.weather<0 || b.weather>1 || b.pressure<0)fail(0,'路宽、路肩、天气或视距不合法')
    const transition=Math.min(n,Math.max(140,Math.ceil(Math.abs(a.width-b.width)*80)))
    if(Math.abs(a.width-b.width)*Math.PI/2>transition*.02)fail(0,'路宽变化过急')
    if(seg.landing){
      const [from,to]=seg.landing
      if(from<0 || to>n || to-from<100 || b.sight<130 || b.width<10 || b.grip<.7)
        fail(from,'落地区长度、视距或路面冲突')
    }
    for(let m=0;m<=n;m++){
      const j=start+m
      const [h,k]=headingAt(m), grade=slopeAt(m)[0]
      const ramp=m>=transition?1:(1-Math.cos(m*Math.PI/transition))*.5
      const c=Math.cos(grade)
      angle[j]=h;slope[j]=grade;bend[j]=k
      fx[j]=Math.sin(h)*c;fy[j]=Math.sin(grade);fz[j]=-Math.cos(h)*c
      if(j){
        x[j]=x[j-1]+.5*fx[j-1]+.5*fx[j]
        y[j]=y[j-1]+.5*fy[j-1]+.5*fy[j]
        z[j]=z[j-1]+.5*fz[j-1]+.5*fz[j]
      }
      section[j]=id
      width[j]=blend(a.width,b.width,ramp);shoulder[j]=blend(a.shoulder,b.shoulder,ramp)
      friction[j]=blend(a.grip,b.grip,ramp);weather[j]=blend(a.weather,b.weather,ramp)
      sight[j]=blend(a.sight,b.sight,ramp);pressure[j]=blend(a.pressure,b.pressure,ramp)
      if(seg.landing && m>=seg.landing[0] && m<=seg.landing[1]){
        if(Math.abs(k)>.0025)fail(m,'落地区与急弯冲突')
        landing[j]=1
        pressure[j]=0
      }
    }
    start+=n
  }
  if(start!==length || firstBendEnd<=0 || firstBendEnd>=length)
    throw new Error(track+'/'+(course??'endless')+' '+start+' 米，路段总里程或首弯保护区错误，应为 '+length+' 米')
  const repairs:RepairPoint[]=[]
  const road:Road={
    length,track,course,firstBendEnd,landmarks,repairs,
    sample(s:number):RoadSample{
      const i=Math.max(0,Math.min(length-1,Math.floor(s))),t=s-i
      const u=Math.min(1,Math.max(0,t)), j=s>=length?length:i
      const f=(arr:Float64Array)=>blend(arr[i],arr[i+1],u)
      const h=f(angle),g=f(slope),k=f(bend),c=Math.cos(g),rightX=Math.cos(h),rightZ=Math.sin(h)
      // 两端按端点切线外推，避免起点后方与终点远景把最后一米的坡度变化放大。
      const b=u*u*.5+Math.max(0,t-1),a=t-b
      const id=section[j],seg=segments[id],traction=f(friction)
      return {s,zone:seg.zone,section:id,heading:h,slope:g,curvature:k,width:f(width),shoulder:f(shoulder),
        center:{x:x[i]+a*fx[i]+b*fx[i+1],y:y[i]+a*fy[i]+b*fy[i+1],z:z[i]+a*fz[i]+b*fz[i+1]},
        right:{x:rightX,y:0,z:rightZ},forward:{x:rightZ*c,y:Math.sin(g),z:-rightX*c},
        bank:0,grip:traction,surface:traction<.69?'ice':traction<.985?'wet':'asphalt',
        sight:f(sight),pressure:f(pressure),weather:f(weather),landing:!!landing[j],
        tunnel:!!seg.tunnel,bridge:!!seg.bridge,safe:!landing[j]&&Math.abs(k)<.0045}
    }
  }
  if(course==='long'){
    for(const fraction of [1,2]){
      const aim=Math.round(length*fraction/3)
      const safe=(m:number)=>{
        for(let j=m-130;j<=m+55;j+=5){
          if(Math.abs(bend[j])>.0016 || landing[j] || friction[j]<.75 ||
            sight[j]<155 || width[j]<10.5 || pressure[j]<.45 || segments[section[j]].tunnel)return false
        }
        return true
      }
      if(!safe(aim))throw new Error(track+' '+aim+' 米扳手必须位于安全直路')
      repairs.push({id:40000+fraction,s:aim,d:(fraction===1?1:-1)*(width[aim]/2-2.25)})
    }
  }
  return road
}
