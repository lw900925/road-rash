import { AdditiveBlending, Group, Mesh, MeshBasicMaterial, type Material, type PlaneGeometry, type Texture } from 'three'
import { coal, group, ivory, mesh, Parts, signs, visor } from './shapes'

/** 大风挡、双色边箱及天线在警灯熄灭后仍改变轮廓。近远两种车模共用同一个组件。 */
export function makePatrol(frame:Group, paint:Material, ground:Mesh<PlaneGeometry,MeshBasicMaterial>, map:Texture){
  const kit=group(frame,'巡逻套件')
  const p=new Parts()
  p.loft(ivory,[[-.924,.798,.182,.085],[-.74,.832,.302,.186],[-.534,.867,.282,.155]])
  p.loft(visor,[[-.771,.968,.236,.024],[-.655,1.13,.236,.141],[-.572,1.232,.182,.054]])
  p.box(0xfeefbc,[0,.806,-.93],[.282,.071,.02],1.7)
  p.rod(coal,[.226,.876,.703],[.296,1.692,.882],.012,.005,5)
  p.rod(0xe9fbff,[.292,1.653,.874],[.296,1.692,.882],.018)
  for(const side of signs){
    const x=side*.271
    p.loft(ivory,[[.312,.661,.081,.122,x],[.426,.671,.114,.172,x],[.874,.66,.112,.17,x]],.2)
    p.box(0x1b468f,[x,.693,.658],[.234,.095,.449])
    p.box(0x223149,[x,.866,.696],[.229,.062,.359])
    for(const k of [-1,0,1]){
      const marker=0xfff6d2
      p.box(marker,[x+.059*k,.691+.018*(k===0?1:-1),.885],[.055,.04,.008],1.45)
      p.box(marker,[x+side*.116,.687+.018*(k===0?1:-1),.664+k*.075],[.008,.035,.06],1.25)
    }
    p.rod(coal,[x,.873,.747],[x,1.04,.763],.028)
  }
  mesh(kit,'巡逻边箱',p,paint)
  const lights=signs.map(side=>{
    const color=side<0?0xff251b:0x1a82ff
    const bulb=new Parts()
    bulb.oval(color,[side*.271,1.04,.764],[.097,.066,.09],8)
    bulb.box(color,[side*.254,.966,-.77],[.108,.069,.086])
    const lamp=new MeshBasicMaterial({vertexColors:true,toneMapped:false})
    mesh(kit,side<0?'红灯':'蓝灯',bulb,lamp)
    const pool=new Mesh(ground.geometry,new MeshBasicMaterial({
      map,color,transparent:true,depthWrite:false,blending:AdditiveBlending,toneMapped:false
    }))
    pool.name='警灯反光'
    pool.position.set(side*.33,.06,.009)
    pool.scale.set(1.06,.79,1)
    ground.add(pool)
    return {side,lamp,pool}
  })
  return (time:number,lean:number,active:boolean,near:boolean,lowFlash:boolean)=>{
    kit.rotation.z=-lean
    const pulse=.5+.5*Math.sin(time*10)
    for(const {side,lamp,pool} of lights){
      const gain=lowFlash?.44:side===1?pulse:1-pulse
      lamp.color.setScalar(active?.78+gain*1.26:.28)
      pool.visible=active&&near
      pool.material.opacity=.045+(lowFlash?.07:.29)*gain
    }
  }
}
