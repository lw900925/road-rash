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

export function addSky(group:Group, noise:DataTexture, dusk:{value:number}) {
  const material = new ShaderMaterial({
    uniforms:{ noiseTex:{value:noise}, dusk },
    vertexShader:horizonVertex, fragmentShader:horizonFragment,depthWrite:false
  })
  const sky = new Mesh(new PlaneGeometry(2,2),material)
  sky.name = '夕阳与远山'
  sky.frustumCulled = false
  sky.renderOrder = 70
  group.add(sky)
  return () => {group.remove(sky);sky.geometry.dispose();material.dispose()}
}
