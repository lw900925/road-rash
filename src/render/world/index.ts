import {
  Group, Mesh, Scene, type BufferGeometry
} from 'three'
import type { Road, Snapshot } from '../../core/types'
import { tracks } from '../../config/catalog'
import { createClimate } from './climate'
import { addSky, noiseMap } from './sky'
import { makeSurfaceMaterial, surface } from './surface'
import { propMaterial } from './batch'
import { scenery } from './props'
import { signTexture } from './atlas'

const CHUNK = 120
export function createWorld(scene:Scene,road:Road,quality:'full'|'light'='full') {
  const root=new Group()
  const track=road.track??'sunset'
  root.name=tracks[track].name
  const detailed=quality==='full'
  const climate=createClimate(root,scene,road,detailed)
  scene.add(root)
  const noise=noiseMap(),atlas=signTexture(track,road.length)
  const removeSky=addSky(root,noise,climate.air,track)
  const asphalt=makeSurfaceMaterial(noise,climate.air,road)
  const props=propMaterial(atlas,climate.air)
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
    climate.update(s)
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
    climate.dispose()
    removeSky()
    noise.dispose();atlas.dispose();asphalt.dispose();props.dispose()
  }
  return {update,dispose,stats:()=>({blocks:blocks.size,geometries:2*blocks.size+1+climate.geometries})}
}
