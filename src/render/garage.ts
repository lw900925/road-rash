import {
  BoxGeometry, Color, CylinderGeometry, DirectionalLight, Fog, Group, HemisphereLight,
  Mesh, MeshBasicMaterial, MeshPhongMaterial, PerspectiveCamera, PlaneGeometry, RingGeometry,
  Scene, ShaderMaterial, type Material, type WebGLRenderer
} from 'three'
import {bikes} from '../config/catalog'
import type {BikeId} from '../core/types'
import {makeBike} from './actors/bike'

/** 展厅只在换车或离开时销毁。拖动只旋转转台上的车和投影。 */
export function createGarage(id:BikeId) {
  const scene=new Scene(), camera=new PerspectiveCamera(32,1,.03,45)
  scene.background=new Color(0x101629)
  scene.fog=new Fog(0x18213a,5,16)
  const specs=bikes[id], turntable=new Group()
  scene.add(turntable,new HemisphereLight(0xf4f6ff,0xb4b9d9,1.7))
  function spot(color:number,power:number,x:number,y:number,z:number){
    const light=new DirectionalLight(color,power)
    light.position.set(x,y,z)
    scene.add(light)
  }
  spot(0xffe3c1,2.5,2,4,3)
  spot(0x92cfff,3.1,-3,2,-4)
  spot(0xd3d7ff,.8,-4,.4,1)
  makeBike(turntable,new MeshPhongMaterial({vertexColors:true,shininess:44,specular:0x474958}),specs.color,true,id)

  const dark=new MeshPhongMaterial({color:0x1b2640,shininess:18})
  const trim=new MeshBasicMaterial({color:specs.color})
  const ice=new MeshBasicMaterial({color:0x91d4ff})
  const steel=new MeshPhongMaterial({color:0x39425b,shininess:45})
  const cube=new BoxGeometry()
  function bar(x:number,y:number,z:number,w:number,h:number,d:number,material:Material){
    const m=new Mesh(cube,material)
    m.position.set(x,y,z)
    m.scale.set(w,h,d)
    scene.add(m)
  }
  bar(0,-.24,0,26,.12,24,dark)
  bar(0,2,-4.25,22,8,.2,dark)
  for(let n=-7;n<=7;n++){
    const x=n*1.35
    bar(x,2,-4,.13,6,.27,steel)
    bar(x+.11,2.4,-4,.028,4.16,.06,n%3?ice:trim)
    bar(x,-.175,0,.012,.008,20,steel)
    bar(0,-.175,x,20,.008,.012,steel)
  }
  for(const [y,h,mat] of [[-.132,.09,dark],[-.084,.012,trim],[-.04,.076,steel]] as const){
    const deck=new Mesh(new CylinderGeometry(1.62,1.63,h,96),mat)
    deck.position.y=y
    scene.add(deck)
  }
  for(const [r,w,mat] of [[1.52,.009,ice],[1.565,.022,trim],[1.28,.014,dark]] as const){
    const stripe=new Mesh(new RingGeometry(r,r+w,128),mat)
    stripe.rotation.x=-Math.PI/2
    scene.add(stripe)
  }
  const shade=new ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:'varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec2 v;void main(){gl_FragColor=vec4(.006,.008,.023,.88*(1.-smoothstep(.08,1.,dot(v,v))));}'
  })
  for(const z of [0,specs.wheelbase*.5,-specs.wheelbase*.5]){
    const shadow=new Mesh(new PlaneGeometry(z?.36:1.14,z?.74:2.83),shade)
    shadow.rotation.x=-Math.PI/2
    shadow.position.set(0,.002,z)
    turntable.add(shadow)
  }
  return {id,
    draw(renderer:WebGLRenderer,aspect:number,angle:number,available:number){
      camera.aspect=aspect
      // 投影宽度按实际拖动区域计算，窄横屏也要给最长的重机和转向架留足空间。
      camera.fov=Math.max(32,2*Math.atan(.326/(aspect*available))*180/Math.PI)
      camera.position.set(0,1.51,4.02)
      camera.lookAt(0,.56,0)
      camera.updateProjectionMatrix()
      // 地平线和轮胎保持水平，投影中心移到右侧，左侧给车型表留白。
      camera.projectionMatrix.elements[8]=available-1
      camera.projectionMatrix.elements[9]=.058
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
      turntable.rotation.y=angle-1.99
      renderer.render(scene,camera)
    },
    dispose(){
      const geometries=new Set(),materials=new Set<Material>()
      scene.traverse(m=>{
        if(!(m instanceof Mesh))return
        if(!geometries.has(m.geometry)){geometries.add(m.geometry);m.geometry.dispose()}
        materials.add(m.material)
      })
      for(const material of materials)material.dispose()
      scene.clear()
    }
  }
}
