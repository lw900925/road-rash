import { BufferGeometry, DoubleSide, Float32BufferAttribute, ShaderMaterial, type Texture } from 'three'
import type { RoadSample } from '../../core/types'
import type { Air } from './climate'
import { airShader } from './surface'

type Point=[number,number,number]

export function propMaterial(atlas:Texture,air:Air){
  return new ShaderMaterial({
    side:DoubleSide,
    uniforms:{atlas:{value:atlas},...air},
    vertexShader:`
      attribute vec3 tint;
      varying vec3 rgb;
      varying vec2 sticker;
      varying float distanceToEye;
      void main(){
        sticker=uv;
        rgb=tint;
        vec4 eye=modelViewMatrix*vec4(position,1.);
        distanceToEye=length(eye.xyz);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:airShader+`
      uniform sampler2D atlas;
      varying vec3 rgb;
      varying vec2 sticker;
      varying float distanceToEye;
      void main(){
        vec3 color = sticker.x<0.?rgb:texture2D(atlas,sticker).rgb;
        color=mix(color,color*vec3(.57,.57,.84)+vec3(.025,.018,.074),dusk*(1.-smoothstep(.62,.96,color.g)));
        gl_FragColor = vec4(dust(color,distanceToEye),1.);
      }`
  })
}

/** 每个道路块合并成一个几何，重复柱体和线材按低面数拼接，避免单个物件单独绘制。 */
export class Batch {
  private points:number[]=[]
  private tint:number[]=[]
  private uv:number[]=[]
  private index:number[]=[]
  private base!:RoadSample

  at(sample:RoadSample){this.base=sample;return this}
  local(d:number,y:number,z=0):Point {
    const {center:c,right:r}=this.base
    return [c.x+r.x*d-r.z*z, c.y+y+r.y*d, c.z+r.z*d+r.x*z]
  }
  private corner(p:Point,c:number,k:number,u=-1,v=-1) {
    this.points.push(p[0],p[1],p[2])
    const l=k/255
    this.tint.push((c>>16)*l,((c>>8)&255)*l,(c&255)*l)
    this.uv.push(u,v)
  }
  quad(a:Point,b:Point,c:Point,d:Point,tint:number,k=1,tile=-1) {
    const i=this.points.length/3
    this.index.push(i,i+1,i+2,i,i+2,i+3)
    if(tile<0){
      this.corner(a,tint,k);this.corner(b,tint,k);this.corner(c,tint,k);this.corner(d,tint,k)
    }else{
      const u=(tile%2)*.5+.004,v=.75-Math.floor(tile/2)*.25+.004
      this.corner(a,tint,k,u,v);this.corner(b,tint,k,u+.492,v)
      this.corner(c,tint,k,u+.492,v+.242);this.corner(d,tint,k,u,v+.242)
    }
  }
  panel(d:number,y:number,z:number,w:number,h:number,tile:number) {
    const a=d-w/2,b=d+w/2
    this.quad(this.local(a,y,z),this.local(b,y,z),
      this.local(b,y+h,z),this.local(a,y+h,z),0xffffff,1,tile)
  }
  box(x:number,y:number,z:number,w:number,h:number,l:number,c:number) {
    const x0=x-w/2,x1=x+w/2,z0=z+l/2,z1=z-l/2
    const a=this.local(x0,y,z0),b=this.local(x1,y,z0),e=this.local(x0,y,z1),f=this.local(x1,y,z1)
    const A=this.local(x0,y+h,z0),B=this.local(x1,y+h,z0),E=this.local(x0,y+h,z1),F=this.local(x1,y+h,z1)
    this.quad(a,b,B,A,c,.84)
    this.quad(e,f,F,E,c,.98)
    this.quad(a,A,E,e,c,.69)
    this.quad(b,B,F,f,c,1.09)
    this.quad(A,B,F,E,c,1.23)
  }
  segment(a:Point,b:Point,r:number,c:number){
    const stroke=(x:number,y:number,z:number)=>{
      const offset=(v:Point,k:number):Point=>[v[0]+x*k,v[1]+y*k,v[2]+z*k]
      this.quad(offset(a,1),offset(b,1),offset(b,-1),offset(a,-1),c)
    }
    stroke(r,0,0)
    if(Math.abs(a[1]-b[1])>Math.abs(a[2]-b[2]))stroke(0,0,r)
    else stroke(0,r,0)
  }
  finish() {
    const g=new BufferGeometry()
    g.setIndex(this.index)
    g.setAttribute('position',new Float32BufferAttribute(this.points,3))
    g.setAttribute('tint',new Float32BufferAttribute(this.tint,3))
    g.setAttribute('uv',new Float32BufferAttribute(this.uv,2))
    return g
  }
}
