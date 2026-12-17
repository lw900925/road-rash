import { BufferGeometry, DataTexture, DoubleSide, Float32BufferAttribute, ShaderMaterial } from 'three'
import type { Air } from './climate'
import type { Road } from '../../core/types'

/** 端点用绝对里程采样，邻块的最后一排和下一块的第一排完全一致。 */
export function surface(road:Road, start:number, end:number) {
  const pos:number[]=[], uv:number[]=[], widths:number[]=[], materials:number[]=[], idx:number[]=[]
  const stride = 13
  // 山路的地形裙边收窄，避免投到相邻的折返路上。桥面止于两侧路肩。
  const [far,mid,near,verge]=road.track==='highland'||road.track==='snow' ? [52,32,18,12] : [152,84,45,24]
  let lastBridge=false
  for(let s=start; s<=end; s+=2) {
    const sample=road.sample(s)
    const {center,right,width,shoulder,bridge,surface,zone} = sample
    const grip=sample.grip??(surface==='wet' ? .78 : surface==='ice' ? .54 : 1)
    const cliff=road.track==='snow' && /悬崖|窄路|山口/.test(zone)
    // 各主题只需一种特殊路段标记，霓虹为隧道，高原为桥面。
    const structure=road.track==='highland'?bridge:sample.tunnel
    const w = width/2
    const k = pos.length/3
    for(const d of [-far,-mid,-near,-verge,-w-shoulder,-w,0,w,w+shoulder,verge,near,mid,far]){
      const relief=Math.max(0,Math.abs(d)-15)
      const outside=d-(w+shoulder)
      const y = cliff && outside>0 ? -Math.min(70,outside*3.6) :
        relief*(.043*Math.cos(s*.027+d*.1)+.023*Math.sin(s*.051) + .012) -
        Math.min(1,Math.max(0,Math.abs(d)-w)/.8)*.024
      pos.push(center.x+right.x*d,center.y+right.y*d+y,center.z+right.z*d)
      // 纹理和虚线共用 12 公里周期，同一路块的两端保持连续插值。
      uv.push(d,road.endless && start>=12000?s-start+12000+start%12000:s)
      widths.push(w)
      materials.push(grip,Number(!!structure),shoulder,sample.weather??0)
    }
    if(s!==start)for(let j=k;j<k+stride-1;j++){
      if(lastBridge && (j<k+4||j>=k+8))continue
      idx.push(j-stride,j-stride+1,j, j,j-stride+1,j+1)
    }
    lastBridge=!!bridge
  }
  const g=new BufferGeometry()
  g.setAttribute('position',new Float32BufferAttribute(pos,3))
  g.setAttribute('uv',new Float32BufferAttribute(uv,2))
  g.setAttribute('halfWidth',new Float32BufferAttribute(widths,1))
  g.setAttribute('pavement',new Float32BufferAttribute(materials,4))
  g.setIndex(idx)
  return g
}

export const airShader=`
  uniform float dusk;
  uniform float visibility;
  uniform vec3 mist;
  vec3 dust(vec3 rgb, float depth) {
    float rate=clamp(depth/visibility,0.,1.);
    return mix(rgb, mist, mix(rate*rate, smoothstep(.035,1.,rate), .72));
  }`

export function makeSurfaceMaterial(map:DataTexture,air:Air,road:Road) {
  return new ShaderMaterial({
    side:DoubleSide,
    defines:{[(road.track??'sunset').toUpperCase()]:1},
    uniforms:{noiseTex:{value:map},...air,finish:{value:road.endless?-1000:road.length}},
    vertexShader:`
      attribute float halfWidth;
      attribute vec4 pavement;
      varying vec4 coating;
      varying vec3 st;
      varying vec3 toSurface;
      void main(){
        st=vec3(uv,halfWidth);
        coating=pavement;
        vec4 eye=modelViewMatrix*vec4(position,1.);
        toSurface=eye.xyz*mat3(viewMatrix);
        gl_Position = projectionMatrix * eye;
      }`,
    fragmentShader:airShader+`
      uniform sampler2D noiseTex;
      uniform float finish;
      varying vec4 coating;
      varying vec3 st;
      varying vec3 toSurface;
      float stripe(float x, float width, float blur) {
        return 1.-smoothstep(width-blur,width+blur,abs(x));
      }
      void main() {
        float x=st.x, d=abs(x), s=st.y, edge=d-st.z;
        vec2 p=vec2(x,s);
        vec3 viewDir=toSurface;
        float depth=length(viewDir);
        float blur=max(fwidth(x)*.65,.003);
        float fade=1.-smoothstep(85.,265.,depth);
        float spot=texture2D(noiseTex,p*.0095).g;
        float grit=texture2D(noiseTex,p*.245).r;
        float grain=texture2D(noiseTex,p*.061).b;
        float wet=1.-smoothstep(.78,1.,coating.x);
        float ice=1.-smoothstep(.54,.75,coating.x);
        vec3 color;
        if(edge<=0.) {
          // 沥青颗粒、四条车道磨损和接缝，夕阳高光只在远处变亮。
          float streak = texture2D(noiseTex,p*vec2(.103,.0005)).a;
          float rut=(d-st.z*.5);
          float wheel=abs(abs(rut)-st.z*.25)-.69;
          float wear = exp(-10.*wheel*wheel);
          float textureGrain=.034*(spot-.5)+.137*(grit-.5)+.071*(grain-.5)+.075*(streak-.5)-.044*wear;
          vec3 ivory=vec3(.96,.945,.91);
          #ifdef SUNSET
            color=mix(vec3(.212,.198,.245),vec3(.116,.104,.185),dusk)+textureGrain;
            float shine=exp(-13.*abs(normalize(viewDir).x-.22))*smoothstep(1.,26.,depth);
            color+=vec3(.545,.275,.105)*(.33+streak*.56+grain*.32)*shine*(1.-dusk*.7);
            color+=vec3(.147,.054,.008)*smoothstep(2.,88.,depth);
            ivory=mix(vec3(.98,.862,.696),vec3(.898,.781,.759),dusk);
          #elif defined(NEON)
            // 灯光被车辙和积水拉成纵向色带。反光先混合，最后覆盖完整的标线。
            float tunnel=coating.y;
            float pool=smoothstep(.27,.74,.38*spot+.62*grain);
            float ripple=texture2D(noiseTex,p*vec2(.04,.47)).a;
            float u=d/st.z+(ripple-.5)*.056+(grit-.5)*.04;
            float fixture=pow(.5+.5*cos(s*.273+sign(x)*1.4),3.);
            vec3 tint=x>0.?vec3(1.,.18,.58):vec3(.06,.88,1.);
            tint=mix(tint,vec3(.97,.64,.35),tunnel*.8);
            vec3 base=mix(vec3(.107,.118,.193),vec3(.055,.067,.135),wet);
            float gloss=(.36+.64*ripple)*(.34+.52*pool+.16*streak)*(.81+.26*coating.w);
            float spread=exp(-5.*abs(u-.77))+.23*exp(-7.*abs(u-.23));
            float lights=spread*(.28+.85*fixture)+.16*exp(-24.*abs(u-.87));
            color=base+.76*textureGrain+tint*lights*gloss*(.14+.86*wet);
            color+=vec3(.13,.19,.34)*smoothstep(2.,60.,depth)*(.36+.74*pool);
            ivory=vec3(.8,.94,1.);
          #elif defined(SNOW)
            // 冰膜颜色读取同一份连续抓地曲线，磨损与冰晶边纹在两档画质中都保留。
            float edgeSnow=smoothstep(-1.18,-.08,edge+.35*(grain-.5));
            float fissure=abs(texture2D(noiseTex,p*.09).a-.5);
            float crystal=1.-smoothstep(.002,.024,fissure);
            vec3 bare=mix(vec3(.208,.239,.284),vec3(.102,.183,.253),wet)+textureGrain;
            vec3 sheet=vec3(.235,.527,.707)+vec3(.25,.23,.18)*streak
              +(.24*(grain-.5)+.11*(spot-.5)+.26*textureGrain+.07*crystal-.067*wear);
            sheet+=vec3(.077,.13,.153)*smoothstep(2.,36.,depth)*grain;
            color=mix(bare,sheet,ice);
            color=mix(color,vec3(.83,.91,.973),edgeSnow*(.5+.25*grain));
          #else
            color=vec3(.248,.244,.248)+textureGrain;
            color+=vec3(.106,.087,.065)*smoothstep(2.,48.,depth);
            color+=vec3(.11,.054,.016)*smoothstep(-.88,.0,edge);
          #endif
          color*=1.-.18*smoothstep(-.82,0.,edge);
          float yellow = stripe(d-.121,.063,blur);
          float solid = stripe(edge+.18,.094,blur);
          float lane = stripe(rut,.083,blur) * step(mod(s+2.,10.),4.)*fade;
          #ifdef SNOW
            color=mix(color,vec3(.043,.158,.236),ice*(stripe(edge+.18,.19,blur)+stripe(d,.285,blur)));
          #endif
          color=mix(color,ivory,max(lane,solid)*(.85+.28*(grit-.5)));
          color=mix(color,vec3(1.,.628,.127),yellow*(.88+.20*(grit-.5)));
          // 起点、终点精确落在里程刻度上，方格随路面弯曲。
          float grid=min(abs(s-20.),abs(s-finish));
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
          float scatter=.125*(spot-.5)+.102*(grain-.5)+.14*(sand-.5);
          #ifdef NEON
            color=vec3(.087,.111,.174)+.38*scatter;
            color+=vec3(.13,.09,.14)*wet*grit;
          #elif defined(SNOW)
            color=vec3(.811,.88,.946)+.59*scatter+.082*(grit-.5);
            color=mix(color,vec3(.46,.537,.635)+.31*scatter,1.-smoothstep(.42,max(.5,coating.z),edge));
          #elif defined(HIGHLAND)
            color=mix(vec3(.745,.456,.289),vec3(.494,.436,.244),smoothstep(.3,.64,sand));
            color+=vec3(.18,.14,.1)*(grit-.5)+scatter;
            color=mix(color,vec3(.404,.405,.438)+.41*scatter,coating.y);
          #else
            color=mix(vec3(.708,.348,.174),vec3(.388,.183,.217),dusk)+vec3(.185,.162,.11)*(grit-.5)+scatter;
          #endif
          color=mix(color,color*.672,(1.-smoothstep(coating.z-.22,coating.z+.06,edge))*.78);
        }
        gl_FragColor=vec4(dust(color, depth),1.);
      }`
  })
}
