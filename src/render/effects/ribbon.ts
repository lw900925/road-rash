import {
  AdditiveBlending, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Float32BufferAttribute,
  Group, Mesh, MeshBasicMaterial, Vector3
} from 'three'

/** 车手局部坐标下的短轨迹，消除高速前进对挥动路径的拉伸。 */
export function makeRibbon(parent:Group){
  const count=14
  const positions=new Float32BufferAttribute(new Float32Array(count*9),3).setUsage(DynamicDrawUsage)
  const colors=new Float32BufferAttribute(new Float32Array(count*12),4).setUsage(DynamicDrawUsage)
  const geometry=new BufferGeometry()
  geometry.setAttribute('position',positions)
  geometry.setAttribute('color',colors)
  const indices:number[]=[]
  for(let i=0;i<count-1;i++) for(let row=0;row<2;row++){
    const k=i*3+row
    indices.push(k,k+3,k+4,k,k+4,k+1)
  }
  geometry.setIndex(indices)
  const band=new Mesh(geometry,new MeshBasicMaterial({
    vertexColors:true,transparent:true,blending:AdditiveBlending,side:DoubleSide,
    depthWrite:false,toneMapped:false,forceSinglePass:true
  }))
  band.name='动作弧光'
  band.frustumCulled=false
  band.visible=false
  parent.add(band)
  let actionId=-1, next=0, size=0, last=-Infinity
  const samples=Array.from({length:count},()=>({p:new Vector3(),time:0}))
  const tint=new Color()
  return (time:number,id:number|null,point:Vector3,color:number,light:boolean,lowFlash:boolean)=>{
    const life=light ? .086 : .116
    band.material.opacity=lowFlash ? .35 : 1
    if(time<last || time-last>life || (id!==null&&id!==actionId))size=0
    if(id!==null && (time>last || !size)){
      actionId=id
      tint.setHex(color)
      samples[next].p.copy(point)
      samples[next].time=last=time
      next=(next+1)%count
      size=Math.min(count,size+1)
    }
    if(light)size=Math.min(size,7)
    let n=0
    for(let j=0;j<size;j++){
      const {p,time:born}=samples[(next-1-j+count)%count]
      const fade=1-(time-born)/life
      if(fade<=0)break
      const w=(light?.106:.155)*fade
      const i=n*3
      // 窄亮边与透明彩带共用同一批顶点，由缓慢衰减的历史采样连成三角带。
      positions.setXYZ(i,p.x,p.y+w*.28,p.z)
      positions.setXYZ(i+1,p.x,p.y,p.z)
      positions.setXYZ(i+2,p.x*.93,p.y-w,p.z)
      colors.setXYZW(i,1,1,1,0)
      colors.setXYZW(i+1,.5+tint.r,.5+tint.g,.5+tint.b,.85*fade)
      colors.setXYZW(i+2,tint.r,tint.g,tint.b,0)
      n++
    }
    size=n
    band.visible=n>=2
    if(band.visible){
      geometry.setDrawRange(0,(n-1)*12)
      positions.needsUpdate=colors.needsUpdate=true
    }
  }
}
