import {
  AdditiveBlending, BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, ShaderMaterial,
  type Scene
} from 'three'

/** 仅在左右边缘绘制细长光线。按投影坐标向外掠过，无需采样整个屏幕。 */
export function makeSpeedLines(scene:Scene,light:boolean){
  const geometry=new BufferGeometry(), positions:number[]=[], pattern:number[]=[], indices:number[]=[]
  const perSide=16
  for(let i=0;i<perSide*2;i++){
    const sign=i%2?1:-1, t=(i*.61803398875)%1
    // 每侧前八根均匀分布，切换画质只改变绘制数量，不重建光带及渐变状态。
    const row=Math.floor(i/2)%8*2+Math.floor(i/perSide)
    const height=(row+.2+t*.6)/perSide*1.56-.77
    for(const end of [0,1])for(const edge of [-1,1]){
      positions.push(sign,height,end)
      pattern.push(t,edge,(i*7%19)/19)
    }
    const k=i*4
    indices.push(k,k+1,k+2,k+1,k+3,k+2)
  }
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3))
  geometry.setAttribute('pattern',new Float32BufferAttribute(pattern,3))
  geometry.setIndex(indices)
  function setLight(value:boolean){
    geometry.setDrawRange(0,value?indices.length/2:indices.length)
  }
  setLight(light)
  const uniforms={elapsed:{value:0},power:{value:0}}
  const material=new ShaderMaterial({
    transparent:true,depthWrite:false,depthTest:false,blending:AdditiveBlending,uniforms,
    vertexShader:`
      attribute vec3 pattern;
      uniform float elapsed;
      varying float alpha;
      void main() {
        float age=fract(elapsed*(2.2+pattern.z*1.8)+pattern.x);
        float tail=(1.-position.z)*(.09+pattern.z*.16);
        float radius=.80+age*.49-tail;
        vec2 xy=vec2(position.x*radius,.115+position.y*radius);
        xy.y+=pattern.y*(.00045+.003*position.z)*(.75+pattern.z);
        gl_Position=vec4(xy,0.,1.);
        alpha=(.035+.61*position.z)*sin(age*3.14159)*smoothstep(.66,.94,radius);
      }`,
    fragmentShader:`
      varying float alpha;
      uniform float power;
      void main() {
        gl_FragColor=vec4(.58,.91,1.,alpha*power);
      }`
  })
  // 线条左右镜像，关闭背面剔除，整组透明条只提交一次。
  material.side=DoubleSide
  material.forceSinglePass=true
  const mesh=new Mesh(geometry,material)
  mesh.name='氮气边缘速度线'
  mesh.visible=false
  mesh.frustumCulled=false
  mesh.renderOrder=100
  scene.add(mesh)
  let last=0, race=-1
  function update(raceId:number,time:number,boosting:boolean,speed:number,lowFlash:boolean){
    if(raceId!==race || time<last){
      race=raceId
      last=time
      uniforms.power.value=0
    }
    const power=boosting?Math.min(1,.39+speed/110):0
    uniforms.power.value+=(power-uniforms.power.value)*(1-Math.exp((last-time)*(boosting?19:12)))
    uniforms.elapsed.value=last=time
    mesh.visible=!lowFlash&&uniforms.power.value>.012
  }
  return {update,setLight,dispose(){
    scene.remove(mesh)
    geometry.dispose()
    material.dispose()
  }}
}
