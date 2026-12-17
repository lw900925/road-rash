import {
  AdditiveBlending, Group, Mesh, MeshBasicMaterial, PlaneGeometry, type Texture
} from 'three'
import { PLAYER, type Road, type Snapshot } from '../../core/types'
import { group, Parts, signs, type XYZ } from './shapes'

const mint=0x14ffbd, ice=0xc1ffed, ink=0x052834

/** 正面用深色带衬出闪电。两侧的短弧留空，避免遮住背后的车辆。 */
function bottle(){
  const p=new Parts()
  function band(color:number,y:number,top:number,r:number,end=r){
    p.rod(color,[0,y,0],[0,top,0],r,end,16)
  }
  band(ink,-.5,-.425,.205,.256)
  band(0x00a999,-.425,.21,.256)
  band(mint,.21,.32,.256,.14)
  band(ink,.32,.41,.124)
  band(ice,.405,.48,.16)
  band(mint,.48,.506,.16,.132)
  band(ink,-.342,.138,.26)
  for(const y of [-.428,-.366,.154,.203])band(y===-.366||y===.154?ice:mint,y,y+.027,.265)
  // 瓶身左右亮边和两道带断口的能量环都与瓶体合在一次绘制里。
  for(const side of signs){
    p.rod(mint,[side*.222,-.311,.121],[side*.222,.119,.121],.026,.026,6)
    const arc=(a:number):XYZ=>[side*.527*Math.cos(a),.54*Math.sin(a),-.03]
    for(let i=-5;i<5;i++)p.rod(mint,arc(i*.173),arc((i+1)*.173),.022,.022,5)
    for(const y of [-.63,-.775])p.rod(y===-.63?ice:mint,[side*.19,y,0],[0,y-.09,0],.027,.027,6)
  }
  // 闪电的内折角分片绘制，背面剔除时每个面都朝向车手。
  p.face(ice,[[.051,.142,.272],[-.151,-.124,.272],[-.008,-.124,.272],[.113,.142,.272]],1.35)
  p.face(mint,[[-.063,-.34,.274],[.143,-.051,.274],[-.008,-.051,.274]],1.6)
  return p.geometry()
}

export function createNitroMarkers(root:Group,road:Road,map:Texture){
  const shape=bottle(), halo=new PlaneGeometry(2.13,2.13)
  const color=new MeshBasicMaterial({vertexColors:true,toneMapped:false})
  const glow=new MeshBasicMaterial({map,color:mint,transparent:true,depthWrite:false,
    blending:AdditiveBlending,toneMapped:false})
  function marker(){
    const anchor=group(root,'氮气补给')
    const icon=new Mesh(shape,color), light=new Mesh(halo,glow)
    icon.name='闪电氮气瓶'
    light.name='氮气光晕'
    light.position.z=-.28
    anchor.add(icon)
    icon.add(light)
    return {anchor,icon,s:NaN,d:NaN}
  }
  const slots:ReturnType<typeof marker>[]=[]
  const taken=new Set<number>()
  function update(state:Snapshot,lowFlash=false){
    const here=state.riders[PLAYER].s
    taken.clear()
    for(const v of state.nitroSupplies)if(v.claimed.includes(PLAYER))taken.add(v.id)
    let used=0
    for(const {s,d,id} of state.nitroSupplies){
      if(taken.has(id)||s<here-5||s>here+380)continue
      // 一组有多个可选位置，单独复用可见瓶的节点，领取后整组同时消失。
      const slot=slots[used++]??=marker()
      if(!slot.anchor.parent)root.add(slot.anchor)
      if(slot.s!==s||slot.d!==d){
        slot.s=s
        slot.d=d
        const lane=road.sample(s)
        slot.anchor.position.copy(lane.center).addScaledVector(lane.right,d)
        slot.anchor.rotation.set(0,-lane.heading,0)
        slot.anchor.rotateX(lane.slope)
      }
      slot.icon.position.y=1.105+.066*Math.sin(state.time*4.4+id)
    }
    glow.opacity=lowFlash ? .28 : .34+.11*Math.sin(state.time*6)
    for(let i=used;i<slots.length;i++)slots[i].anchor.removeFromParent()
  }
  function dispose(){
    for(const slot of slots)slot.anchor.removeFromParent()
    slots.length=0
    shape.dispose();halo.dispose();color.dispose();glow.dispose()
  }
  return {update,dispose}
}
