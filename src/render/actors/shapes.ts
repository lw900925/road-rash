import {
  BufferGeometry, Color, Float32BufferAttribute, Group, Material, Mesh, Object3D,
  Vector3,
} from 'three'

export type XYZ = [number, number, number]
type Ring = [number, number, number, number, number?] // z, y, 半宽, 半高, 横向偏移
const tau = Math.PI * 2
export const v = (x=0,y=0,z=0) => new Vector3(x,y,z)
export const ivory = 0xfff0ce, graphite = 0x1e2231, rubber = 0x101422, steel = 0xa6a9af
export const chrome = 0xe2dfd4, coal = 0x070b13, gold = 0xffa623, visor = 0x102737
export const signs = [-1,1] as const

/** 以部件为单位批量生成顶点。所有形状都使用本地几何数据和顶点颜色，无外部贴图。 */
export class Parts {
  private readonly positions:number[]=[]
  private readonly colors:number[]=[]
  private readonly indices:number[]=[]
  private readonly ink=new Color()

  private point(color:number, x:number,y:number,z:number, gain=1) {
    this.ink.setHex(color)
    this.positions.push(x,y,z)
    this.colors.push(this.ink.r*gain, this.ink.g*gain, this.ink.b*gain)
    return this.positions.length/3-1
  }

  face(color:number, points:XYZ[],gain=1) {
    const start=this.positions.length/3
    for (const p of points) this.point(color,...p,gain)
    for(let i=2;i<points.length;i++) this.indices.push(start,start+i-1,start+i)
  }

  box(color:number, at:XYZ, size:XYZ,gain=1) {
    const [x,y,z]=at,[w,h,l]=size.map(n=>n/2)
    this.loft(color,[[z-l,y,w,h,x],[z+l,y,w,h,x]],0,gain)
  }

  /** 车体纵切面，沿 -Z 到 +Z 排列。切角宽度为截面半径的比例。 */
  loft(color:number, rings:Ring[], bevel=.32, gain=1) {
    const sides=bevel===0 ? 4 : 8
    const slice=([z,y,w,h,x=0]:Ring):XYZ[] => {
      const a=w*(1-bevel), b=h*(1-bevel)
      if(!bevel) return [[x-w,y-h,z],[x+w,y-h,z],[x+w,y+h,z],[x-w,y+h,z]]
      return [[x-a,y-h,z],[x+a,y-h,z],[x+w,y-b,z],[x+w,y+b,z],
        [x+a,y+h,z],[x-a,y+h,z],[x-w,y+b,z],[x-w,y-b,z]]
    }
    let prev=slice(rings[0])
    this.face(color,prev.slice().reverse(),gain)
    for(let i=1;i<rings.length;i++){
      const next=slice(rings[i])
      for(let j=0;j<sides;j++){
        const k=(j+1)%sides
        this.face(color,[prev[j],prev[k],next[k],next[j]],gain)
      }
      prev=next
    }
    this.face(color,prev,gain)
  }

  /** 各圈顶点按轴向组成右手系，可生成有连续法线的轮胎、关节、盔壳。 */
  private surface(rows:number, n:number, point:(i:number,angle:number)=>void) {
    const start=this.positions.length/3
    for(let i=0;i<rows;i++) for(let j=0;j<n;j++) {
      point(i,tau*j/n)
      if(!i) continue
      const a=start+(i-1)*n+j,b=start+(i-1)*n+(j+1)%n
      this.indices.push(a,b,b+n,a,b+n,a+n)
    }
  }

  /** 水平截面从下到上排列，适合盔壳、上衣和四肢。 */
  suit(color:number, rings:Ring[], n=12, gain=1) {
    this.surface(rings.length,n,(i,a)=>{
      const [z,y,w,d,x=0]=rings[i]
      this.point(color,x+w*Math.cos(a),y,z-d*Math.sin(a),gain)
    })
  }

  oval(color:number, center:XYZ, size:XYZ,n=12,gain=1) {
    const rings:Ring[]=[]
    for(let i=0;i<=n/2;i++){
      const a=i*tau/n-Math.PI/2
      rings.push([center[2],center[1]+size[1]*Math.sin(a),size[0]*Math.cos(a),size[2]*Math.cos(a),center[0]])
    }
    this.suit(color,rings,n,gain)
  }

  rod(color:number, base:XYZ, end:XYZ, radius:number, tip=radius, n=8,gain=1) {
    const a=v(...base), b=v(...end),axis=b.clone().sub(a).normalize()
    const x=v().crossVectors(axis, Math.abs(axis.x)<.95?v(1,0,0):v(0,1,0)).normalize()
    const y=v().crossVectors(axis,x)
    this.surface(2,n,(i,t)=>{
      const p=i?b:a, u=(i?tip:radius)*Math.cos(t),w=(i?tip:radius)*Math.sin(t)
      this.point(color,p.x+u*x.x+w*y.x,p.y+u*x.y+w*y.y,p.z+u*x.z+w*y.z,gain)
    })
    // 将封口与管壁拆开，避免端面法线混入轴身的高光。
    for(const i of [0,1]){
      const p=i?b:a, ring:XYZ[]=[]
      for(let j=0;j<n;j++){
        const t=j*tau/n
        ring.push(p.clone().addScaledVector(x,(i?tip:radius)*Math.cos(t)).addScaledVector(y,(i?tip:radius)*Math.sin(t)).toArray())
      }
      this.face(color,i?ring:ring.reverse(),gain)
    }
  }

  /** 轮子中心位于原点，轮轴为 X。 */
  wheelShell(color:number, profile:[number,number][],n=32) {
    this.surface(profile.length,n,(i,a)=>{
      const [x,r]=profile[i]
      this.point(color,x,r*Math.cos(a),r*Math.sin(a))
    })
  }

  geometry() {
    const geo=new BufferGeometry()
    geo.setAttribute('position',new Float32BufferAttribute(this.positions,3))
    geo.setAttribute('color',new Float32BufferAttribute(this.colors,3))
    geo.setIndex(this.indices)
    geo.computeVertexNormals()
    geo.computeBoundingSphere()
    return geo
  }
}

export function group(parent:Object3D,name:string,at:XYZ=[0,0,0]){
  const g=new Group()
  g.position.set(...at)
  g.name=name
  parent.add(g)
  return g
}

export function mesh(parent:Object3D, name:string, parts:Parts|BufferGeometry, material:Material){
  const m=new Mesh(parts instanceof Parts?parts.geometry():parts,material)
  m.name=name
  parent.add(m)
  return m
}
