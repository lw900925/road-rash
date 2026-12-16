import { Group, Material, MeshBasicMaterial } from 'three'
import type { BikeId } from '../../core/types'
import { mounts, type Mounts } from './bike-fit'
import { bodywork } from './bike-shells'
import { chrome, coal, gold, graphite, group, ivory, mesh, Parts, rubber, signs, steel, type XYZ } from './shapes'

// 旧的挂点导出继续代表烈焰街车，其他车型从同名配置读取。
export const {saddle,headstock,grip,footpeg}=mounts.flame
const {axle,radius:r}=mounts.flame

function tread(p:Parts,width:number,r:number,rows:number){
  const arc=(i:number,x:number,d:number):XYZ=>[x*width,Math.cos(i*2*Math.PI/rows)*d*r,Math.sin(i*2*Math.PI/rows)*d*r]
  // 胎块的顶面是实际滚动半径，胎肩错开半块，避免尖角在地面以下闪动。
  for(let i=0;i<rows;i++)for(const side of [-1,0,1]){
    const mid=i+(side?.5:0), low=side*.62-.256,high=side*.62+.256
    const ring=(height:number)=>[
      arc(mid-.28,low,height),arc(mid+.28,low,height),arc(mid+.28,high,height),arc(mid-.28,high,height)]
    const cap=ring(side?.968:1),base=ring(.87)
    p.face(0x2c2d34,cap)
    for(let j=0;j<4;j++)p.face(rubber,[base[j],base[(j+1)%4],cap[(j+1)%4],cap[j]])
  }
}

function wheel(front:boolean,full:boolean,paint:number,m:Mounts){
  const p=new Parts()
  const w=front?m.frontWidth:m.rearWidth, n=full?44:20, r=m.radius
  const offRoad=m.id==='eagle'||m.id==='aurora'
  const outer=offRoad&&full?r*.936:r
  // 轮胎截面、轮辋和单向轮辐，正后方可见切过胎面的排水纹。
  p.wheelShell(0x20212b,[[-w*.8,r*.63],[-w,r*.74],[-w,r*.85],[-w*.77,outer*.947],
    [-w*.42,outer*.993],[0,outer],[w*.42,outer*.993],[w*.77,outer*.947],[w,r*.85],[w,r*.74],[w*.8,r*.63]],n)
  if(offRoad&&full)tread(p,w,r,m.id==='eagle'?22:16)
  p.wheelShell(graphite,[[-w*.87,r*.56],[-w*.87,r*.68],[w*.87,r*.68],[w*.87,r*.56],[-w*.87,r*.56]],n)
  for(const s of signs){
    const x=s*w*.88
    p.wheelShell(paint,[[x,r*(s>0?.648:.67)],[x,r*(s>0?.67:.648)]],n)
    if(!full||offRoad)continue
    for(let i=0;i<24;i++){
      const a=(i+(s>0?.5:0))*Math.PI/12
      const cut=(x:number,radius:number,j:number):XYZ=>[x*s*w, r*radius*Math.cos(a+j),r*radius*Math.sin(a+j)]
      const path=[[.075,1,0],[.42,.997,.071],[.78,.951,.105],[.94,.888,.167]]
      for(let j=1;j<path.length;j++){
        const [x1,r1,o1]=path[j-1], [x2,r2,o2]=path[j]
        const points=[cut(x1,r1,o1),cut(x1,r1,o1+.028),cut(x2,r2,o2+.028),cut(x2,r2,o2)]
        p.face(0x090c12,s>0?points:points.reverse())
      }
    }
  }
  const wire=m.id==='eagle'||m.id==='storm'
  const count=wire&&full?28:m.id==='shadow'?5:6
  for(let i=0;i<count;i++){
    const a=i*2*Math.PI/count, b=a+(wire&&i%2?-.28:.26)
    const width=wire&&full?.006:m.id==='aurora'?.043:.028
    p.rod(steel,[wire?(i%2?1:-1)*w*.68:0,.035*Math.cos(a),.035*Math.sin(a)],
      [0,r*.64*Math.cos(b),r*.64*Math.sin(b)],width,width*.64,5)
  }
  p.rod(graphite,[-w,0,0],[w,0,0],.055,.055,12)
  if(full){
    const x=w*.82
    p.rod(steel,[x,0,0],[x+.009,0,0],front?.154:.125,front?.154:.125,24)
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6,dr=front?.133:.1
      p.rod(rubber,[x+.008,dr*Math.cos(a),dr*Math.sin(a)],[x+.01,dr*Math.cos(a),dr*Math.sin(a)],.009,.009,5)
    }
  }
  return p
}

/**
 * 两轮的胎宽和朝向不同。沿路面法向投影胎冠、胎肩和胎侧，取最低点，
 * 再用两轮所需抬升量的差计算车身俯仰。保留轴距和手脚的局部挂点。
 */
export function settleBike(frame:Group,m:Mounts,full:boolean,lean:number,turn:number,fall:number) {
  const chunky=full&&(m.id==='eagle'||m.id==='aurora')
  const sin=Math.abs(Math.sin(lean)), center=m.radius*Math.cos(lean)
  function lift(width:number,axis:number) {
    const w=width*axis, v=m.radius*Math.sqrt(Math.max(0,1-axis*axis))
    const height=chunky?Math.max(.256*w+v,.876*w+.968*v,w+.85*v)
      :Math.max(v,.42*w+.993*v,.77*w+.947*v,w+.85*v)
    return height-center
  }
  const rear=lift(m.rearWidth,sin), front=lift(m.frontWidth,sin*Math.cos(turn))
  frame.translateY(.266*fall+(rear+front)/2)
  frame.rotateX(Math.asin((front-rear)/(m.axle*2)))
}

function fairing(paint:number, full:boolean){
  const p=new Parts()
  // 发动机、多层水箱、油箱与两侧散热罩。
  p.loft(graphite,[[-.444,.505,.136,.152],[-.238,.522,.186,.216],[.12,.456,.163,.162],[.26,.45,.098,.09]])
  p.loft(coal,[[-.383,.387,.129,.095],[.019,.319,.159,.084],[.221,.369,.121,.057]])
  p.loft(paint,[[-.435,.834,.076,.082],[-.27,.866,.175,.142],[-.105,.849,.178,.14],[.086,.796,.101,.062]])
  p.loft(0x343b4c,[[-.337,.973,.049,.012],[-.222,1.006,.066,.013],[-.123,.986,.05,.01]])
  if(full)p.rod(chrome,[0,1.006,-.222],[0,1.02,-.222],.051,.049,12)
  for(const s of signs){
    p.loft(paint,[[-.428,.681,.019,.113,s*.129],[-.295,.644,.038,.183,s*.151],
      [-.132,.671,.039,.095,s*.143],[.055,.728,.027,.025,s*.132]])
    p.rod(0xcc3019,[s*.146,.727,-.319],[s*.139,.434,.17],.029)
    p.rod(paint,[s*.155,.465,.117],[s*.104,.806,.092],.02)
    p.rod(steel,[s*.137,.511,.159],[s*.077,.829,.499],.02)
    p.rod(steel,[s*.091,.783,.234],[s*.125,.863,.691],.018)
    p.rod(0x303441,[s*.135,.434,.146],[s*.128,r,axle],.052,.031)
    p.rod(steel,[s*.131,.347,.127],footpeg(s),.019)
    p.rod(coal,[s*.176,.344,.138],[s*.27,.344,.138],.021)
    p.rod(paint,[s*.12,.508,.297],[s*.106,.519,.376],.038,.031)
    p.rod(steel,[s*.127,r,axle],[s*.164,r,axle],.036,.026)
    p.rod(0x676675,[s*.15,.47,-.065],[s*.198,.47,-.065],.105,.105,16)
    if(full){
      p.rod(graphite,[s*.196,.47,-.065],[s*.211,.47,-.065],.077,.064,12)
      p.rod(gold,[s*.153,.467,.238],[s*.072,.784,.394],.023)
      p.rod(ivory,[s*.186,.708,-.319],[s*.182,.735,-.171],.012,.009)
      for(let i=0;i<5;i++)p.box(0x565667,[s*.138,.549+i*.025,-.33],[.077,.008,.173])
      for(let i=0;i<2;i++){
        const x=s*(.055+i*.058)
        p.rod(0x947a60,[x,.533,-.335],[x,.274,-.37],.019)
        p.rod(0x947a60,[x,.274,-.37],[x,.226,-.189],.019)
        p.rod(0x947a60,[x,.226,-.189],[x,.234,.184],.019)
      }
      if(s===-1)p.rod(0x292a36,[-.123,.447,.236],[-.122,.427,axle],.01)
      if(s===-1)p.rod(0x292a36,[-.124,.367,.212],[-.123,.248,axle],.01)
    }
  }
  // 分体座垫、上扬尾罩和极窄悬臂牌照架。
  p.loft(graphite,[[.011,.754,.097,.053],[.215,saddle[1]-.043,.14,.043],[.347,.794,.135,.04],[.436,.843,.117,.044]])
  p.loft(paint,[[.204,.72,.107,.036],[.425,.783,.153,.067],[.685,.859,.152,.069],[.815,.875,.13,.033]])
  p.loft(0x242535,[[.355,.821,.127,.035],[.49,.881,.138,.046],[.657,.914,.111,.034],[.726,.91,.094,.019]])
  p.loft(coal,[[.426,.718,.084,.042],[.731,.806,.142,.053],[.825,.848,.124,.037]])
  p.box(0x15141b,[0,.842,.829],[.274,.074,.018])
  p.rod(graphite,[0,.803,.779],[0,.727,.941],.019)
  p.box(coal,[0,.723,.947],[.209,.109,.018])
  p.box(ivory,[0,.722,.959],[.185,.089,.012])
  if(full){
    // 独立牌照铭牌及后转向灯。
    p.box(0xde3219,[0,.753,.966],[.184,.017,.004])
    for(const x of [-.073,.073]) p.box(graphite,[x,.712,.966],[.006,.006,.003])
    for(const x of [-.026,.026]){
      p.box(coal,[x,.734,.966],[.035,.008,.003])
      p.box(coal,[x+.013,.711,.966],[.009,.049,.003])
    }
    p.box(coal,[-.039,.711,.966],[.009,.049,.003])
    p.box(coal,[-.026,.689,.966],[.035,.008,.003])
    for(const s of signs){
      p.rod(coal,[s*.031,.769,.901],[s*.202,.781,.867],.011)
      p.box(gold,[s*.178,.779,.88],[.069,.022,.027],1.3)
      p.rod(ivory,[s*.151,.82,.467],[s*.139,.858,.731],.008)
    }
  }
  // 右侧拉丝消声筒，尾端用嵌套喷口。左右有区别以保留道路视角的机械层次。
  p.rod(0x84684e,[.115,.233,.141],[.227,.41,.358],.036,.041)
  p.rod(chrome,[.227,.41,.358],[.244,.6,.827],.064,.089,12)
  p.rod(graphite,[.229,.433,.421],[.242,.576,.782],.077,.094,12)
  p.rod(steel,[.241,.554,.726],[.241,.568,.75],.094,.094,12)
  p.rod(coal,[.244,.6,.827],[.245,.62,.857],.07,.065,12)
  p.rod(rubber,[.245,.62,.857],[.245,.625,.871],.055,.055,12)
  return p
}

function forks(paint:number,full:boolean){
  const p=new Parts()
  // 车轮、前叉、握把统一绕转向架旋转。
  for(const s of signs){
    p.rod(steel,[s*.095,r,0],[s*.096,.885,.212],.025,.027)
    p.rod(gold,[s*.095,.548,.083],[s*.097,.926,.226],.029,.029)
    p.rod(steel,[0,.962,.209],[s*.26,1.012,.287],.019)
    p.rod(coal,[s*.254,1.015,.297],[s*.378,1.015,.343],.025,.024)
    p.rod(chrome,[s*.24,1.01,.253],[s*.382,.995,.286],.008)
    if(!full)continue
    p.rod(rubber,[s*.217,1.016,.256],[s*.292,1.147,.173],.01)
    p.oval(0x1d2028,[s*.313,1.141,.169],[.073,.04,.025],10)
    p.oval(0x9ac5c8,[s*.313,1.141,.178],[.064,.032,.023],10)
  }
  p.loft(paint,[[-.237,.608,.06,.016],[-.075,.69,.099,.028],[.1,.68,.092,.032],[.171,.54,.08,.017]])
  p.loft(graphite,[[-.056,.84,.097,.061],[.096,.878,.149,.121],[.254,.93,.115,.051]])
  p.loft(0x27364a,[[-.06,.938,.066,.028],[.117,1.043,.118,.037],[.174,1.084,.115,.019]])
  p.box(0xfff5cf,[0,.843,-.057],[.176,.046,.014],2.3)
  return p
}

function street(paint:number,full:boolean){
  const lamp=new Parts()
  for(const s of signs) {
    lamp.rod(0xff2109,[s*.014,.832,.839],[s*.127,.858,.839],.014,.015,6)
    lamp.rod(0xff240c,[s*.022,.853,.839],[s*.117,.875,.839],.006,.007,6)
  }
  return {frame:fairing(paint,full),forks:forks(paint,full),lamp}
}

export function makeBike(root:Group, material:Material, paint:number,full:boolean,bikeId:BikeId='flame'){
  const anchors=mounts[bikeId]
  const shape=bikeId==='flame'?street(paint,full):bodywork(anchors,paint,full)
  mesh(root,'车架',shape.frame,material)
  const rack=group(root,'转向架',anchors.headstock)
  mesh(rack,'前叉',shape.forks,material)
  const front=mesh(rack,'前轮',wheel(true,full,paint,anchors),material)
  front.position.set(0,anchors.radius,0)
  const rear=mesh(root,'后轮',wheel(false,full,paint,anchors),material)
  rear.position.set(0,anchors.radius,anchors.axle)
  const lamp=new MeshBasicMaterial({vertexColors:true,toneMapped:false})
  mesh(root,'后灯',shape.lamp,lamp)
  return {front,rear,lamp,rack,anchors}
}
