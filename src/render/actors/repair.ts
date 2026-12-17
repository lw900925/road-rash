import { DoubleSide, MeshBasicMaterial, type Scene } from 'three'
import { REPAIR_REACH } from '../../core/actions/supplies'
import { PLAYER, type RepairPoint, type Road, type Snapshot, type Vec } from '../../core/types'
import { group, mesh, Parts, signs, type XYZ } from './shapes'

const amber=0xffaf17, cream=0xfff4cf, ink=0x141f36, steel=0x647284

/** 扳手的开口和尾孔均用深色衬底区分。 */
function wrench(p:Parts, x:number, y:number, z:number, size:number) {
  const point=(along:number, across:number):XYZ=>[
    x+(along-across)*size*Math.SQRT1_2, y+(along+across)*size*Math.SQRT1_2, z
  ]
  p.rod(cream,point(-.39,0),point(.25,0),size*.092)
  function disk(along:number, radius:number, color:number, depth:number) {
    const [a,b]=point(along,0)
    p.rod(color,[a,b,z+depth],[a,b,z+depth+.015],radius*size,radius*size,12)
  }
  disk(-.38,.16,cream,0)
  disk(-.38,.069,ink,.024)
  disk(.27,.246,cream,.012)
  p.face(ink,[[.19,0],[.26,-.115],[.55,-.115],[.55,.115],[.26,.115]].map(([u,v])=>{
    const [a,b]=point(u,v)
    return [a,b,z+.042]
  }))
}

// 路肩预告牌先给出可恢复的耐久，下方箭头指向所在侧线。
function advanceSign(side:number){
  const p=new Parts()
  for(const k of signs){
    p.box(steel,[k*1.48,-1.88,-.11],[.12,3.9,.18])
    p.box(cream,[k*1.48,-1.48,-.09],[.13,.24,.2])
  }
  p.box(ink,[0,0,0],[4.65,2.22,.16])
  p.box(amber,[0,0,.09],[4.55,2.12,.04])
  p.box(ink,[0,.24,.13],[4.39,1.49,.04])
  wrench(p,-1.25,.26,.17,1.4)
  p.box(amber,[-.2,.25,.19],[.57,.13,.04])
  p.box(amber,[-.2,.25,.19],[.13,.57,.04])
  // 七段数字 25
  for(const [x,dir] of [[.59,1],[1.52,-1]]){
    for(const y of [-.29,.25,.79])p.box(cream,[x,y,.19],[.68,.13,.04])
    for(const k of signs)p.box(cream,[x+.278*k*dir,.25+.27*k,.19],[.13,.54,.04])
  }
  for(let i=-4;i<=4;i++)for(const k of signs)
    p.rod(ink,[i*.46-side*.065,-.78+k*.15,.135],[i*.46+side*.078,-.78,.135],.052)
  return p.geometry()
}

function beacon(){
  const p=new Parts()
  // 和闪电瓶使用相同的断口光环与双箭头。琥珀色区分维修，开口朝右上。
  for(const k of signs){
    const arc=(angle:number):XYZ=>[k*.65*Math.cos(angle),.66*Math.sin(angle),-.04]
    for(let i=-5;i<5;i++)p.rod(amber,arc(i*.173),arc((i+1)*.173),.028,.028,6)
    for(const y of [-.685,-.835])p.rod(y===-.685?cream:amber,[k*.235,y,.04],[0,y-.105,.04],.032)
  }
  p.rod(ink,[0,0,0],[0,0,.05],.547,.547,16)
  p.rod(amber,[0,0,.05],[0,0,.065],.521,.521,16)
  p.rod(ink,[0,0,.065],[0,0,.08],.48,.48,16)
  wrench(p,0,0,.105,.84)
  return p.geometry()
}

/** 每块漆面按独立里程贴合路面。两侧白边内缘对应模拟使用的通过范围。 */
function lanePaint(road:Road, point:RepairPoint, origin:Vec){
  const paint=new Parts()
  function pos(s:number, offset:number, lift:number):XYZ{
    const {center,right}=road.sample(point.s+s)
    const d=point.d+offset
    return [center.x-origin.x+d*right.x,center.y-origin.y+d*right.y+lift,center.z-origin.z+d*right.z]
  }
  const edge=REPAIR_REACH
  for(let i=-22;i<4;i+=2){
    const strip=(a:number,b:number,color:number,h:number)=>paint.face(color,
      [pos(i,a,h),pos(i,b,h),pos(i+2,b,h),pos(i+2,a,h)])
    strip(-edge,edge,0x26324a,.025)
    for(const k of signs){
      strip(k*edge,k*(edge+.09),cream,.028)
      strip(k*(edge+.09),k*(edge+.19),i%4===0?amber:ink,.028)
    }
    if(i<0 && i%8===-4)for(const k of signs){
      paint.face(amber,[pos(i,k*.72,.043),pos(i+.62,k*.72,.043),pos(i+1.9,0,.043),pos(i+1.28,0,.043)])
    }
  }
  paint.face(cream,[pos(-.25,-edge,.045),pos(-.25,edge,.045),pos(.25,edge,.045),pos(.25,-edge,.045)])
  return paint.geometry()
}

export function createRepairMarkers(scene:Scene,road:Road){
  const root=group(scene,'长途维修')
  const material=new MeshBasicMaterial({vertexColors:true,toneMapped:false,side:DoubleSide})
  let badge:ReturnType<typeof beacon>|undefined
  function build(point:RepairPoint){
    const stand=group(root,'维修站 '+point.id)
    stand.visible=false
    const side=Math.sign(point.d)||1
    const before=road.sample(point.s-120), here=road.sample(point.s)
    const sign=mesh(stand,'维修预告牌',advanceSign(side),material)
    sign.position.copy(before.center).addScaledVector(before.right,side*(before.width/2+before.shoulder+2.45))
    sign.position.y+=3.4
    sign.rotation.y=-before.heading
    // 先减去本站中心，再转成 GPU 顶点。长距离行驶后仍能分辨地面的厘米级箭头。
    const paint=mesh(stand,'维修侧线',lanePaint(road,point,here.center),material)
    paint.position.copy(here.center)
    const icon=mesh(stand,'维修扳手',badge??=beacon(),material)
    icon.position.copy(here.center).addScaledVector(here.right,point.d)
    icon.rotation.y=-here.heading
    const base=icon.position.y
    return {point,stand,sign,paint,icon,base}
  }
  const stops=road.endless ? [] : (road.repairs??[]).map(build)
  function release({stand,sign,paint}:ReturnType<typeof build>){
    stand.removeFromParent()
    sign.geometry.dispose()
    paint.geometry.dispose()
  }
  const visible=(gap:number)=>gap>=-18 && gap<490
  let disposed=false
  function update(state:Snapshot){
    if(disposed)return
    const here=state.riders[PLAYER].s
    if(road.endless){
      // 每 8 公里一处，视野内最多一站。只复用扳手模型，侧线和路牌随本站离场释放。
      const next=state.repairs.find(point=>visible(point.s-here))
      if(next?.id!==stops[0]?.point.id){
        if(stops.length)release(stops.pop()!)
        if(next)stops.push(build(next))
      }
    }
    for(const {point,stand,icon,base} of stops){
      const gap=point.s-here
      stand.visible=visible(gap)
      if(!stand.visible) continue
      icon.visible=gap>=0 && !state.repairs.find(p=>p.id===point.id)?.claimed.includes(PLAYER)
      icon.position.y=base+1.25+.055*Math.sin(state.time*4)
    }
  }
  function dispose(){
    if(disposed)return
    disposed=true
    root.removeFromParent()
    for(const stop of stops)release(stop)
    stops.length=0
    badge?.dispose()
    material.dispose()
  }
  return {update,dispose}
}
