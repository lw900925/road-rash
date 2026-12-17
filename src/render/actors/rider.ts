import { Group, Material, Mesh, Vector3 } from 'three'
import type { Snapshot } from '../../core/types'
import { colors, tips, type Equipment } from './gear'
import { makeRibbon } from '../effects/ribbon'
import { mounts } from './bike-fit'
import { group, mesh, signs, v } from './shapes'
import { boot, glove, helmet, jacket, sleeve, trousers } from './suit'

type Rider=Snapshot['riders'][number]
const up=v(0,1,0)
export const ease=(n:number)=>{
  const t=Math.min(1,Math.max(0,n))
  return t*t*(3-2*t)
}

/** 由两个骨段长度和弯折方向求膝/肘，不允许伸直时关节反折。 */
function joint(a:Vector3,b:Vector3,hint:Vector3,upper:number,lower:number){
  const axis=b.clone().sub(a)
  const d=Math.max(.001,axis.length())
  axis.divideScalar(d)
  const x=(upper*upper-lower*lower+d*d)/(2*d)
  const y=Math.sqrt(Math.max(0,upper*upper-x*x))
  hint.addScaledVector(axis,-hint.dot(axis)).normalize()
  return a.clone().addScaledVector(axis,x).addScaledVector(hint,y)
}

function poseSegment(segment:Mesh,origin:Vector3,end:Vector3){
  const axis=end.clone().sub(origin)
  segment.position.copy(origin)
  segment.scale.y=axis.length()
  segment.quaternion.setFromUnitVectors(up,axis.normalize())
}

export function makeRider(root:Group, material:Material, color:number, id:number, full:boolean, gear:Equipment){
  const model=new Mesh(gear.bat,material)
  root.add(model)
  const trace=v()
  let ribbon:ReturnType<typeof makeRibbon>|undefined
  const body=group(root,'躯干')
  mesh(body,'骑行服',jacket(color,id,full),material)
  const head=mesh(body,'头盔',helmet(color,full),material)
  head.position.set(0,.66,-.061)
  // 左右关节各自控制姿态，同一车手的对称部件只生成一份几何。
  const gloves=glove(color).geometry(), boots=boot(color).geometry()
  const upper=sleeve(color,true).geometry(), lower=sleeve(color,false).geometry()
  const thighs=trousers(color,true).geometry(), shins=trousers(color,false).geometry()
  const limbs=signs.map(s=>{
    const label=s<0?'左':'右'
    const hand=mesh(root,label+'手',gloves,material)
    const mount=group(hand,label+'道具挂点',[0,0,-.04])
    return {
      s,hand,mount,foot:mesh(root,label+'脚',boots,material),
      upper:mesh(root,label+'上臂',upper,material),
      lower:mesh(root,label+'前臂',lower,material),
      thigh:mesh(root,label+'大腿',thighs,material),
      shin:mesh(root,label+'小腿',shins,material),
    }
  })
  // 只留住关节的局部变换。车身、车轮、沿道路的根节点和输入继续使用当前快照。
  const bones=[body,head,model,...limbs.flatMap(l=>[l.hand,l.foot,l.upper,l.lower,l.thigh,l.shin])]
  let heldAt=-Infinity, heldAction:number|undefined, race=-1
  const frozen=bones.map(b=>({p:b.position.clone(),q:b.quaternion.clone(),s:b.scale.clone()}))
  function pose(r:Rider,rack:Group,time:number,hit:boolean,raceId:number,light:boolean,lowFlash:boolean){
    const {saddle,grip,footpeg,bend:rest}=mounts[r.bike]
    const recovery=r.recovery
    const t=recovery?ease(recovery.elapsed/Math.max(.001,recovery.duration)):0
    const roll=recovery?.phase==='roll', rise=recovery?.phase==='rise'
    const mounting=recovery?.phase==='mount', running=recovery?.phase==='run'
    const walk=running ? 1:mounting?(1-t):0
    const standing=rise?t:walk
    const fallen=roll?t:rise?1-t:0
    if(raceId!==race){
      heldAt=-Infinity
      race=raceId
    }
    const action=r.action
    const direction=(action?.side??r.telegraph)==='left'?-1:1
    const item=action?.kind==='short'?action.item:r.item
    const carrying=item && (action?.kind==='short'||r.telegraph!==null)
    model.visible=!!item && !recovery
    if(item){
      model.name='随身-'+item
      model.geometry=gear[item]
      model.position.set(-.215,saddle[1]-.124,saddle[2]+.179)
      model.rotation.set(1.16,0,.082)
    }
    const progress=action?Math.min(1,action.elapsed/Math.max(action.duration,.001)):0
    const warning=r.telegraph&&!action&&!recovery?direction:0
    const reach=action ? ease(progress/.31)*(1-ease((progress-.51)/.49)) : 0
    const punch=action?.kind==='short'?reach:0
    const kick=action?.kind==='long'?reach:0
    const weight=Math.min(1,Math.max(-1,r.lean))*Number(!recovery)
    const recoil=Math.min(1,Math.max(r.stun, r.hitCooldown)*3)
    const bend=rest+Math.min(1,r.speed/68)*.18+(r.boosting?.1:0)-.21*reach-.24*recoil
    // 一轮步态由实际跑动路程驱动，暂停或原地踏步时不会滑动。
    const stride=recovery?Math.hypot(recovery.person.s-recovery.start.s,recovery.person.d-recovery.start.d)*2*Math.PI/2.62:0
    const swing=Math.sin(stride)*walk
    const mountArc=mounting?Math.sin(Math.PI*t):0
    const swingSide=recovery&&recovery.start.d>recovery.bike.d?-1:1
    const tilt=roll?(-Math.PI*2*t):0
    const riding=1-standing-fallen
    const shift=weight*.099+direction*(.1*punch-.043*kick)
    const hipY=saddle[1]+.095
    body.position.set(shift*riding-.137*mountArc*swingSide,
      riding*hipY+standing*(.904+.052*Math.abs(swing))+.265*fallen+.178*mountArc+(roll?.49*Math.sin(Math.PI*t):0),
      saddle[2]*riding)
    body.rotation.set(-bend*riding-.207*standing-.93*fallen+tilt,-.34*direction*punch-.14*swing-.18*warning,
      -weight*.142-.24*direction*punch+.19*kick*direction-.67*fallen, 'YXZ')
    head.rotation.set(bend*.87*riding+.14*standing,.28*direction*reach-.19*weight-.34*warning,.38*weight)
    const anchor=(x:number,y:number,z:number)=>v(x,y,z).applyQuaternion(body.quaternion).add(body.position)
    for(const {s,hand,foot,upper,lower,thigh,shin} of limbs) {
      const shoulder=anchor(s*.2,.422,0), hip=anchor(s*.107,0,.02)
      const wrist=v(...grip(s)).applyQuaternion(rack.quaternion).add(rack.position)
      const ankle=v(...footpeg(s)).add(v(0,.089,.047))
      const forward=s*swing
      const handReach=s===direction?punch:0,legReach=s===direction?kick:0
      if(handReach){
        const sweep=item?Math.sin((progress-.37)*Math.PI*2):0
        const lift=item?-.17*sweep:.038
        wrist.lerp(shoulder.clone().add(v(s*(item?.535:.592),lift,-.051+.17*sweep)),handReach)
      }
      if(legReach)ankle.lerp(hip.clone().add(v(s*.84,.027,-.089)),legReach)
      if(s===warning){
        wrist.add(v(s*.127,.213,.272))
      }
      if(standing){
        const lifted=Math.max(0,Math.cos(stride)*s)*walk
        // 落脚时 Z 位移反向抵消身体前移，摆动腿在空中收回。
        const phase=Math.atan2(s*Math.sin(stride),-s*Math.cos(stride))
        const dz=Math.abs(phase)<.94?-phase*2.62/(2*Math.PI):-.487*Math.sin(phase)
        wrist.lerp(shoulder.clone().add(v(s*.104,-.286+.12*forward,.322*forward-.152)),standing)
        ankle.lerp(v(s*.123,.09+.26*lifted+.05*Math.abs(forward),dz*walk+.072),standing)
      }
      if(fallen){
        wrist.lerp(anchor(s*.302,.414,-.328),fallen)
        ankle.lerp(anchor(s*.204,-.443,-.174),fallen)
        ankle.y=Math.max(.113,ankle.y)
        wrist.y=Math.max(.073,wrist.y)
      }
      if(mountArc){
        wrist.x-=mountArc*.108*swingSide
        if(s===swingSide){
          ankle.y+=.83*mountArc
          ankle.z+=.388*mountArc
        } else ankle.x-=.138*mountArc*swingSide
      }
      const elbow=joint(shoulder,wrist,v(s*.55,-.84,.71),.308,.28)
      const knee=joint(hip,ankle,v(s*.21,.1,-1),.434,.407)
      if(fallen)knee.y=Math.max(.09,knee.y)
      poseSegment(upper,shoulder,elbow)
      poseSegment(lower,elbow,wrist)
      poseSegment(thigh,hip,knee)
      poseSegment(shin,knee,ankle)
      hand.position.copy(wrist)
      hand.rotation.set(-.24,.18*s,handReach*s*1.2)
      foot.position.copy(ankle)
      foot.rotation.set(.054+.49*forward,-s*.06,s*legReach*1.38)
    }
    const limb=limbs[direction<0?0:1]
    if(carrying){
      model.position.copy(limb.mount.position).applyQuaternion(limb.hand.quaternion).add(limb.hand.position)
      const sweep=ease((progress-.05)/.49)
      const amplitude=item==='bat'?1.76:item==='chain'?1.47:1.25
      model.rotation.set(.34-.73*sweep,direction*(.35-.71*sweep),
        -direction*(.33+amplitude*sweep*(1-ease((progress-.56)/.44))),'YXZ')
    }
    if(hit&&!recovery){
      heldAt=time
      heldAction=action?.id
      for(const [i,b] of bones.entries()){
        frozen[i].p.copy(b.position)
        frozen[i].q.copy(b.quaternion)
        frozen[i].s.copy(b.scale)
      }
    }
    if(recovery || action?.id!==heldAction)heldAt=-Infinity
    if(time-heldAt<.105){
      const hold=1-ease((time-heldAt-.04)/.065)
      for(const [i,b] of bones.entries()){
        b.position.lerp(frozen[i].p,hold)
        b.quaternion.slerp(frozen[i].q,hold)
        b.scale.lerp(frozen[i].s,hold)
      }
    }
    if(action&&!recovery){
      ribbon??=makeRibbon(root)
      if(action.kind==='long')trace.set(0,0,-.115).applyQuaternion(limb.foot.quaternion).add(limb.foot.position)
      else if(item)trace.set(0,tips[item],0).applyQuaternion(model.quaternion).add(model.position)
      else trace.copy(limb.hand.position)
    }
    const hue=action?.kind==='long'?0x70deff:item?colors[item]:0xffb840
    ribbon?.(time,!recovery&&action&&progress<.71?action.id:null,trace,hue,light,lowFlash)
  }
  return pose
}
