import {
  AdditiveBlending, Color, DataTexture, DoubleSide, DynamicDrawUsage, InstancedMesh,
  LinearFilter, Matrix4, Mesh, MeshBasicMaterial, Object3D, OctahedronGeometry,
  PlaneGeometry, Vector3, type Scene
} from 'three'
import { makeSpeedLines } from './speed'
import { colors } from '../actors/gear'
import { feedbackCursor } from '../../audio/feedback'
import { PLAYER, type RaceEvent, type Road, type Snapshot } from '../../core/types'

const MAX_SPARKS=64
const axis=new Vector3(0,0,1)
const up=new Vector3(0,1,0)
type Spark = {
  start:Vector3; velocity:Vector3; axis:Vector3; born:number; life:number; size:number; color:number
}

function brakeGlow() {
  // 在道路切平面上画透明的尾灯反光，不增加实时光源或阴影。
  const n=32, data=new Uint8Array(n*n*4)
  for(let y=0;y<n;y++) for(let x=0;x<n;x++){
    const radius=Math.hypot((x+.5)*2/n-1,(y+.5)*2/n-1)
    data.set([255,255,255,Math.round(255*Math.max(0,1-radius)**2)],4*(y*n+x))
  }
  const map=new DataTexture(data,n,n)
  map.magFilter=map.minFilter=LinearFilter
  map.needsUpdate=true
  return new Mesh(new PlaneGeometry(1.55,2.9),new MeshBasicMaterial({
    color:0xff2410,map,transparent:true,depthWrite:false,side:DoubleSide,blending:AdditiveBlending
  }))
}

export function createEffects(scene:Scene,road:Road,light=false) {
  const speedLines=makeSpeedLines(scene,light)
  let capacity=light?36:MAX_SPARKS
  const consume=feedbackCursor()
  const sparks:Spark[]=Array.from({length:MAX_SPARKS},()=>({
    start:new Vector3(),velocity:new Vector3(),axis:new Vector3(),born:-1,life:0,size:0,color:0
  }))
  const trails=new InstancedMesh(new OctahedronGeometry(1),new MeshBasicMaterial({
    transparent:true,depthWrite:false,blending:AdditiveBlending,toneMapped:false
  }), MAX_SPARKS+20)
  trails.name='比赛轨迹'
  trails.count=0
  trails.frustumCulled=false
  trails.instanceMatrix.setUsage(DynamicDrawUsage)
  const glow=brakeGlow()
  glow.name='刹车反光'
  glow.visible=false
  scene.add(trails,glow)
  let next=0, race=-1, disposed=false

  const center=new Vector3(), forward=new Vector3(), right=new Vector3(), normal=new Vector3()
  const at=new Vector3(), direction=new Vector3(), basis=new Matrix4()
  const sparkForward=new Vector3(), sparkRight=new Vector3(), sparkNormal=new Vector3()
  const streak=new Object3D(), tint=new Color()
  function draw(pos:Vector3, dir:Vector3, length:number, width:number, color:number, intensity=1) {
    if(trails.count>=trails.instanceMatrix.count) return
    streak.position.copy(pos).sub(trails.position)
    streak.quaternion.setFromUnitVectors(axis,dir)
    streak.scale.set(width,width,length*.5)
    streak.updateMatrix()
    trails.setMatrixAt(trails.count,streak.matrix)
    trails.setColorAt(trails.count++,tint.setHex(color).multiplyScalar(intensity))
  }

  function update(s:Snapshot,events:readonly RaceEvent[],lowFlash=false) {
    if(disposed) return
    if(s.raceId!==race){
      race=s.raceId
      for(const spark of sparks) spark.life=0
      next=0
    }
    trails.count=0
    trails.material.opacity=lowFlash ? .35 : 1
    glow.visible=false
    const p=s.riders[PLAYER]
    const sample=road.sample(p.s)
    const cos=Math.cos(p.yaw),sin=Math.sin(p.yaw)
    center.copy(sample.center).addScaledVector(sample.right,p.d).addScaledVector(up,p.h)
    // 无尽跑到数百公里后，传入 GPU 的单精度实例矩阵仍只保存车旁几米的偏移。
    if(road.endless)trails.position.copy(center)
    forward.copy(sample.forward).multiplyScalar(cos).addScaledVector(sample.right,sin)
    right.copy(sample.right).multiplyScalar(cos).addScaledVector(sample.forward,-sin)
    normal.crossVectors(right,forward).normalize()

    consume(s.raceId,events,e=>{
      const hit=e.type==='hit'
      const crash=e.type==='crash'
      const charge=e.type==='nitroPickup' && e.source===PLAYER
      if(!hit && !crash && !charge && e.type!=='skid' && e.type!=='contact') return
      const source=s.riders[e.source]??s.police.find(r=>r.id===e.source)
      const burst=hit&&e.point
      const origin=crash?source?.recovery?.start??source:source
      const location=burst||origin
      if(!location||Math.abs(location.s-p.s)>(light?33:56))return
      const lane=road.sample(location.s)
      sparkForward.copy(lane.forward)
      sparkRight.copy(lane.right)
      sparkNormal.crossVectors(sparkRight,sparkForward).normalize()
      const tier=burst?Math.min(2,Math.max(0,(e.combo??1)-1)):0
      const count=charge ? light?10:18 : burst ? (light?15:30)+tier*(light?3:6) :
        crash ? light?16:26 : hit ? 13 : 5
      const side=e.side==='left'?-1:1
      const height=hit?(e.kind==='long'?.78:1.12):.22
      const offset=burst?0:side*(hit?.73:.38)
      at.copy(lane.center).addScaledVector(sparkRight,location.d+offset).addScaledVector(up,location.h+(burst?0:height))
      const speed=origin?.speed??p.speed
      const amount=lowFlash?Math.ceil(count/4):count
      for(let i=0;i<amount;i++){
        const spark=sparks[next]
        next=(next+1)%capacity
        const t=i*.61803398875%1
        const angle=i*2.4+e.seq
        spark.born=s.time
        if(charge){
          // 青绿短光从车身两侧升起，只表现拾取，不触发氮气尾焰或镜头冲刺。
          const sign=i%2?1:-1
          spark.start.copy(center).addScaledVector(right,sign*(.36+t*.36))
            .addScaledVector(normal,.22+.13*Math.cos(angle)).addScaledVector(forward,.7*Math.sin(angle))
          spark.axis.copy(normal).multiplyScalar(1+t).addScaledVector(right,sign*(.14+.37*t))
            .addScaledVector(forward,-.41).normalize()
          spark.velocity.copy(forward).multiplyScalar(p.speed*.89).addScaledVector(spark.axis,3.3+4.1*t)
          spark.color=i%3?0x22ffb6:0xcffff4
          spark.life=.17+t*.16
          spark.size=.19+t*.37
          continue
        }
        spark.start.copy(at)
        spark.life=(crash ? .42 : .2)*(.65+t*.7)
        spark.color=i%4 ? (i%3===0&&e.item?colors[e.item]:0xff9920) : 0xfff7c5
        if(burst){
          // 长轴在撞击处径向展开。车速只影响粒子中心，避免高速时整团火星指向车尾。
          spark.axis.copy(sparkRight).multiplyScalar(Math.cos(angle)).addScaledVector(sparkNormal,Math.sin(angle))
            .addScaledVector(sparkForward,.22*Math.cos(i*3)).normalize()
          // 二连、三连逐级拓宽爆点，沿用同一粒子池，上限不随连击数增长。
          if(tier && i%4===1)spark.color=tier===1?0xffdc58:0xff4b27
          spark.velocity.copy(sparkForward).multiplyScalar(speed*(.85+t*.13))
            .addScaledVector(spark.axis,1.8+(8+tier*1.4)*t).addScaledVector(up,1.4)
          spark.life=.105+t*.151
          spark.size=(.14+t*.34)*(1+tier*.19)
          continue
        }
        spark.velocity.copy(sparkForward).multiplyScalar(speed*(hit?.77:.46)-2-t*4)
          .addScaledVector(sparkRight,Math.cos(angle)*4+side*1.3)
          .addScaledVector(up,(hit?1:3)+Math.sin(angle)*2.8)
        spark.axis.copy(spark.velocity)
        spark.size=.085+t*.23
      }
    })
    for(let i=0;i<capacity;i++){
      const spark=sparks[i]
      const age=s.time-spark.born
      if(age<0||age>=spark.life) continue
      at.copy(spark.start).addScaledVector(spark.velocity,age).addScaledVector(up,-7*age*age)
      direction.copy(spark.axis).addScaledVector(up,-5*age).normalize()
      const fade=1-age/spark.life
      draw(at,direction,spark.size*fade,.024*fade,spark.color,fade)
    }

    speedLines.update(s.raceId,s.time,s.phase==='racing'&&!p.recovery&&p.boosting,p.speed,lowFlash)
    if(s.phase==='racing'&&!p.recovery) {
      if(p.brake>.03&&p.h<.05){
        glow.visible=true
        glow.position.copy(center).addScaledVector(forward,-1.11).addScaledVector(normal,.035)
        glow.quaternion.setFromRotationMatrix(basis.makeBasis(right,forward,normal))
        glow.material.opacity=(lowFlash?.24:.46)*p.brake
      }
      if(p.boosting){
        const length=lowFlash ? .94 : .94+.18*Math.sin(61*s.time)+.07*Math.cos(149*s.time)
        const lateral=.244*Math.cos(p.lean)+.6*Math.sin(p.lean)
        const height=.6*Math.cos(p.lean)-.244*Math.sin(p.lean)
        at.copy(center).addScaledVector(right,lateral).addScaledVector(normal,height)
          .addScaledVector(forward,-.83-length*.5)
        draw(at,forward,length,.095,0x1382ff,.85)
        draw(at.addScaledVector(forward,length*.2),forward,length*.64,.055,0x8affff)
        // 侧向速度线保持视野中央畅通，位置完全由比赛时间决定。
        const lines=lowFlash ? 0 : light ? 6 : 12
        for(let i=0;i<lines;i++){
          const u=(s.time*3.25+i*.381966)%1
          at.copy(center).addScaledVector(right,(i%2?1:-1)*(2.45+i%3*.6))
            .addScaledVector(normal,.42+((i*11)%7)*.26)
            .addScaledVector(forward,15-u*19)
          draw(at,forward,1.2+u*2,.011,0x9beeff,.26*Math.sin(u*Math.PI))
        }
      }
    }
    trails.visible=trails.count>0
    if(trails.visible) {
      trails.instanceMatrix.needsUpdate=true
      if(trails.instanceColor) trails.instanceColor.needsUpdate=true
    }
  }

  return {
    update,
    setLight(value:boolean){
      light=value
      capacity=light?36:MAX_SPARKS
      next%=capacity
      for(let i=capacity;i<MAX_SPARKS;i++)sparks[i].life=0
      speedLines.setLight(light)
    },
    dispose(){
      if(disposed) return
      disposed=true
      speedLines.dispose()
      scene.remove(trails,glow)
      trails.dispose()
      trails.geometry.dispose()
      trails.material.dispose()
      glow.material.map?.dispose()
      glow.geometry.dispose()
      glow.material.dispose()
    }
  }
}
