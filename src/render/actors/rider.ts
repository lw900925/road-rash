import { Group, Material, Mesh, Quaternion, Vector3 } from 'three'
import type { Snapshot } from '../../core/types'
import { colors, tips, type Equipment } from './gear'
import { makeRibbon } from '../effects/ribbon'
import { mounts } from './bike-fit'
import { group, mesh, signs, v } from './shapes'
import { boot, glove, helmet, jacket, sleeve, trousers } from './suit'

type Rider=Snapshot['riders'][number]
const up=v(0,1,0)
const arm=[.308,.28] as const
const leg=[.434,.407] as const
export const ease=(n:number)=>{
  const t=Math.min(1,Math.max(0,n))
  return t*t*(3-2*t)
}

/** 极短和超出伸展范围的目标也沿同一方向弯折，避免把肘膝甩到模型外。 */
function joint(out:Vector3,a:Vector3,b:Vector3,hint:Vector3,axis:Vector3,upper:number,lower:number){
  const d=axis.subVectors(b,a).length()
  axis.divideScalar(Math.max(.001,d))
  const safe=Math.min(upper+lower,Math.max(Math.abs(upper-lower)+.012,d))
  const x=(upper*upper-lower*lower+safe*safe)/(2*safe)
  const y=Math.sqrt(Math.max(0,upper*upper-x*x))
  hint.addScaledVector(axis,-hint.dot(axis)).normalize()
  out.copy(a).addScaledVector(axis,x*d/safe).addScaledVector(hint,y)
}

function poseSegment(segment:Mesh,origin:Vector3,end:Vector3,axis:Vector3){
  axis.subVectors(end,origin)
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
  // 命中暂留躯干和出招一侧的末端。其余手脚每帧继续追随握把和脚踏。
  const bones=[body,head,model,...limbs.flatMap(l=>[l.hand,l.foot])]
  const frozen=bones.map(b=>({p:b.position.clone(),q:b.quaternion.clone()}))
  let heldAt=-Infinity, heldAction:number|undefined, race=-1
  const shoulder=v(), hip=v(), elbow=v(), knee=v(), hint=v(), axis=v(), target=v()
  const bootTip=v(0,-.057,-.175), swingTip=v(), turnTool=new Quaternion()
  function pose(r:Rider,rack:Group,time:number,hit:boolean,impact:Vector3|undefined,
      mountSide:number,raceId:number,light:boolean,lowFlash:boolean){
    const {saddle,grip,footpeg,bend:rest}=mounts[r.bike]
    const recovery=r.recovery
    const t=recovery?ease(recovery.elapsed/Math.max(.001,recovery.duration)):0
    const roll=recovery?.phase==='roll', rise=recovery?.phase==='rise'
    const mounting=recovery?.phase==='mount', running=recovery?.phase==='run'
    const walk=running?1:0
    const standing=rise?t:running?1:mounting?1-ease((t-.31)/.56):0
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
    const reach=action?ease(progress/.28)*(1-ease((progress-.5)/.5)):0
    const punch=action?.kind==='short'?reach:0
    const kick=action?.kind==='long'?reach:0
    const chamber=action?.kind==='long'?Math.sin(Math.PI*progress):0
    const weight=Math.min(1,Math.max(-1,r.lean))*Number(!recovery)
    const airborne=recovery?0:ease((r.h-.02)/.44)
    const landing=airborne*ease(-r.vy/6)
    const recoil=Math.min(1,Math.max(r.stun, r.hitCooldown)*3)
    const bend=rest+Math.min(1,r.speed/68)*.18+(r.boosting?.1:0)-.21*punch-.24*recoil
      -.23*airborne+.15*landing+.07*r.throttle-.08*r.brake
    // 步态沿跑动经过的距离推进。上车开始时保留同一步的脚位。
    const stride=recovery?Math.hypot(recovery.person.s-recovery.start.s,recovery.person.d-recovery.start.d)*2*Math.PI/2.62:0
    const swing=Math.sin(stride)*(mounting?standing:walk)
    const mountArc=mounting?ease(t/.43)*(1-ease((t-.48)/.52)):0
    const tilt=roll?(-Math.PI*2*t):0
    const riding=1-standing-fallen
    const shift=weight*.078+direction*(.085*punch-.04*kick)
    const hipY=saddle[1]+.095+(r.bike==='eagle'?.16:.098)*airborne-.055*landing
    body.position.set(shift*riding+mountSide*.22*mountArc,
      riding*hipY+standing*(.904+.052*Math.abs(swing))+.265*fallen+.19*mountArc+(roll?.49*Math.sin(Math.PI*t):0),
      (saddle[2]+.045*weight*weight+.065*airborne)*riding)
    body.rotation.set(-bend*riding-.207*standing-.93*fallen+tilt,-.34*direction*punch-.14*swing-.18*warning,
      -weight*.142-.24*direction*punch+.18*kick*direction-.67*fallen-.26*mountArc*mountSide,'YXZ')
    head.rotation.set(bend*.87*riding+.14*standing,.28*direction*reach-.19*weight-.34*warning,.32*weight)
    const anchor=(out:Vector3,x:number,y:number,z:number)=>out.set(x,y,z).applyQuaternion(body.quaternion).add(body.position)
    for(const {s,hand,foot} of limbs){
      anchor(shoulder,s*.2,.422,0)
      anchor(hip,s*.107,0,.02)
      const wrist=hand.position.set(...grip(s)).applyQuaternion(rack.quaternion).add(rack.position)
      const ankle=foot.position.set(...footpeg(s)).addScaledVector(up,.089)
      ankle.z+=.047
      const forward=s*swing
      const handReach=s===direction?punch:0, legReach=s===direction?kick:0
      hand.rotation.set(-.24,.18*s,handReach*s*1.2)
      foot.rotation.set(.054+.49*forward+.09*landing,
        -s*(.06+1.39*legReach),s*(.24*legReach+.17*chamber*Number(s===direction)),'YXZ')
      if(handReach){
        const sweep=item?Math.sin((progress-.37)*Math.PI*2):0
        const lift=item?-.17*sweep:.038
        target.copy(shoulder).add(axis.set(s*(item?.51:.561),lift,-.082+.17*sweep))
        if(impact&&!item){
          axis.copy(impact).sub(shoulder).clampLength(0,.595)
          target.copy(shoulder).add(axis)
        }
        wrist.lerp(target,handReach)
      }
      if(s===direction&&chamber){
        // 先屈膝，脚跟转向对手。回摆先收小腿，脚尖绕过车壳再回脚踏。
        target.copy(hip).add(axis.set(s*(.47+.28*legReach),
          .025+.13*chamber-.22*legReach,.07-.15*legReach+.13*ease((progress-.48)/.52)))
        if(impact){
          swingTip.copy(bootTip).applyQuaternion(foot.quaternion)
          axis.copy(impact).sub(swingTip).sub(hip).clampLength(0,.829)
          target.copy(hip).add(axis)
        }
        ankle.lerp(target,Math.max(legReach,chamber*.64))
      }
      if(s===warning)wrist.add(axis.set(s*.127,.213,.272))
      if(standing){
        const step=mounting?1-ease(t/.22):walk
        const lifted=Math.max(0,Math.cos(stride)*s)*step
        // 落脚时 Z 位移反向抵消身体前移，摆动腿在空中收回。
        const phase=Math.atan2(s*Math.sin(stride),-s*Math.cos(stride))
        const dz=Math.abs(phase)<.94?-phase*2.62/(2*Math.PI):-.487*Math.sin(phase)
        target.copy(shoulder).add(axis.set(s*.104,-.286+.12*forward,.322*forward-.152))
        wrist.lerp(target,mounting?1-ease(t/.42):standing)
        const support=mounting&&s===mountSide
        const plant=support?1-ease((t-.58)/.37):standing
        ankle.lerp(target.set(s*.123+(support?mountSide*.31*ease(t/.42):0),
          .09+.26*lifted+.05*Math.abs(forward)*step,dz*step+.072),plant)
      }
      if(fallen){
        wrist.lerp(anchor(target,s*.302,.414,-.328),fallen)
        ankle.lerp(anchor(target,s*.204,-.443,-.174),fallen)
        ankle.y=Math.max(.113,ankle.y)
        wrist.y=Math.max(.073,wrist.y)
      }
      if(mounting&&s!==mountSide){
        // 跨车的内侧脚先游至车尾，再抬过尾罩。外侧脚留在原地支撑到落座。
        ankle.x+=mountSide*.21*mountArc*(1-ease((t-.37)/.32))
        ankle.y+=Math.max(0,saddle[1]+.39-ankle.y)*mountArc
        ankle.z+=.49*mountArc
        foot.rotateX(-.43*mountArc)
      }
    }
    const limb=limbs[direction<0?0:1]
    if(carrying){
      const sweep=ease((progress-.05)/.49)
      const amplitude=item==='bat'?1.76:item==='chain'?1.47:1.25
      model.rotation.set(.34-.73*sweep,direction*(.35-.71*sweep),
        -direction*(.33+amplitude*sweep*(1-ease((progress-.56)/.44))),'YXZ')
    }
    if(carrying&&impact&&item){
      model.position.copy(limb.mount.position).applyQuaternion(limb.hand.quaternion).add(limb.hand.position)
      target.copy(impact).sub(model.position).normalize()
      axis.copy(up).applyQuaternion(model.quaternion)
      const turn=axis.angleTo(target)
      hint.copy(axis).lerp(target,Math.min(1,.36/Math.max(.001,turn))).normalize()
      model.quaternion.premultiply(turnTool.setFromUnitVectors(axis,hint))
    }
    if(hit&&!recovery){
      heldAt=time
      heldAction=action?.id
      for(const [i,b] of bones.entries()){
        frozen[i].p.copy(b.position)
        frozen[i].q.copy(b.quaternion)
      }
    }
    if(recovery || action?.id!==heldAction || time<heldAt)heldAt=-Infinity
    if(time-heldAt<.105){
      const hold=1-ease((time-heldAt-.04)/.065)
      for(const [i,b] of bones.entries()){
        if(i>=2&&!(punch&&(b===model||b===limb.hand))&&!(kick&&b===limb.foot))continue
        b.position.lerp(frozen[i].p,hold)
        b.quaternion.slerp(frozen[i].q,hold)
      }
    }
    for(const {s,hand,foot,upper,lower,thigh,shin} of limbs){
      anchor(shoulder,s*.2,.422,0)
      anchor(hip,s*.107,0,.02)
      joint(elbow,shoulder,hand.position,hint.set(s*.55,-.84,.71),axis,...arm)
      const kicking=s===direction?Math.max(chamber,kick):0
      joint(knee,hip,foot.position,hint.set(s*(.23+.38*kicking),.1+.48*kicking,-1),axis,...leg)
      if(recovery){
        knee.y=Math.max(.09,knee.y)
        elbow.y=Math.max(.092,elbow.y)
      }
      poseSegment(upper,shoulder,elbow,axis)
      poseSegment(lower,elbow,hand.position,axis)
      poseSegment(thigh,hip,knee,axis)
      poseSegment(shin,knee,foot.position,axis)
    }
    if(carrying)model.position.copy(limb.mount.position).applyQuaternion(limb.hand.quaternion).add(limb.hand.position)
    if(action&&!recovery){
      ribbon??=makeRibbon(root)
      if(action.kind==='long')trace.copy(bootTip).applyQuaternion(limb.foot.quaternion).add(limb.foot.position)
      else if(item)trace.set(0,tips[item],0).applyQuaternion(model.quaternion).add(model.position)
      else trace.copy(limb.hand.position)
    }
    const hue=action?.kind==='long'?0x70deff:item?colors[item]:0xffb840
    ribbon?.(time,!recovery&&action&&progress<.71?action.id:null,trace,hue,light,lowFlash)
  }
  return pose
}
