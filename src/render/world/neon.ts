import type { Road, RoadSample } from '../../core/types'
import type { Batch } from './batch'

const sides=[-1,1]
const cyan=0x39f2ff, pink=0xff4eab
const accent=(side:number)=>side<0?cyan:pink
const edge=(r:RoadSample)=>r.width/2+r.shoulder

// 建筑正面和临街侧各用一层窗，远景合并成成排的灯带。两档使用相同的楼高、间距和招牌。
function tower(b:Batch,d:number,floor:number,near:boolean,shops:boolean,detailed:boolean,random:()=>number){
  const side=Math.sign(d),w=near?12+random()*5:17+random()*16
  const depth=near?15:24
  const h=(near?16:25)+random()*(near?34:63),top=floor+h
  const hue=random()
  const wall=hue>.64?0x363155:hue>.28?0x1f2f50:0x202341
  const glow=hue>.65?0xffb88b:hue>.37?0x69aff6:0xb68af8
  const ink=accent(side)
  const face=depth/2+.05, x=d-side*(w/2+.05)
  b.box(d,floor-3,0,w,h+3,depth,wall)
  b.box(d,top,0,w*.68,1+h*.06,depth*.62,wall)
  if(hue>.76){
    b.segment(b.local(d,top),b.local(d,top+10),.14,0x3e486a)
    b.box(d,top+10,0,.56,.58,.56,0xff547d)
  }
  const front=(lo:number,hi:number,y:number,h:number,c:number,k=1)=>{
    b.quad(b.local(lo,y,face),b.local(hi,y,face),b.local(hi,y+h,face),b.local(lo,y+h,face),c,k)
  }
  const flank=(lo:number,hi:number,y:number,h:number,c:number,k=1)=>{
    b.quad(b.local(x,y,lo),b.local(x,y,hi),b.local(x,y+h,hi),b.local(x,y+h,lo),c,k)
  }
  const step=near?3.3:4.3
  const cols=detailed?(near?6:4):(near?4:2)
  for(let row=0,y=floor+(shops?6:2);y<top-2;y+=step,row++){
    if(!detailed && !near && row%2)continue
    for(let i=0;i<cols;i++){
      const f=(i+.1)/cols-.5,t=(i+.9)/cols-.5
      const n=(row*37+i*59+Math.floor(hue*541))%17
      if(n>2)front(d+w*f,d+w*t,y,1.21,glow,n<12?.33:.83)
      if(n<15)flank(depth*f,depth*t,y,1.21,glow,n<9?.26:.72)
    }
  }
  front(d-w/2,d+w/2,top-.48,.32,ink,.8)
  flank(-depth/2,depth/2,top-.48,.32,ink,.8)
  if(hue>.42)front(x,x+side*.38,floor,h,ink,.72)
  if(!near)return
  if(shops){
    // 有光的骑楼门廊和垂直灯箱，悬牌高于护栏和车流。
    b.box(x,-.8,0,2.1,5.5,15,0x242342)
    for(let i=-6;i<=6;i+=2)b.box(x-side*1.06,.48,i,.08,2.8,1.62,i%3?glow:0x564969)
    b.box(x-side*.72,3.7,0,2,.26,15.2,ink)
    if(hue<.48){
      b.box(x-side*.75,4.9,3,1.65,7.5,1.18,0x211f3b)
      b.box(x-side*.75,5,3.61,1.36,7.2,.07,ink)
      for(let i=0;i<5;i++)b.box(x-side*.75,5.33+i*1.42,3.7,1,.97,.07,0x372653)
      return
    }
    // 斜向临街的灯箱，确保从街头能读到整行字，最内端也留在护栏外。
    const y=4.8+2.6*hue
    const u=side<0?1:0,v=1-u
    const point=(t:number,h:number,inset=0)=>b.local(x+side*(-3.23+t*3.15-inset),h,t*7+inset)
    b.quad(point(0,y-.13),point(1,y-.13),point(1,y+4),point(0,y+4),ink)
    b.quad(point(u,y,.07),point(v,y,.07),point(v,y+3.87,.07),point(u,y+3.87,.07),0xffffff,1,hue>.75?0:7)
  }else if(hue>.53 && top>10){
    const u=x+side*4.68
    b.box(u,4.5,face+.1,8.8,4.58,.48,ink)
    b.panel(u,4.68,face+.36,8.46,4.22,hue>.74?0:7)
  }
}

// 临水平台上的观景轮。轮圈、辐条和吊舱都并入所在道路块，无额外材质或动画。
function wheel(b:Batch,detailed:boolean){
  const x=-41,y=19
  const point=(i:number,r:number,z=0)=>b.local(x+r*Math.cos(i*Math.PI/12),y+r*Math.sin(i*Math.PI/12),z)
  b.box(x,-4,0,28,4,9,0x273153)
  b.box(x,-.45,0,28,.25,9.1,cyan)
  for(const side of sides)b.segment(b.local(x+side*9,0,2),b.local(x,y,2),.58,0x8b77bb)
  for(let i=0;i<24;i++){
    const c=i%6<3?pink:cyan
    b.quad(point(i,16.2),point(i+1,16.2),point(i+1,17),point(i,17),c)
    b.segment(point(i,0),point(i,16.5),.12,0xc6bcff)
    if(detailed)b.quad(point(i,15.2),point(i+1,15.2),point(i+1,15.4),point(i,15.4),0xffbdf6)
    if(i%2===0){
      const a=i*Math.PI/12,d=x+17*Math.cos(a),h=y+17*Math.sin(a)
      b.box(d,h-.72,0,1.8,1.4,1.5,0x604786)
      b.box(d,h-.38,.76,1.45,.82,.09,c)
    }
  }
  b.box(x,y-1.3,2,2.6,2.6,1.05,0xffddff)
}

// 灯船沿堤停泊，船头由两片斜面合拢。保留水线以下的船身，覆盖岸边缓坡的高差。
function ferry(b:Batch){
  const x=-39
  b.box(x,-4,-4,11,3.6,27,0x365580)
  for(const side of sides){
    const d=x+side*5.5
    b.quad(b.local(d,-4,9.5),b.local(d,-.4,9.5),b.local(x,.48,18),b.local(x,-4,15),0x475b8a)
    b.segment(b.local(d,-.4,9.5),b.local(x,.48,18),.18,cyan)
  }
  for(let deck=0;deck<3;deck++){
    const w=10-deck*1.4,y=-.4+deck*3,z=-4-deck
    b.box(x,y,z,w,3,23-deck*4,0x687aa4)
    b.box(x,y+2.64,z,w+.56,.35,23.6-deck*4,deck%2?cyan:0xf8bacc)
    for(let i=-2;i<=2;i++)b.box(x+i*w*.18,y+.79,z+11.56-deck*2,w*.12,1.24,.12,0xffdf99)
    for(let i=deck-5;i<=5-deck;i++)b.box(x+w*.5,y+.79,z+i*2,.12,1.24,1.36,0xffc675)
  }
  b.box(x,8.6,-9,2.84,3.16,3.2,0xb94572)
  b.box(x,8.6,-1,.24,6.6,.22,0xacbdef)
  b.box(x,15,-1,.6,.54,.55,0xff6194)
}

function arch(b:Batch,r:RoadSample){
  const d=edge(r)+.84
  for(const side of sides){
    const x=d*side
    const pillar=b.local(x,5.2), peak=b.local(x*.54,9.8), center=b.local(0,10.35)
    b.segment(b.local(x,-.25),pillar,.42,0x465179)
    b.segment(pillar,peak,.52,0x485885)
    b.segment(peak,center,.52,0x50648e)
    const color=accent(side)
    const knee=b.local(x,5.2,.55), crown=b.local(x*.54,9.8,.55)
    b.segment(b.local(x,.36,.55),knee,.17,color)
    b.segment(knee,crown,.21,color)
    b.segment(crown,b.local(0,10.35,.55),.2,color)
  }
}

function flyover(b:Batch,r:RoadSample){
  // 斜跨立交，桥墩均在可行驶路肩外。独立画桥底，避免从路面仰视穿空。
  const x=37
  const p=(d:number,h:number,z:number)=>b.local(d,h,z+d*.53)
  b.quad(p(-x,9,-6),p(x,9,-6),p(x,9,6),p(-x,9,6),0x23243e)
  for(const side of sides){
    const z=side*6,d=(edge(r)+3)*side
    b.quad(p(-x,9,z),p(x,9,z),p(x,10.8,z),p(-x,10.8,z),0x575988)
    b.segment(p(-x,10.48,z+.04),p(x,10.48,z+.04),.14,cyan)
    b.box(d,-1,d*.53,2.45,10.05,4,0x3c4368)
    b.box(d,7.55,d*.53,4.8,1.48,6,0x595f85)
    b.box(d-side*1.24,0,d*.53,.09,7.55,.26,pink)
  }
}

function streetlight(b:Batch,x:number){
  const side=Math.sign(x)
  const tip=b.local(x-side*2.3,7.3)
  b.segment(b.local(x,-.48),b.local(x,6.6),.115,0x656384)
  b.segment(b.local(x,6.6),tip,.115,0x8c8aad)
  b.box(x-side*2.65,7.21,0,1.96,.18,.5,0xffeac8)
  b.box(x,1.14,0,.26,1.86,.26,accent(side))
}

export function decorate(b:Batch,road:Road,s:number,detailed:boolean,random:()=>number):void {
  const r=road.sample(s),next=road.sample(s+4)
  const water=r.zone==='滨水大道',shops=r.zone==='商圈慢车',high=r.zone==='高架夜景'
  const portal=r.zone==='隧道入口'||r.zone==='隧道出口'
  const portalIndex=(r.section??0)+(r.zone==='隧道入口'?1:0)
  const portalEnd=road.landmarks?.[portalIndex]?.s??s
  const a=edge(r),delta=edge(next)-a
  for(const side of sides){
    const x=a*side, color=accent(side)
    // 以两端实际路肩为基准缝合，路宽、弯向、坡度变化和分块边界都不留缝。
    const strip=(d1:number,y1:number,d2:number,y2:number,c:number,end1=d1+delta,end2=d2+delta)=>{
      const p=b.local(d1*side,y1),q=b.local(d2*side,y2)
      b.at(next)
      b.quad(p,q,b.local(end2*side,y2),b.local(end1*side,y1),c)
      b.at(r)
    }
    strip(a,-.18,a,.58,0x374264)
    strip(a,.58,a+.29,.58,0x737da3)
    strip(a+.03,.83,a+.03,.95,r.tunnel?0xffc47a:color)
    if(s%8===0)b.box(x+side*.11,.46,0,.17,.49,.23,0xb7c3db)
    if(r.tunnel){
      const w=a+1.34
      strip(a,.57,w,1.14,0x50516a)
      strip(w,1.14,w,5.24,s%32===0?0x41405e:0x33334f)
      strip(w,5.24,5.4,8.1,0x252743,w+delta,5.4)
      strip(5.4,8.1,0,8.1,0x161b33,5.4,0)
      strip(w-.04,2.66,w-.04,2.83,0xc08358)
      strip(w-.04,4.35,w-.04,4.54,0x22243d)
      if(s%8===0)b.segment(b.local(side*(w-.03),1.15),b.local(side*(w-.03),5.17),.036,0x1c263d)
      if(s%12!==0)strip(5.1,8,4.58,8,0xffe4a8,5.1,4.58)
      if(s%24===0){
        b.segment(b.local(side*(w-.08),1.08),b.local(side*(w-.08),5.24),.11,cyan)
        b.segment(b.local(side*w,5.16),b.local(side*5.36,8),.11,cyan)
      }
      continue
    }
    if(water || high){
      const y=high?-21:side<0?-3:-.32
      strip(a,-.18,a,y,0x343650)
      strip(a,y,134,y,water&&side<0?0x12244d:0x222742,a+delta,134)
      if(water&&side<0){
        // 水面低于路肩，倒影拆成间隔不一的亮片，让岸边视线保持通透。
        for(let i=0;i<(detailed?5:2);i++){
          const k=(s*17+i*61)%103
          const u=-47-22*Math.sin(k*.16)-i*4,v=y+.05,z=-i*.8
          const width=1.3+Math.abs(k%6)
          b.quad(b.local(u,v,z),b.local(u+width,v,z),b.local(u+width,v,z-.27),
            b.local(u,v,z-.27),i%2?0xde69d8:0x54daff,.45)
        }
      }
    }
    if(s%40===(side>0?20:0))streetlight(b,x+side*.7)
    if(s%32===(side>0?16:0) && !(water && side<0 && s%96===0)){
      const far=water&&side<0?105:55
      tower(b,side*(far+random()*18),high?-21:water&&side<0?-3:-2,false,false,detailed,random)
    }
    if((shops||high||water&&side>0) && s%(shops?20:40)===(side>0?8:0)){
      tower(b,side*(23+random()*5),high?-21:0,true,shops,detailed,random)
    }
    if(portal){
      const height=(m:number)=>2.1+3.5*Math.max(0,1-Math.abs(m-portalEnd)/360)
      const h=height(s),k=height(s+4),w=edge(next)
      const base=b.local(side*(a+.84),-.4),top=b.local(side*(a+.84),h)
      b.at(next)
      const end=b.local(side*(w+.84),k)
      b.quad(base,top,end,b.local(side*(w+.84),-.4),0x394169)
      b.segment(top,end,.11,color)
      b.at(r)
    }
  }
  if(r.tunnel){
    // 在入口与出口各留一圈明亮的外框，顶板高于赛车和跟拍镜头。
    if(!road.sample(s-4).tunnel || !next.tunnel){
      const z=next.tunnel ? .15 : -4.1
      b.box(0,8,z,29,3.5,2.2,0x414060)
      b.box(0,8,z+1.12,19,.37,.18,0xffd283)
      for(const side of sides)b.box(side*(a+3.74),-1,z,4.6,9,2.2,0x454666)
    }
  }else if(water){
    if(road.endless?s-(road.landmarks?.[r.section!]?.s??0)===112:s===112)wheel(b,detailed)
    if(s%632===292)ferry(b)
  }else if(r.zone==='湿滑立交'){
    if(s%296===96)flyover(b,r)
  }else if(high){
    const left=road.length-s
    if(road.endless ? s%192===0 : left>=56 && left%(left<=400?64:192)===0)arch(b,r)
  }
}
