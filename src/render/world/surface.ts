import { BufferGeometry, DataTexture, DoubleSide, Float32BufferAttribute, ShaderMaterial } from 'three'
import type { Road } from '../../core/types'

/** 端点用绝对里程采样，邻块的最后一排和下一块的第一排完全一致。 */
export function surface(road:Road, start:number, end:number) {
  const pos:number[]=[], uv:number[]=[], widths:number[]=[], idx:number[]=[]
  const stride = 13
  for(let s=start; s<=end; s+=2) {
    const {center,right,width,shoulder} = road.sample(s)
    const w = width/2
    const k = pos.length/3
    for(const d of [-152,-84,-45,-24,-w-shoulder,-w,0,w,w+shoulder,24,45,84,152]){
      const relief=Math.max(0,Math.abs(d)-15)
      const y = relief*(.043*Math.cos(s*.027+d*.1)+.023*Math.sin(s*.051) + .012) -
        Math.min(1,Math.max(0,Math.abs(d)-w)/.8)*.024
      pos.push(center.x+right.x*d,center.y+y,center.z+right.z*d)
      uv.push(d,s)
      widths.push(w)
    }
    if(s!==start)for(let j=k;j<k+stride-1;j++){
      idx.push(j-stride,j-stride+1,j, j,j-stride+1,j+1)
    }
  }
  const g=new BufferGeometry()
  g.setAttribute('position',new Float32BufferAttribute(pos,3))
  g.setAttribute('uv',new Float32BufferAttribute(uv,2))
  g.setAttribute('halfWidth',new Float32BufferAttribute(widths,1))
  g.setIndex(idx)
  return g
}

export const airShader=`
  uniform float dusk;
  uniform float visibility;
  vec3 dust(vec3 rgb, float depth) {
    vec3 mist = mix(vec3(.846,.46,.343), vec3(.352,.228,.37), dusk);
    float rate=clamp(depth/visibility,0.,1.);
    return mix(rgb, mist, mix(rate*rate, smoothstep(.035,1.,rate), .72));
  }`

export function makeSurfaceMaterial(map:DataTexture,dusk:{value:number},visibility:{value:number}) {
  return new ShaderMaterial({
    side:DoubleSide,
    uniforms:{noiseTex:{value:map},dusk,visibility},
    vertexShader:`
      attribute float halfWidth;
      varying vec3 st;
      varying vec3 vWorld;
      void main(){
        st=vec3(uv,halfWidth);
        vWorld=position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader:airShader+`
      uniform sampler2D noiseTex;
      varying vec3 st;
      varying vec3 vWorld;
      float stripe(float x, float width, float blur) {
        return 1.-smoothstep(width-blur,width+blur,abs(x));
      }
      void main() {
        float x=st.x, d=abs(x), s=st.y, edge=d-st.z;
        vec2 p=vec2(x,s);
        vec3 viewDir=vWorld-cameraPosition;
        float depth=length(viewDir);
        float blur=max(fwidth(x)*.65,.003);
        float fade=1.-smoothstep(85.,265.,depth);
        float spot=texture2D(noiseTex,p*.0095).g;
        float grit=texture2D(noiseTex,p*.245).r;
        float grain=texture2D(noiseTex,p*.061).b;
        vec3 color;
        if(edge<=0.) {
          // 沥青颗粒、四条车道磨损和接缝，夕阳高光只在远处变亮。
          float streak = texture2D(noiseTex,p*vec2(.103,.0005)).a;
          float rut=(d-st.z*.5);
          float wheel=abs(abs(rut)-st.z*.25)-.69;
          float wear = exp(-10.*wheel*wheel);
          color=mix(vec3(.212,.198,.245),vec3(.116,.104,.185),dusk) +
                (.034*(spot-.5)+.137*(grit-.5)+.071*(grain-.5)+.075*(streak-.5)-.044*wear);
          float shine=exp(-13.*abs(normalize(viewDir).x-.22)) * smoothstep(1.,26.,depth);
          color += vec3(.545,.275,.105)*(.33+streak*.56+grain*.32)*shine*(1.-dusk*.7);
          color += vec3(.147,.054,.008)*smoothstep(2.,88.,depth);
          color *= 1.-.18*smoothstep(-.82,0.,edge);
          vec3 ivory=mix(vec3(.98,.862,.696),vec3(.898,.781,.759),dusk);
          float yellow = stripe(d-.121,.063,blur);
          float solid = stripe(edge+.18,.094,blur);
          float lane = stripe(rut,.083,blur) * step(mod(s+2.,10.),4.)*fade;
          color=mix(color,ivory,max(lane,solid)*(.85+.28*(grit-.5)));
          color=mix(color,vec3(1.,.628,.127),yellow*(.88+.20*(grit-.5)));
          // 起点、终点精确落在里程刻度上，方格随路面弯曲。
          float grid=min(abs(s-20.),abs(s-8000.));
          if(grid<.77 && edge<-.36) {
            float cell=mod(floor(x/.52)+floor((s+.78)/.52),2.);
            color=mix(color,mix(vec3(.11,.093,.137),ivory,cell),fade*.945);
          }
          if(s<15. && s>-6. && abs(d-1.55)<1.12) {
            float box=mod(s+(x<0.?3.6:.8)+2.8,5.6)-2.8;
            float line=max(stripe(box,.065,.024),stripe(abs(d-1.55)-1.,.06,.024)*step(-.52,box)*step(box,0.));
            color=mix(color,ivory,line*.77);
          }
        } else {
          float sand=texture2D(noiseTex,p*.001).r;
          color=mix(vec3(.708,.348,.174),vec3(.388,.183,.217),dusk)+
            vec3(.185,.162,.11)*(grit-.5)+.125*(spot-.5)+.102*(grain-.5)+.14*(sand-.5);
          color=mix(color,color*.672,(1.-smoothstep(1.18,1.46,edge))*.78);
        }
        gl_FragColor=vec4(dust(color, depth),1.);
      }`
  })
}
