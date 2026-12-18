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
import { renderBudgets, type RenderQuality } from '../quality'

const CHUNK = 120
export function createWorld(scene:Scene,road:Road,quality:RenderQuality='full') {
  const root=new Group()
  const track=road.track??'sunset'
  root.name=tracks[track].name
  const climate=createClimate(root,scene,road,quality)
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
  function update(s:Snapshot,dt=0){
    const meters=s.riders[0].s
    climate.update(s,dt)
    const next=Math.floor(meters/CHUNK)
    if(block===next)return
    block=next
    const first=block-1, last=block+renderBudgets[quality].chunks
    for(const id of blocks.keys()) if(id<first||id>last)release(id)
    for(let i=first;i<=last;i++) {
      if(blocks.has(i))continue
      const start=i*CHUNK, end=start+CHUNK
      // 先在双精度下减去路块原点，再上传浮点顶点。相机和物体都保持连续的世界坐标。
      const origin=road.endless?road.sample(start).center:null
      const local:Road=origin?{...road,sample(m){
        const point=road.sample(m), c=point.center
        return {...point,center:{x:c.x-origin.x,y:c.y-origin.y,z:c.z-origin.z}}
      }}:road
      const deck=new Mesh(surface(local,start,end),asphalt)
      const verge=new Mesh(scenery(local,start,end,quality!=='light'),props)
      if(origin){
        deck.position.copy(origin)
        verge.position.copy(origin)
      }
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
  function setQuality(next:RenderQuality){
    // 雾和雨雪容量先随时间调整。现有道路块保留，车辆前进时才按新档补下一块。
    quality=next
    climate.setQuality(next)
  }
  return {update,dispose,setQuality,stats:()=>({blocks:blocks.size,geometries:2*blocks.size+1+climate.geometries})}
}
