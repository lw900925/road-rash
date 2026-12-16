import type { Road, RoadSample } from '../../core/types'
import type { Batch } from './batch'

const sides=[-1,1]
const edge=(a:RoadSample)=>a.width/2+a.shoulder

// 每一节都按两端道路的实际宽度与坡度取点，桥台、回头弯及相邻网格块共用端点。
function rails(b:Batch,a:RoadSample,end:RoadSample,detailed:boolean){
  for(const side of sides){
    const d=side*edge(a)
    const at=(r:RoadSample,y:number)=>b.at(r).local(side*edge(r),y)
    const top=at(a,.82),next=at(end,.82)
    b.quad(at(a,.4),at(end,.4),at(end,.71),at(a,.71),a.bridge?0xbd3f29:0x627580)
    b.quad(at(a,.71),at(end,.71),next,top,a.bridge?0xffb342:0xe3ebde)
    b.at(a)
    if(a.s%8===0 || detailed){
      b.box(d+side*.08,-.1,0,.18,1.02,.21,0x394857)
      if(a.s%8===0)b.box(d,.78,.01,.16,.23,.16,0xffc138)
    }
  }
}

// 山墙从暗色山脚过渡到赭红岩层，横向错动的岩层顶面形成不规则台阶。
function crag(b:Batch,d:number,r:number,h:number,seed:number,red:boolean,base=-9){
  const n=7
  const ring=(radius:number,y:number)=>Array.from({length:n},(_,i)=>{
    const angle=2*Math.PI*i/n+seed
    const f=r*radius*(.91+.09*Math.sin(11*angle+seed))
    return b.local(d+f*Math.cos(angle)+y*.046,y*(1+.05*Math.cos(angle*3)),f*Math.sin(angle))
  })
  let prev=ring(1,base)
  const row=(radius:number,y:number,c:number)=>{
    const next=ring(radius,h*y)
    for(let i=0;i<n;i++){
      const j=(i+1)%n
      b.quad(prev[i],prev[j],next[j],next[i],c,.8+.24*Math.cos(i*2*Math.PI/n+seed-.88))
    }
    prev=next
  }
  if(red){
    row(.8,.23,0x9c4939)
    row(.66,.31,0xe69359)
    row(.58,.6,0xc3583b)
    row(.54,.65,0xf7b468)
    row(.52,.7,0x934134)
    row(.45,.95,0xcf6743)
    row(.38,1,0xf39e5f)
  }else{
    row(.66,.34,0x475953)
    row(.41,.68,0x6d7d79)
    row(.1,1,0x85958d)
  }
  for(let i=1;i<n-1;i++)b.quad(prev[0],prev[i],prev[i+1],prev[0],red?0xf4b16a:0xbac4b3)
}

function pine(b:Batch,d:number,h:number,seed:number,detailed:boolean){
  const color=seed<.5?0x266352:0x35684b
  b.box(d,-1.8,0,h*.047,h*.4+1.8,h*.047,0x684531)
  const n=detailed?6:4
  if(detailed && Math.abs(d)<15){
    const w=h*.14
    b.quad(b.local(d-w,.035),b.local(d,.046,w*.9),b.local(d+1.7*w,.04),b.local(d,.04,-w*.9),0x746244)
  }
  for(const k of (detailed?[0,1,2]:[0,2])){
    const y=h*(.18+k*.19),r=h*(.215-k*.038)
    const tip=b.local(d,y+h*(.57-k*.065))
    const leaf=(i:number)=>{
      const a=i*Math.PI*2/n+k+seed
      return b.local(d+Math.cos(a)*r,y+.04*h*Math.sin(a*3),Math.sin(a)*r)
    }
    for(let i=0;i<n;i++)b.quad(leaf(i),leaf(i+1),tip,tip,color,.69+.13*k+.24*Math.sin(i*2*Math.PI/n+seed))
  }
}

// 两侧石滩包住河水，外岸逐渐向松林收窄。
function river(b:Batch,a:RoadSample,end:RoadSample,finish:number){
  const row=(p:RoadSample)=>{
    const bank=11.7+.6*Math.sin(.03*p.s)
    const w=1.3+(5.9+1.4*Math.sin(.048*p.s))*Math.min(1,(finish-p.s)/72)
    b.at(p)
    return [b.local(bank-1.7,-.25),b.local(bank,.59),b.local(bank+.42,.45),
      b.local(bank+w*.4,.46),b.local(bank+w,.46),b.local(bank+w+.8,.82),b.local(bank+w+3,-1)]
  }
  const l=row(a),r=row(end)
  const colors=[0x9a8365,0xc3bc94,0x54b8ae,0x388f97,0xa69d7a,0x887256]
  colors.forEach((c,i)=>b.quad(l[i],r[i],r[i+1],l[i+1],c))
  b.at(a)
  if(a.s%12===0)b.box(12.1,.21,0,1.1,.57,.85,0x857269)
  if(end.s===finish)b.box(12.6,-.15,-2,3.2,.89,4.3,0x92805d)
}

function jumpSign(b:Batch,d:number,direction:number){
  b.box(d,-.2,0,.15,3.36,.17,0x3e4f5a)
  const triangle=(r:number,y:number,z:number,c:number)=>{
    const top=b.local(d,y+1.75*r,z)
    b.quad(b.local(d-r,y,z),b.local(d+r,y,z),top,top,c)
  }
  triangle(1.34,2.92,.11,0x212f35)
  triangle(1.13,3.04,.14,0xffbf29)
  const tip=b.local(d+.53,4.03,.17)
  b.quad(b.local(d-.72,3.34,.17),b.local(d+.53,3.34,.17),tip,tip,0x202631)
  if(direction)b.panel(d,1.39,.12,2.24,1.27,direction>0?2:3)
}

function flags(b:Batch,d:number){
  b.box(d,-.38,0,.12,6.25,.13,0x405057)
  // 山口的三色风向旗。
  const colors=[0xd94c30,0xffbd35,0x1a998a]
  for(let i=0;i<3;i++){
    const y=5.7-i*.95
    const p=b.local(d,y-.35,-2.8+i*.38)
    b.quad(b.local(d,y),b.local(d,y-.84),p,p,colors[i])
  }
}

function tower(b:Batch,d:number,detailed:boolean){
  const steel=0xc94b2e,light=0xff9a47
  for(const side of sides){
    b.box(side*d,-68,0,2.95,66,4.8,0x5f6470)
    b.box(side*d,-2.5,0,2.2,33,3.6,steel)
    b.box(side*d,29,0,2.6,2.6,4.1,light)
    b.box(side*d,31.6,0,.54,.8,.6,0xff5035)
    if(detailed){
      b.box(side*(d-.8),.4,1.84,.27,28.6,.18,light)
      b.box(side*(d+.75),.4,1.84,.29,28.6,.18,0x7a302a)
      for(let i=0;i<4;i++)b.box(side*d,2.4+6*i,0,2.45,.42,3.86,0xbd3924)
    }
    b.segment(b.local(side*(d-.5),9.2),b.local(side*4,15.75),.53,steel)
    b.segment(b.local(-side*(d-.7),16.75),b.local(side*(d-.7),26.1),.41,steel)
  }
  for(const y of [-3,15,26]){
    b.box(0,y,0,2*d,2.2,2.8,steel)
    if(detailed)b.box(0,y+.35,1.5,2*d,.28,.23,light)
  }
}

function bridge(b:Batch,road:Road,a:RoadSample,end:RoadSample,detailed:boolean){
  const id=a.section!, landmarks=road.landmarks!
  const from=landmarks[id].s,length=landmarks[id+1].s-from
  const m=a.s-from
  // 桥头各留半跨作为锚跨。长桥加塔，保证从当前塔门看得见下一跨。
  const span=length<=800?200:240
  const height=(s:number)=>{
    if(s<span/2 || s>length-span/2)return 1.2+28.8*Math.min(s,length-s)/(span/2)
    const t=((s+span/2)%span)/span
    return 30-4*25.8*t*(1-t)
  }
  const d=edge(a)+1.56
  if(m%span===span/2)tower(b,d,detailed)
  for(const side of sides){
    const x=d*side
    const p=b.at(a).local(x,height(m))
    const q=b.at(end).local(x,height(m+4))
    b.segment(p,q,.2,0xa83826)
    if(m%8===0)b.segment(b.at(a).local(x,.16),p,.085,0x364461)
    if(m%8===0)b.at(a).box(x,.07,0,.44,1.15,.48,0xdf6034)
    if(m===0||m+4===length)b.at(a).box(x,-2,m===0?-1.6:-2.4,2.6,4.5,4.8,0xa34b38)
    // 以绝对里程连续拼接峡谷两岸和桥面边梁，桥底留出真实水面高差。
    const bank=(r:RoadSample)=>{
      const w=side*(31+7*Math.cos(.03*r.s)+2*Math.sin(.09*r.s))
      const y=-15+4*Math.sin(.054*r.s)+7*Math.cos(.021*r.s+side)
      b.at(r)
      return [b.local(0,-64),b.local(w,-64),b.local(w*1.44,-45),b.local(w*1.6,-42),
        b.local(w*1.74,-26),b.local(w*1.93,-24),b.local(w*2.22,y+5),b.local(w*3.1,y+7)]
    }
    const here=bank(a),there=bank(end)
    const color=[0x268796,0x733e3c,0xb66846,0x934632,0xd0834d,0xb55d44,0x68694f]
    color.forEach((c,i)=>b.quad(here[i],there[i],there[i+1],here[i+1],c))
    b.at(a)
    if((m+side*12)%48===0){
      const variation=Math.sin(a.s*1.71+side)
      crag(b,side*(87+14*variation),38+variation*6,29+variation*24,.5+variation*.4,true,-67)
    }
    if(m%20===0)b.box(side*17,-64,0,5,.08,.4,0x98e6dc)
    if(m%8===0){
      b.box(side*(d-.85),-1.6,-4,1.8,1.61,8,0x52475a)
      b.box(side*(d-.74),-.17,-4,1.8,.21,8,0xc4552e)
      b.segment(b.local(x,-1.52),b.local(x,0,-8),.12,0xc75c34)
    }
  }
  if(m===0 || m+4===length)b.box(0,-68,m===0?1:-5,165,67.9,2,0x935238)
}

export function decorate(b:Batch,road:Road,s:number,detailed:boolean,random:()=>number):void {
  const a=road.sample(s),end=road.sample(s+4)
  rails(b,a,end,detailed)
  if(a.bridge){
    bridge(b,road,a,end,detailed)
    return
  }
  const valley=a.zone==='河谷缓坡',forest=a.zone==='松林爬升'
  const red=a.zone==='红岩折返'||a.zone==='峡谷入口',ridge=a.zone==='山脊飞坡'
  if(valley)river(b,a,end,road.landmarks![a.section!+1].s)
  // 第一组只预告坡顶。第二组已驶出入脊弯，才标明落地后的转向。
  const early=ridge && road.sample(s+136).landing&&!road.sample(s+132).landing
  const near=ridge && road.sample(s+68).landing&&!road.sample(s+64).landing
  let direction=0
  if(near){
    for(let m=s+68;m<s+700;m+=8){
      const lane=road.sample(m)
      if(!lane.landing&&Math.abs(lane.curvature)>.0001){
        direction=lane.curvature
        break
      }
    }
  }
  for(const side of sides){
    if(early||near)jumpSign(b,side*(edge(a)+1.85),direction)
    if((ridge&&s%48===0) || (a.zone==='山口终点' && s%24===0))flags(b,side*(edge(a)+1.4))
    const offset=s+side*12
    if(offset%72===0)crag(b,side*(79+random()*25),43+12*random(),28+56*random(),random(),red || valley)
    if(red){
      // 急弯内侧留白，外侧用近岩壁强调折返方向。
      if(offset%24===0){
        const outer=side*a.curvature<=0
        const h=outer?18+random()*29:4+random()*5
        crag(b,side*(outer?27+random()*5:40),14+random()*3.5,h,random(),true)
      }
      if(detailed && offset%16===0)pine(b,side*14,5+2*Math.sin(s),.36,false)
    }else if(forest){
      if(s%8===0)pine(b,side*(12.8+random()*8),7+random()*9,random(),detailed)
      if(offset%8===0)pine(b,side*(21+random()*15),12+random()*11,random(),false)
    }else{
      if(offset%24===0)pine(b,side*((valley&&side>0?24:14)+random()*8),6+random()*(ridge?3:9),random(),detailed)
      if(offset%48===0)crag(b,side*(39+random()*9),16+random()*8,7+random()*(ridge?8:18),random(),valley)
    }
  }
}
