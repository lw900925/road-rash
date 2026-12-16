import type { TrackId } from '../../core/types'
import type { Air } from './climate'
import {
  DataTexture, Group, LinearFilter, LinearMipmapLinearFilter,
  Mesh, PlaneGeometry, RepeatWrapping, ShaderMaterial
} from 'three'

// 云和路面共用有 mipmap 的平铺噪声，远处的碎石和细纹不会逐帧闪烁。
export function noiseMap() {
  const size = 256
  let seed = 496
  const pixels = new Uint8Array(size*size*4)
  for (let i = 0; i < pixels.length; i++) {
    seed = (Math.imul(seed,1664525)+1013904223) >>> 0
    pixels[i] = seed >>> 24
  }
  const map = new DataTexture(pixels, size, size)
  map.wrapS = map.wrapT = RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = LinearMipmapLinearFilter
  map.magFilter = LinearFilter
  map.needsUpdate = true
  return map
}

const horizonVertex = `
  varying vec3 direction;
  void main() {
    // 反投影到世界方向，与相机位置和 far 无关。
    vec2 xy = vec2(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1]);
    direction = vec3(xy,-1.) * mat3(viewMatrix);
    gl_Position = vec4(position.xy,1.,1.);
  }`

const horizonFragment = `
  uniform sampler2D noiseTex;
  uniform float dusk;
  varying vec3 direction;

  float haze(vec2 p) { return texture2D(noiseTex,p/256.).r; }
  float ridge(float x, float band) {
    return haze(vec2(x*4.,band)) * .064 +
           haze(vec2(x*13.,band)) * .051 +
           haze(vec2(x*42.,band)) * .016 +
           haze(vec2(x*136.,band)) * .004;
  }
  float butte(float x, float center, float width, float height) {
    return height*(1.-smoothstep(.68,1.,abs(x-center)/width));
  }

  void main() {
    vec3 ray = normalize(direction);
    float pitch = ray.y;
    float h = max(0., pitch);
    float x = atan(ray.x,-ray.z);
    vec3 sun = normalize(vec3(.22,.114-.070*dusk,-1.));
    float dist = length(ray-sun);

    // 桃橙地平线、玫瑰色薄云和蓝紫色天顶，随里程平滑入夜。
    vec3 air = mix(vec3(1.,.67,.33),vec3(.96,.405,.33),dusk);
    vec3 warm = mix(vec3(1.,.455,.31),vec3(.56,.26,.48), dusk);
    vec3 cool = mix(vec3(.21,.28,.54),vec3(.066,.085,.28),dusk);
    vec3 c = mix(air,warm,smoothstep(.015,.23,h));
    c = mix(c,cool, smoothstep(.055,.68,h));
    c += vec3(.15,.09,.05)*exp(-30.*dist*dist);
    vec2 p = vec2(x*3.8,h*32.);
    float cloud = haze(p + vec2(15.,10.))*.52 + haze(p*2.3)*.28 +
                  haze(p*5.4)*.13 + haze(p*12.5)*.07;
    float veil = smoothstep(.042,.21,h) * (1.-.45*dusk);
    c = mix(c, vec3(1.,.67,.41), smoothstep(.53,.65,cloud)*veil*.64);
    c = mix(c, vec3(.46,.22,.42), smoothstep(.64,.72,cloud)*veil*.57);
    float glow = exp(-11.*dist);
    c += vec3(.315,.42,.19)*glow;
    c += vec3(.10,.09,.055)*exp(-24.*abs(pitch-sun.y)-5.*dist);
    c = mix(c,mix(vec3(1.,.855,.47),vec3(1.,1.,.889),smoothstep(-.03,.04,pitch-sun.y)),
            1.-smoothstep(.068,.070,dist));
    // 远景山脊有不同尺度的细节，岩塔在地平线上留出日落缺口。
    float a = ridge(x,15.5)*1.6 + .01 - .066*exp(-20.*dist*dist);
    float b = ridge(x,84.5)*.94 - .01;
    b += max(butte(x,-.39,.11,.112),butte(x,-.25,.032,.091))+butte(x,.605,.073,.106)
       + butte(x,.79,.145,.074)+butte(x,.48,.02,.039);
    float farGlow = exp(-4.2*dist);
    vec3 light = vec3(.31,.212,.06)*farGlow;
    c = mix(c, mix(vec3(.855,.39,.297),vec3(.50,.23,.36),dusk)+light,
            1.-smoothstep(a-.001,a+.001,pitch));
    vec3 mid = mix(vec3(.653,.295,.305),vec3(.28,.157,.307),dusk)+light;
    mid += vec3(.19,.125,.06)*(1.-smoothstep(.0,.084,h));
    c = mix(c,mid,1.-smoothstep(b-.001,b+.001,pitch));
    float low = ridge(x,119.5)*.47-.021;
    c = mix(c,mix(vec3(.807,.436,.326),vec3(.345,.225,.36),dusk)+light*.5,
            1.-smoothstep(low-.001,low+.001,pitch));
    gl_FragColor = vec4(c,1.);
  }`

const alpineSky = `
  uniform sampler2D noiseTex;
  uniform vec3 mist;
  uniform float weather;
  varying vec3 direction;
  float noiseAt(vec2 p) { return texture2D(noiseTex,p/256.).g; }

  // 周向采样避免大角度折返时出现接缝。山脊、雪线和阴坡共享同一方向。
  float ridge(vec2 p, float band) {
    return noiseAt(p*4.+band)*.47+noiseAt(p*11.+band)*.3
      +noiseAt(p*25.+band)*.14+noiseAt(p*61.+band)*.09;
  }
  float peak(float phase){
    return abs(fract(phase)*2.-1.);
  }
  // 沿山脊按固定的角宽取差分，使低画质和预览下的山坡阴影保持一致。
  float incline(float phase,float radius){
    return (peak(phase+radius)-peak(phase-radius))/(4.*radius);
  }
  void main() {
    vec3 ray=normalize(direction);
    vec2 direction2=normalize(ray.xz);
    float pitch=ray.y;
    float angle=atan(ray.x,-ray.z)/6.2831853;
    #ifdef SNOW
      angle+=.137;
      float dist=length(ray-normalize(vec3(.31,.25,-1.)));
      vec3 sky=vec3(.14,.397,.661);
      vec3 dark=vec3(.196,.303,.445);
      vec3 light=vec3(.743,.82,.913);
      vec3 cap=vec3(.974,.976,1.);
    #else
      float dist=length(ray-normalize(vec3(-.4,.26,-1.)));
      vec3 sky=vec3(.049,.378,.699);
      vec3 dark=vec3(.411,.287,.31);
      vec3 light=vec3(.83,.464,.27);
      vec3 cap=vec3(.969,.721,.458);
    #endif
    vec3 c=mix(vec3(.927,.889,.793),sky,smoothstep(-.09,.49,pitch));
    float halo=exp(-9.*dist);
    c+=vec3(.48,.403,.24)*halo;
    c=mix(c,vec3(1.,1.,.933),1.-smoothstep(.036,.039,dist));

    vec2 cloudPoint=ray.xz/max(.08,pitch+.065);
    float cloud=ridge(cloudPoint*.43,128.);
    float cumulus=smoothstep(.486,.65,cloud);
    c=mix(c,vec3(.956,.967,.963),cumulus*smoothstep(.05,.2,pitch)*.88);

    float farRidge=.05+.215*ridge(direction2*1.45,6.);
    float crags=ridge(direction2*1.3,79.);
    float high=.027+.066*peak(angle*6.+.57)+.12*peak(angle*17.+.385)
      +.043*peak(angle*27.+.595)+.045*(crags-.5)+.014*peak(angle*103.);
    // 整数频率的峰线在方位角正负半周相接。沿山坡加宽的沟谷分出受光与背光面。
    vec2 p=direction2+vec2(.41,1.)*pitch;
    float ravine=ridge(p*1.17,112.);
    float strata=noiseAt(p*3.+pitch*95.);
    float slice=angle+.092*(pitch-.155)+.011*(ravine-.5);
    float gradient=.56*incline(slice*17.+.385,.025)+.24*incline(slice*27.+.595,.03)
      +.24*incline(slice*46.+.035*strata,.048)+.29*(crags-.5);
    float lit=smoothstep(-.57,.34,gradient);
    vec3 rock=mix(dark,light,.11+.77*lit)+.088*(strata-.5)+.075*(ravine-.5);
    #ifdef SNOW
      float snowline=.089+.081*ravine-.038*lit+.22*(high-.16);
      rock=mix(rock,mix(vec3(.524,.651,.82),cap,lit),
        smoothstep(snowline-.004,snowline+.004,pitch+.04*(strata-.5)));
      vec3 foothill=vec3(.301,.437,.571);
    #else
      rock=mix(rock,cap,.45*lit*smoothstep(high-.019,high+.003,pitch));
      vec3 foothill=vec3(.154,.293,.272);
    #endif
    c=mix(c,mix(mist,light,.38),1.-smoothstep(farRidge-.002,farRidge,pitch));
    c=mix(c,mix(rock,mist,.135+.5*(1.-smoothstep(.01,.155,pitch))),
        1.-smoothstep(high-.001,high+.001,pitch));
    float low=-.047+.176*ridge(direction2,143.)+.035*peak(angle*9.+.54);
    float forest=noiseAt(direction2*181.)*.007;
    vec3 flank=mix(foothill,mist,.29+.18*lit+.23*ravine);
    c=mix(c,flank,1.-smoothstep(low-.001,low+.001,pitch-forest));
    c=mix(c,mist,(1.-smoothstep(-.028,.106,pitch))*.86);
    c=mix(c,mist,weather*(.75-.15*smoothstep(.1,.4,pitch)));
    gl_FragColor=vec4(c,1.);
  }`

const citySky = `
  uniform sampler2D noiseTex;
  uniform vec3 mist;
  uniform float shelter;
  varying vec3 direction;
  float hash(float p){return fract(sin(p*44.813)*218.243);}
  vec3 towers(vec3 sky, float azimuth, float h, float layer) {
    float x=azimuth*layer;
    float id=floor(x);
    float off=abs(fract(x)-.5);
    float rnd=hash(id);
    float height=.052+.25*rnd*rnd;
    float spire=step(.67,rnd);
    float crown=height+.016*step(off,.31)+spire*.054*step(off,.032);
    vec3 tint=mix(vec3(.044,.086,.201),vec3(.149,.111,.287),hash(id+7.));
    float channel=hash(floor(x*5.)+floor(h*125.)*11.);
    float pane=step(.754,channel)*step(.5,fract(h*125.))*step(.38,fract(x*5.));
    tint+=vec3(.213,.524,.699)*pane*step(h,height-.012)*(1.-smoothstep(.001,.004,fwidth(h)));
    float led=step(abs(h-height-.007),.0025);
    tint+=mix(vec3(.76,.11,.44),vec3(.125,.74,.88),step(.35,rnd))*led;
    return mix(sky,mix(tint,mist,layer>160. ? .59 : .26),
      (1.-smoothstep(crown-.001,crown+.001,h))*step(off,.45));
  }
  void main(){
    vec3 ray=normalize(direction);
    float h=ray.y, azimuth=atan(ray.x,-ray.z)/6.2831853;
    vec3 c=mix(vec3(.548,.215,.428),vec3(.029,.043,.15),smoothstep(-.06,.32,h));
    float dist=distance(ray,normalize(vec3(.24,.253,-1.)));
    c+=vec3(.22,.36,.524)*exp(-9.*dist);
    c=mix(c,vec3(.71,.91,1.),1.-smoothstep(.035,.038,dist));
    vec2 p=ray.xz/max(.1,h+.1);
    float haze=texture2D(noiseTex,p*.017).g*.64+texture2D(noiseTex,p*.04).r*.36;
    c=mix(c,vec3(.176,.193,.333),smoothstep(.32,.72,haze)*.72);
    c=towers(c,azimuth,h,202.);
    c=towers(c,azimuth,h,108.);
    c=mix(c,mist,1.-smoothstep(-.05,.14,h));
    gl_FragColor=vec4(mix(c,mist,shelter*.25),1.);
  }`

export function addSky(group:Group, noise:DataTexture, air:Air, track:TrackId) {
  const fragmentShader=track==='sunset'?horizonFragment:track==='neon'?citySky:alpineSky
  const material = new ShaderMaterial({
    uniforms:{ noiseTex:{value:noise}, ...air }, defines:track==='snow'?{SNOW:1}:{},
    vertexShader:horizonVertex, fragmentShader,depthWrite:false
  })
  const sky = new Mesh(new PlaneGeometry(2,2),material)
  sky.name=track==='sunset'?'夕阳与远山':track==='neon'?'雨夜天际线':track==='snow'?'雪峰':'高原群山'
  sky.frustumCulled = false
  sky.renderOrder = 70
  group.add(sky)
  return () => {group.remove(sky);sky.geometry.dispose();material.dispose()}
}
