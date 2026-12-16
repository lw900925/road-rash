import { Group, Mesh, MeshBasicMaterial, type BufferGeometry } from 'three'
import type { Item, Road, Snapshot } from '../../core/types'
import { chrome, coal, group, ivory, Parts, type XYZ } from './shapes'

export const colors = {bat:0xffac2b, baton:0x37ecff, chain:0xe77cff}
export const tips = {bat:.75, baton:.57, chain:.88}
export type Equipment = Record<Item,BufferGeometry>

/** 道具沿本地 Y 轴排列，补给上的小图形和骑手模型共用同一份几何。 */
function accessory(item:Item){
  const p=new Parts(), c=colors[item]
  if(item==='chain'){
    // 前后交错的彩色环节，末端保留一点弧度。
    for(let i=0;i<9;i++){
      const y=i*.098, z=.092*Math.sin(y*4)
      const point=(a:number):XYZ=>[Math.cos(a)*(i%2?.021:.046),y+Math.sin(a)*.076,z+(i%2?.035:0)*Math.cos(a)]
      for(let j=0;j<8;j++){
        p.rod(j<4?c:chrome,point(j*Math.PI/4),point((j+1)*Math.PI/4),.014,.014,4,1.35)
      }
    }
  } else {
    p.rod(coal,[0,-.1,0],[0,.2,0],.027)
    p.rod(c,[0,-.12,0],[0,-.085,0],.041)
    if(item==='bat'){
      p.rod(0xf88619,[0,.16,0],[0,.53,0],.027,.057,10)
      p.rod(c,[0,.53,0],[0,.72,0],.057,.057,10,1.35)
      p.oval(c,[0,.72,0],[.057,.032,.057],10)
      for(const y of [.42,.66])p.rod(ivory,[0,y,0],[0,y+.023,0],y>.6?.058:.054)
    }else{
      p.rod(0x164972,[0,.15,0],[0,.57,0],.043,.04)
      p.rod(c,[0,.15,0],[0,.18,0],.055,.055,10,1.8)
      p.rod(c,[0,.46,0],[0,.58,0],.045,.045,10,1.8)
      p.rod(chrome,[0,.24,0],[0,.27,0],.045)
      p.rod(0x2e93b7,[0,.23,0],[.15,.23,0],.03)
    }
  }
  return p.geometry()
}

export function equipment():Equipment {
  return { bat:accessory('bat'),baton:accessory('baton'),chain:accessory('chain') }
}

function token(item:Item){
  const p=new Parts(), c=colors[item]
  const corner=(i:number,r:number,z:number):XYZ=>[r*Math.sin(i*Math.PI/3),r*Math.cos(i*Math.PI/3),z]
  p.face(0x16213d,[5,4,3,2,1,0].map(i=>corner(i,.56,0)))
  for(let i=0;i<6;i++){
    p.rod(c,corner(i,.58,.01),corner(i+1,.58,.01),.046,.046,6,1.35)
    p.rod(ivory,corner(i,.505,.03),corner(i+.29,.475,.03),.012,.012,5)
  }
  // 下缘的双箭头把悬浮补给与实际拾取位置对齐。
  for(const h of [-.64,-.8])for(const side of [-1,1]){
    p.rod(c,[side*.22,h,.01],[0,h-.11,.01],.029,.029,5,1.5)
  }
  return p.geometry()
}

export function createSupplies(root:Group, road:Road, shapes:Equipment){
  const tokens={bat:token('bat'),baton:token('baton'),chain:token('chain')}
  const material=new MeshBasicMaterial({vertexColors:true,toneMapped:false})
  const active=new Map<number,{parent:Group; badge:Group; item:Item}>()
  function update(s:Snapshot){
    const here=s.riders[0].s
    for(const [id,node] of active) {
      if(!s.supplies.some(v=>v.id===id&&v.item===node.item&&v.s>=here-10&&v.s<=here+380)){
        node.parent.removeFromParent()
        active.delete(id)
      }
    }
    for(const supply of s.supplies){
      const {s:at,d,id,item}=supply
      if(at<here-10||at>here+380)continue
      let slot=active.get(id)
      if(!slot){
        const parent=group(root,'补给-'+id), badge=group(parent,'补给标记')
        badge.add(new Mesh(tokens[item],material))
        const icon=new Mesh(shapes[item],material)
        icon.name='图标-'+item
        icon.rotation.z=-.65
        const scale=.77/(tips[item]+.11)
        icon.scale.set(scale*1.65,scale,scale)
        icon.position.set(-.176,-.232,.09)
        badge.add(icon)
        const {center,right,heading,slope}=road.sample(at)
        parent.position.copy(center).addScaledVector(right,d)
        parent.rotation.set(0,-heading,0)
        parent.rotateX(slope)
        slot={parent,badge,item}
        active.set(id,slot)
      }
      slot.badge.position.y=1.14+.063*Math.sin(s.time*4.2+id)
    }
  }
  function dispose(){
    for(const slot of active.values())slot.parent.removeFromParent()
    active.clear()
    for(const geo of Object.values(tokens))geo.dispose()
    material.dispose()
  }
  return {update,dispose}
}
