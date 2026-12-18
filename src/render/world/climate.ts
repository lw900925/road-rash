import {
  BufferGeometry, Color, DirectionalLight, Float32BufferAttribute, Fog, HemisphereLight,
  LineSegments, Points, ShaderMaterial, type Group, type Scene
} from 'three'
import type { Road, RoadSample, Snapshot, TrackId } from '../../core/types'
import { renderBudgets, type RenderQuality } from '../quality'

// 人物用 Three.js 的线性光照。道路和景物的自定义材质直接输出显示颜色，雾色需做同样的转换。
const skies = {
  sunset:   {sky:0xffe7c9, ground:0x9882aa, sun:0xffbe83, fill:0xc0cdea, haze:0xe3875b, cloud:0x5f3d61},
  neon:     {sky:0xb0d5ff, ground:0x77538e, sun:0x899efc, fill:0xffafd9, haze:0x484071, cloud:0x414776},
  highland: {sky:0xe2f4ff, ground:0xc59472, sun:0xffdfa0, fill:0xccddf3, haze:0xcbb9b1, cloud:0xe3cda9},
  snow:     {sky:0xdaedff, ground:0xa4bddb, sun:0xffedcf, fill:0xc4dcfe, haze:0xa8c4db, cloud:0xd2dfea}
}

export type Air = {
  mist:{value:Color}; dusk:{value:number}; visibility:{value:number}
  weather:{value:number}; shelter:{value:number}
}

const clamp = (x:number)=>Math.max(0, Math.min(1,x))

/** 只在下雨、下雪的赛道各建一次。随机起点固定，位置由本局的模拟时间和里程决定。 */
function precipitation(root:Group,track:TrackId,air:Air) {
  if(track!=='snow' && track!=='neon')return
  const rain=track==='neon'
  let seed=13419
  function random(){
    seed=(Math.imul(1664525,seed)+1013904223)>>>0
    return seed/4294967296
  }
  const positions:number[]=[]
  for(let i=0;i<renderBudgets.full.weather;i++){
    const x=random(),y=random(),z=random()
    positions.push(x,y,z)
    if(rain)positions.push(x,y,z)
  }
  const geometry=new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions,3))
  const time={value:0}, travel={value:0}
  const material=new ShaderMaterial({
    uniforms:{time,travel,weather:air.weather,shelter:air.shelter},
    defines:rain ? {RAIN:1} : {},
    transparent:true, depthTest:true, depthWrite:false,
    vertexShader:`
      uniform float time, travel, weather, shelter;
      varying float opacity;
      void main(){
        float rate = .65+.35*position.x;
        float x=(position.x-.5)*58.;
        float z=6.-mod(58.*position.z-travel,58.);
        #ifdef RAIN
          float tail=float(gl_VertexID % 2);
          float y=mod(position.y*22.-time*rate*24.,22.)-5.+tail*.69;
          x+=.14*y;
          float light=(.32-.26*tail)*(1.-smoothstep(.14,.49,shelter));
        #else
          float y=mod(position.y*22.-time*rate*2.45,22.)-5.;
          x+=sin(time*rate+position.z*32.)*(.7+2.*weather)+.45*y;
          float light=.54+.38*position.z;
        #endif
        vec4 eye=modelViewMatrix*vec4(x,y,z,1.);
        gl_Position=projectionMatrix*eye;
        float depth=-eye.z;
        gl_PointSize=clamp((36.+41.*position.y)/max(1.,depth),2.,7.8);
        float margin=length(gl_Position.xy/max(depth,.01));
        // 避开镜头最近处并压低画面中心的密度，保留刹车灯和出招轮廓。
        float threshold=fract(dot(position,vec3(8.15,12.32,7.71)));
        opacity=light*smoothstep(.8,4.,depth)*(1.-smoothstep(36.,50.,depth))
          *mix(.42,1.,smoothstep(.14,.65,margin))*smoothstep(0.,.14,weather)
          *smoothstep(threshold-.1,threshold+.1,weather);
      }`,
    fragmentShader:`
      varying float opacity;
      void main(){
        #ifdef RAIN
          gl_FragColor=vec4(.64,.83,1.,opacity);
        #else
          float a=1.-smoothstep(.12,.5,length(gl_PointCoord-.5));
          gl_FragColor=vec4(.96,.99,1.,opacity*a);
        #endif
      }`
  })
  const drops=rain ? new LineSegments(geometry,material) : new Points(geometry,material)
  drops.name=rain?'雨丝':'飞雪'
  drops.frustumCulled=false
  drops.visible=false
  root.add(drops)
  return {
    update(s:Snapshot,lane:RoadSample,count:number){
      geometry.setDrawRange(0,Math.round(count)*(rain?2:1))
      time.value=s.time
      travel.value=lane.s
      drops.position.copy(lane.center)
      drops.rotation.y=-lane.heading
      drops.visible=!lane.tunnel && air.weather.value>.01
    },
    dispose(){drops.removeFromParent();geometry.dispose();material.dispose()}
  }
}

export function createClimate(root:Group,scene:Scene,road:Road,level:RenderQuality) {
  const track=road.track??'sunset'
  const palette=skies[track]
  const skyLight=new HemisphereLight(palette.sky,palette.ground,1.64)
  const sun=new DirectionalLight(palette.sun,2.26)
  const bounce=new DirectionalLight(palette.fill,.79)
  sun.position.set(12,8,-14)
  bounce.position.set(-4,6,5)
  root.add(skyLight,sun,bounce)
  const oldFog=scene.fog
  const fog=new Fog(palette.haze,30,425)
  const clear=fog.color.clone(), overcast=new Color(palette.cloud), inside=new Color(0x272948)
  scene.fog=fog
  let budget=renderBudgets[level]
  let limit=budget.far, count=budget.weather
  const air:Air={
    mist:{value:new Color()},dusk:{value:0},weather:{value:0},shelter:{value:0},visibility:{value:limit}
  }
  const particles=precipitation(root,track,air)
  function update(s:Snapshot,dt=0) {
    const mix=dt>0?1-Math.exp(-dt*4):1
    limit+=(budget.far-limit)*mix
    count+=(budget.weather-count)*mix
    const meters=s.riders[0].s, lane=road.sample(meters)
    const t=road.endless ?
      .5-.5*Math.cos(Math.max(0,meters-700)*Math.PI/12000) :
      clamp((meters-700)/Math.max(1,road.length-700))
    const dusk=air.dusk.value=track==='sunset'? t*t*(3-2*t):0
    const storm=air.weather.value=clamp(lane.weather??0)
    // 用固定桩号随距离加权，让隧道口前后的环境光连续变化，进洞后停止降雨。
    let shade=0
    if(track==='neon'){
      const anchor=Math.floor(meters/6)*6, offset=(meters-anchor)/6
      for(let i=-4;i<=5;i++){
        if(road.sample(anchor+6*i).tunnel)shade+=(5-Math.abs(i-offset))/25
      }
    }
    air.shelter.value=shade
    const sight=air.visibility.value=Math.min(limit,Math.max(65,lane.sight??limit))
    fog.far=track==='sunset'&&lane.sight===undefined?Math.min(425,sight):sight
    fog.color.copy(clear).lerp(overcast,track==='sunset'?dusk:storm).lerp(inside,shade)
    air.mist.value.copy(fog.color).convertLinearToSRGB()
    skyLight.intensity=1.64-dusk*.44-shade*.26
    sun.intensity=track==='neon'?1.62-.52*shade:2.26-dusk*1.28-storm*.96
    bounce.intensity=track==='neon'?1.16:.79
    particles?.update(s,lane,count)
  }
  function dispose(){
    if(scene.fog===fog)scene.fog=oldFog
    particles?.dispose()
    sun.dispose();bounce.dispose();skyLight.dispose()
  }
  return {air,update,dispose,setQuality(next:RenderQuality){budget=renderBudgets[next]},geometries:particles?1:0}
}
