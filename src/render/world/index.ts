import {
  Color, DirectionalLight, Fog, Group, HemisphereLight, Mesh, Scene, type BufferGeometry
} from 'three'
import type { Road, Snapshot } from '../../core/types'
import { addSky, noiseMap } from './sky'
import { makeSurfaceMaterial, surface } from './surface'
import { propMaterial } from './batch'
import { scenery } from './props'
import { signTexture } from './atlas'

const CHUNK = 120
export function createWorld(scene:Scene,road:Road,quality:'full'|'light'='full') {
  const root=new Group()
  root.name='夕阳公路'
  const detailed=quality==='full'
  const skyLight=new HemisphereLight(0xffe7c9,0x9882aa,1.64)
  const sunset=new DirectionalLight(0xffbe83,2.26)
  sunset.position.set(12,8,-14)
  const bounce=new DirectionalLight(0xc0cdea,.79)
  bounce.position.set(-4,6,5)
  const oldFog=scene.fog
  const fog=new Fog(0xe3875b,30,425)
  const sunsetFog=fog.color.clone(), nightFog=new Color(0x5f3d61)
  scene.fog=fog
  root.add(skyLight,sunset,bounce)
  scene.add(root)
  const dusk={value:0}, visibility={value:detailed?465:340}
  const noise=noiseMap(),atlas=signTexture()
  const removeSky=addSky(root,noise,dusk)
  const asphalt=makeSurfaceMaterial(noise,dusk,visibility)
  const props=propMaterial(atlas,dusk,visibility)
  const blocks=new Map<number,Mesh<BufferGeometry>[]>()
  function release(id:number){
    for(const mesh of blocks.get(id)??[]){
      root.remove(mesh)
      mesh.geometry.dispose()
    }
    blocks.delete(id)
  }
  let block=-Infinity
  function update(s:Snapshot){
    const meters=s.riders[0].s
    const t=Math.max(0,Math.min(1,(meters-700)/7300))
    const f=dusk.value=t*t*(3-2*t)
    fog.color.copy(sunsetFog).lerp(nightFog,f)
    sunset.intensity=2.26-f*1.28
    skyLight.intensity=1.64-f*.44
    const next=Math.floor(meters/CHUNK)
    if(block===next)return
    block=next
    const first=block-1, last=block+(detailed?4:3)
    for(const id of blocks.keys()) if(id<first||id>last)release(id)
    for(let i=first;i<=last;i++) {
      if(blocks.has(i))continue
      const start=i*CHUNK, end=start+CHUNK
      const deck=new Mesh(surface(road,start,end),asphalt)
      const verge=new Mesh(scenery(road,start,end,detailed),props)
      deck.name='路面 '+start
      verge.name='沿途景物 '+start
      root.add(deck,verge)
      blocks.set(i,[deck,verge])
    }
  }
  function dispose(){
    for(const id of blocks.keys())release(id)
    scene.remove(root)
    if(scene.fog===fog)scene.fog=oldFog
    removeSky()
    noise.dispose();atlas.dispose();asphalt.dispose();props.dispose()
  }
  return {update,dispose,stats:()=>({blocks:blocks.size,geometries:2*blocks.size+1})}
}
