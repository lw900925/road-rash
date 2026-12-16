import type { Road, RoadSample } from '../../core/types'
import type { Batch } from './batch'

const tau=Math.PI*2
const snow=0xf3fbff, orange=0xff572f, steel=0x364e68
const edge=(lane:RoadSample)=>lane.width*.5+lane.shoulder

// 每根横梁的两端都用道路采样，换块、坡变和收窄时也紧贴碰撞边界。
function barrier(b:Batch, lane:RoadSample, next:RoadSample, side:number) {
  const d=side*edge(lane), e=side*edge(next)
  const a=b.local(d,.4), m=b.local(d,.67), cap=b.local(d,.81)
  b.at(next)
  const end=b.local(e,.4), mid=b.local(e,.67), top=b.local(e,.81)
  b.quad(a,end,mid,m,0x617d94)
  b.quad(m,mid,top,cap,0xc9e2f4)
  const outer=b.local(e+side*.24,.8)
  b.at(lane)
  b.quad(cap,top,outer,b.local(d+side*.24,.8),snow)
  if(lane.s%8===0){
    b.box(d+side*.1,-.19,0,.17,1.06,.23,steel)
    b.box(d,.57,.13,.21,.23,.05,orange)
  }
  if(lane.s%24===0){
    const x=d+side*.13
    b.box(x,.8,0,.16,.55,.16,steel)
    b.box(x,1.35,0,.16,.46,.16,snow)
    b.box(x,1.81,0,.16,.56,.16,lane.surface==='ice'?0x00bfea:orange)
  }
}

// 警示牌按轮胎进入冰面的实际里程提前放置，雪花和外框在低画质也保留。
function frostSign(b:Batch,d:number) {
  b.box(d,-.35,0,.17,3.1,.17,steel)
  const diamond=(r:number)=>[b.local(d-r,2.85,.14),b.local(d,2.85-r,.14),
    b.local(d+r,2.85,.14),b.local(d,2.85+r,.14)] as const
  const rim=diamond(1.53),center=diamond(1.29)
  for(let i=0;i<4;i++){
    const j=(i+1)%4
    b.quad(rim[i],rim[j],center[j],center[i],orange)
  }
  b.quad(...center,0x094066)
  for(let i=0;i<6;i++){
    const a=tau*i/6, x=Math.sin(a), y=Math.cos(a)
    const p=(h:number,r:number)=>b.local(d+x*h+y*r,2.85+y*h-x*r,.23)
    b.quad(p(0,-.057),p(.86,-.057),p(.86,.057),p(0,.057),snow)
    for(const sign of [-1,1]){
      b.quad(p(.37,0),p(.59,.25*sign),p(.72,.25*sign),p(.5,0),snow)
    }
  }
}

// 枝叶与雪层交错，背光面保留深色剪影。远处只保留两层树冠。
function fir(b:Batch,d:number,h:number,detailed:boolean,angle:number){
  b.segment(b.local(d,-1.8),b.local(d,h*.55),h*.023,0x483a36)
  const n=detailed?7:5, layers=detailed?3:2
  for(let j=0;j<layers;j++){
    const y=h*(.11+j*.58/layers), r=h*(.23-j*.13/layers)
    const tip=b.local(d,y+h*(.89-(layers-1)*.58/layers))
    const crown=(i:number,k:number,lift:number)=>{
      const a=angle+tau*(i+j*.36)/n
      const radius=r*k*(1+.1*Math.cos(3*a))
      return b.local(d+radius*Math.cos(a),y+r*(lift+.19*Math.sin(2*a+j)),radius*Math.sin(a))
    }
    for(let i=0;i<n;i++){
      const k=.86+.14*Math.cos(angle+tau*(i+.5)/n)
      const a=crown(i,.91,.36), c=crown(i+1,.91,.36)
      b.quad(crown(i,1,0),crown(i+1,1,0),c,a,0x164954,k)
      b.quad(a,c,tip,tip,j===0?0xb5d1dc:0xe9fbff,k)
    }
  }
}

// 冰崖由同里程的岩层横截面拼接。用绝对里程扰动轮廓，避免块边界高度不一致。
function wall(b:Batch,road:Road,s:number,detailed:boolean){
  function profile(m:number){
    const lane=road.sample(m)
    const d=-edge(lane)-4.8-1.1*Math.cos(m*.211)
    const height=12+4*Math.cos(m*.036)+3*Math.sin(m*.141)
    b.at(lane)
    return [b.local(d,-1.3),b.local(d-1.8,height*.32),b.local(d-.5,height*.73),
      b.local(d-1.5,height),b.local(d-7,height+.9),b.local(d-17,-2)]
  }
  const left=profile(s),right=profile(s+8)
  const colors=[0x4f738e,0x70b6d3,0xa1d9ed,snow,0x7697ae]
  for(let j=0;j<colors.length;j++){
    const k=.89+.11*Math.sin(s*.41+j)
    b.quad(left[j],right[j],left[j+1],left[j+1],colors[j],k)
    b.quad(left[j+1],right[j],right[j+1],left[j+1],colors[j],k*.84)
  }
  const lane=road.sample(s)
  b.at(lane)
  if(detailed){
    const y=8.76+2.92*Math.cos(s*.036)+2.19*Math.sin(s*.141)
    for(let i=0;i<3;i++){
      const x=-edge(lane)-5.3-1.1*Math.cos(s*.211)+.15*i
      const point=b.local(x+.4,y-1.5-1.4*Math.cos(s+i),i*.85)
      b.quad(b.local(x,y,i*.85-.49),b.local(x,y,i*.85+.49),point,point,0xa4e8ff)
    }
  }
}

// 三角形雪线沿岩脊高低起伏，临崖一侧的山体从山谷里升起。
function peak(b:Batch,d:number,h:number,random:()=>number,cliff:boolean){
  const side=Math.sign(d), top=b.local(d+side*9,h,6), count=9
  const base=[],ridge=[]
  for(let i=0;i<count;i++){
    const a=i*tau/count, x=Math.cos(a), z=Math.sin(a), r=28+random()*12
    const k=.3+.42*random()
    base.push(b.local(d+r*x,cliff?-92:-8,1.45*r*z))
    ridge.push(b.local(d+side*6+r*k*x,h*(1-k),r*k*z*1.45))
  }
  for(let i=0;i<count;i++){
    const j=(i+1)%count, light=.78+.2*Math.cos(tau*i/count)+.12*random()
    b.quad(base[i],base[j],ridge[j],ridge[i],0x809ab5,light)
    b.quad(ridge[i],ridge[j],top,top,snow,light)
  }
}

function drift(b:Batch,d:number,h:number) {
  const tip=b.local(d,h,.2)
  const points=[b.local(d-1.7,-.25),b.local(d,-.25,3.6),b.local(d+2.4,-.25),b.local(d,-.25,-4.4)]
  for(let i=0;i<4;i++)b.quad(points[i],points[(i+1)%4],tip,tip,i===0||i===3?0xb7d6f0:snow)
}

function windsock(b:Batch,x:number) {
  b.box(x,-.38,0,.16,5.88,.16,steel)
  const p=(i:number,k:number)=>b.local(x-.58*i,5.1-i*i*.03+k*(.52-.055*i),.29*i)
  for(let i=0;i<5;i++)b.quad(p(i,1),p(i,-1),p(i+1,-1),p(i+1,1),i%2?snow:orange)
}

// 山口的红白气象塔和多面雷达罩从冰壁前探出，避开路肩。
function weatherStation(b:Batch,d:number){
  b.box(d,-1,0,2.4,1.9,2.4,steel)
  for(let i=0;i<6;i++)b.box(d,.9+i*2,0,1.5,2,1.5,i%2?snow:0xde4233)
  b.box(d,12.9,0,4,.47,4,steel)
  b.box(d,13.37,0,3.1,1.08,3.1,0xb92f28)
  const point=(i:number,r:number,h:number)=>b.local(d+r*Math.cos(i*tau/8),h,r*Math.sin(i*tau/8))
  const levels=[[1.32,14.45],[2.1,16.1],[1.55,17.52],[0,18.18]]
  for(let i=0;i<8;i++)for(let j=0;j<3;j++){
    const [r,y]=levels[j], [R,Y]=levels[j+1]
    b.quad(point(i,r,y),point(i+1,r,y),point(i+1,R,Y),point(i,R,Y),snow,.74+.09*j+.1*Math.cos(i*tau/8))
  }
}

// 两台吊厢沿两侧悬索跨过林道，缆索的最低点仍高于拱门。
function cableway(b:Batch){
  for(const side of [-1,1]){
    const x=side*19,z=side*8
    b.box(x,-2,z,.74,18,.74,steel)
    b.box(x,15.56,z,1.36,.48,6.6,steel)
    b.box(x,15.99,z,1.4,.21,6.72,snow)
    const cable=(t:number)=>b.local(19*t,14.1+2*t*t,8*t+2.5*side)
    for(let i=-4;i<4;i++)b.segment(cable(i/4),cable((i+1)/4),.055,steel)
    const u=side*5,v=side*4.5
    b.segment(cable(side*.25),b.local(u,12.6,v),.09,steel)
    b.box(u,9.9,v,3.5,1.14,2.55,0xd43827)
    b.box(u,10.65,v,3.56,.16,2.61,0xffd094)
    b.box(u,11.04,v,3.43,1.39,2.46,0x153957)
    for(const dx of [-1.47,.09]){
      b.quad(b.local(u+dx,12.31,v+1.26),b.local(u+dx+.94,12.31,v+1.26),
        b.local(u+dx+.37,11.91,v+1.26),b.local(u+dx,11.91,v+1.26),0x476988)
    }
    for(const dx of [-1.56,0,1.56])b.box(u+dx,11,v,.13,1.54,2.51,orange)
    b.box(u,12.4,v,3.6,.29,2.66,snow)
  }
}

export function decorate(b:Batch,road:Road,s:number,detailed:boolean,random:()=>number):void {
  const lane=road.sample(s), next=road.sample(s+4), w=edge(lane)
  const cliff=/悬崖|窄路|山口/.test(lane.zone), forest=/林/.test(lane.zone)
  const open=lane.surface==='asphalt', ice=lane.surface==='ice'
  const warn=road.sample(s+116).surface!=='ice' && road.sample(s+120).surface==='ice'
  const lift=(s-160)%720===0 && open
  if(cliff && s%8===0)wall(b,road,s,detailed)
  if(lift)cableway(b)
  if(lane.zone.includes('山口') && s%640===0)weatherStation(b,-w-3.15)
  else if(cliff && s%160===0)windsock(b,-w-.64)
  for(const side of [-1,1]){
    barrier(b,lane,next,side)
    if(warn)frostSign(b,(w+.78)*side)
    const valley=cliff&&side>0
    if((s+side*16)%80===0)peak(b,side*(valley?85:56)+random()*6,24+random()*44,random,valley)
    if(valley)continue
    if(detailed && s%8===0)drift(b,side*(w+2.25+random()),.38+random()*.93)
    if(cliff || lift)continue
    if((s+4*side)%(forest?12:ice?24:36)===0){
      fir(b,side*(w+4.7+random()*4),6.5+random()*6.5,detailed,random()*tau)
    }
    if(detailed && (s+8*side)%16===0 && (forest||!open)){
      fir(b,side*(w+12+random()*9),8+random()*8,false,random()*tau)
    }
  }
}
