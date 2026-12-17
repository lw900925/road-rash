import type { Road } from '../../core/types'
import { Batch } from './batch'

import {decorate as neon} from './neon'
import {decorate as highland} from './highland'
import {decorate as snow} from './snow'

const decorate={neon,highland,snow}
const colors={sunset:0xec482e,neon:0xea3494,highland:0xe55c1c,snow:0x1683bd}
const TAU=Math.PI*2

function randomSequence(seed:number){
  let x=(seed^0x2d6b2a7e)>>>0
  return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296}
}

function mesa(b:Batch,d:number,width:number,h:number,random:()=>number){
  const n=10
  const offsets=Array.from({length:n},()=>random()*.38+.73)
  const row=(f:number,y:number)=>offsets.map((r,i)=>{
    const a=i*TAU/n
    return b.local(d+width*f*r*Math.cos(a),y, width*f*r*Math.sin(a))
  })
  let prev=row(1.28,-4)
  const layers=[
    [.86,h*.29,0xb45331],[.78,h*.38,0xcc6841],[.79,h*.42,0x90412f],
    [.66,h*.70,0xaa4933],[.68,h*.74,0xcd7246],[.52,h*.98,0x9e412b],
    [.42,h,0xd97141]
  ]
  for(const [radius,height,color] of layers){
    const next=row(radius,height)
    for(let i=0;i<n;i++){
      const j=(i+1)%n
      const bright=.72+Math.cos((i+2)*TAU/n)*.32+random()*.075
      b.quad(prev[i],prev[j],next[j],next[i],color,bright)
    }
    prev=next
  }
  const top=b.local(d,h)
  for(let i=1;i<=n;i++) b.quad(top,prev[i-1],prev[i%n],top,0xe7894d)
}

function cactus(b:Batch,d:number,h:number){
  const green=0x3d5941
  const r=h*.066
  b.box(d,-.55,0,r,h+.55,r,green)
  for(const sign of [-1,1]){
    const y=h*(sign<0?.42:.28)
    b.box(d+sign*r,y,0,2*r,r,r,green)
    b.box(d+sign*1.82*r,y,0,r,h*(sign<0?.38:.33),r,green)
  }
}

function palm(b:Batch,d:number,h:number,random:()=>number){
  b.box(d,-.42,0,.34,h+.42,.33,0x573037)
  const a=b.local(d,h)
  for(let j=0;j<11;j++){
    const angle=TAU*(j+.21*random())/11
    const x=Math.cos(angle),z=Math.sin(angle),len=2+random()*1.58
    const height=h+random()*1.62-.5
    const p=b.local(d+x*len*.49+z*.31,height,z*len*.49-x*.31)
    const q=b.local(d+x*len*.49-z*.31,height,z*len*.49+x*.31)
    const end=b.local(d+x*len,height-.38-random()*2,z*len)
    const c=j%2?0x3c3b39:0x36483c
    b.quad(a,p,q,a,c);b.quad(p,end,q,p,c,.79)
    b.quad(a,b.local(d+x*.7,h-.43,z*.7),end,a,0x322539)
  }
}

function motel(b:Batch,d:number){
  b.box(d,-.65,0,15,5.05,11,0xe1855c)
  b.box(d,4.03,0,16,.68,12,0xae3127)
  b.box(d,4.12,0,16.04,.19,12.07,0xffcd74)
  for(let j=-2;j<=2;j++){
    b.box(d+2.65*j,.5,5.58,2.2,2.43,.2,0x413346)
    b.box(d+2.65*j,.84,5.71,1.84,1.7,.14,j%2===0?0xffbf6c:0x74526a)
    b.box(d+2.65*j-1.19,-.5,6.55,.22,4.8,.22,0xeecc92)
  }
  b.box(d,3.25,6.3,15.2,.32,2.2,0xbc3927)
  const x=d-Math.sign(d)*7.8
  b.box(x,-.54,9,.3,8.2,.29,0x50313b)
  b.panel(x,6.63,9.2,6.5,3.2,0)
}

function town(b:Batch,d:number,random:()=>number){
  const floors=2+Math.floor(random()*7)
  const width=7+random()*7
  const base=3.05*floors
  b.box(d,-1.8,0,width,base+1.8,13,random()>.45?0x9b5850:0x574157)
  b.box(d,base,0,width+.6,.36,13.5,0x392b42)
  b.box(d+1.22,base,0,3.36,1.61,4,0x72505c)
  for(let f=0;f<floors;f++){
    for(const off of [-.3,0,.3]){
      const c=random()>.52?0xfca158:0x352a48
      const left=d-Math.sign(d)*(width/2+.09)
      // 避免额外模型，每扇窗只使用一个面
      const x=d+off*width,y=f*3.05+1.1,z=off*13
      b.quad(b.local(x-1,y,6.59),b.local(x+1,y,6.59),b.local(x+1,y+1.27,6.59),b.local(x-1,y+1.27,6.59),c)
      b.quad(b.local(left,y,z-1),b.local(left,y,z+1),b.local(left,y+1.27,z+1),b.local(left,y+1.27,z-1),c)
    }
  }
}

function utilityPole(b:Batch,road:Road,s:number,side:number){
  const a=road.sample(s),end=road.sample(s+40)
  const d=side*(a.width*.5+5)
  b.at(a).box(d,-.65,0,.23,10.96,.23,0x533037)
  for(const y of [8.05,9.49])b.box(d,y,0,3,.15,.21,0x452738)
  b.box(d+.25,7.42,0,.37,.67,.45,0x777679)
  for(const off of [-1.16,0,1.16]){
    const y=off===0?10.24:9.72
    b.box(d+off,y-.21,0,.16,.28,.17,0x352932)
    let prev=b.local(d+off,y)
    const next=b.at(end).local(side*(end.width*.5+5)+off,y)
    b.at(a)
    const start=prev
    for(let i=1;i<=8;i++){
      const u=i/8
      const pos=b.local(0,0)
      for(let j=0;j<3;j++) pos[j]=start[j]+(next[j]-start[j])*u
      pos[1]-=.87*4*u*(1-u)
      b.segment(prev,pos,.031,0x392639)
      prev=pos
    }
  }
}

function post(b:Batch,d:number,c:number){
  b.box(d,-.11,0,.126,.99,.125,c)
  b.box(d,.54,0,.14,.19,.15,0xffc26c)
}

function rail(b:Batch, road:Road,s:number,side:number){
  const edge=(p:number,y:number)=>{
    const r=road.sample(p)
    return b.at(r).local(side*(r.width*.5+r.shoulder),y)
  }
  const hi=edge(s,.74), end=edge(s+4,.74)
  b.quad(edge(s,.44),edge(s,.67),edge(s+4,.67),edge(s+4,.44),0xa37e7b)
  b.quad(edge(s,.67),hi,end,edge(s+4,.67),0xffbc72)
  const a=road.sample(s)
  post(b.at(a),side*(a.width*.5+a.shoulder+.04),0x593b3b)
}

function marker(b:Batch,road:Road,s:number,side:number,tile:number,w=3.2,h=1.56){
  const a=road.sample(s)
  const d=(a.width/2+3.24)*side
  b.at(a).box(d,-.44,0,.15,3.1,.15,0x53353b)
  b.panel(d,1.78,.12,w,h,tile)
}

function railway(b:Batch) {
  for(const d of [-44,-26,-13,13,26,44]){
    b.box(d,-4,0,1.8,10,3.3,0x624456)
    b.box(d,5.7,0,4,.75,4,0x8a6060)
  }
  b.box(0,6.4,0,128,1.12,4.3,0x6a4451)
  b.box(0,7.35,2.21,128,.16,.1,0xffbb68)
  for(let i=-6;i<=6;i++){
    const x=i*9.6
    b.box(x,8.21,0,9.25,3.52,3.3,[0xd45932,0x376874,0xc98c43][(i+6)%3])
    b.box(x,7.92,0,9.57,.36,3.47,0x513645)
    for(const side of [-1,1])b.box(x+side*3,7.5,0,2.1,.6,2.42,0x282031)
    for(let j=-4;j<=4;j++)b.box(x+j,8.34,1.65,.12,3.25,.11,0x935042)
  }
}

function station(b:Batch,side:number) {
  const x=side*21
  b.box(x,-.48,0,22,.5,29,0x775753)
  b.box(x,5.7,0,17,.73,22,0xbe3725)
  b.box(x,5.84,0,17.2,.19,22.2,0xffcd66)
  for(const k of [-1,1])for(const z of [-8,0,8]){
    b.box(x+5*k,-.4,z,.5,6.18,.5,0xeac18f)
    b.box(x+5*k,0,z,1.05,2.3,1.4,0xd13727)
    b.box(x+5*k,1.3,z,1.1,.78,1.48,0x462038)
  }
  b.panel(x,4.03,11.21,6.68,3.33,7)
}

export function scenery(road:Road, start:number, end:number, detailed:boolean) {
  const b=new Batch()
  const random=randomSequence(start)
  const theme=road.track??'sunset',original=theme==='sunset'&&road.length===8000
  for(let s=start;s<end;s+=4) {
    const sample=road.sample(s)
    b.at(sample)
    if(theme==='sunset'){
      const canyon=original?s>=2930 && s<5050:sample.zone==='红岩峡谷'
      const city=original?s>=6000:sample.zone==='暮色城镇'
      const urban=s<820 || city
      const downhill=original?s>=5000&&s<6000:sample.zone==='山坡长下坡'
      if(sample.zone==='服务区与铁路桥'){
        if(road.endless){
          const offset=s-(road.landmarks?.[sample.section!]?.s??0)
          if(offset===180)station(b,1)
          if(offset===440)railway(b)
        }else{
          if(s===11700||s===13940)railway(b)
          if(s===11600||s===13320||s===14600)station(b,s===13320?-1:1)
        }
      }
      for (const side of [-1,1]) {
        const edge=sample.width*.5+sample.shoulder
        if(canyon||Math.abs(sample.curvature)>.0008||downhill||s>road.length-400||s<140){
          rail(b,road,s,side)
        } else if(s%12===0)post(b,side*edge,0xe8c689)
        if (original && s%24===0 && Math.abs(sample.curvature)>.00245 && Math.sign(sample.curvature)!==side){
          marker(b,road,s,side,side<0?2:3,2.2,1.32)
        }
        if(s%40===0 && side===-1 && !canyon)utilityPole(b,road,s,side)
        if(s%40===0 && side===1 && !city && s>360)utilityPole(b,road,s,side)
        if (s%24===0 && city){
          const d=side*(edge+1.3)
          b.box(d,-.45,0,.16,8,.16,0x3c2c3b)
          b.box(d-side*1.32,7.41,0,2.75,.13,.19,0x4b3a43)
          b.box(d-side*2.48,7.26,0,1.1,.15,.54,0xffec9e)
        }
        if((s+side*12)%24===0 && (!urban || s>60)){
          const d=side*(edge+5+random()*4)
          if(city||s<750)palm(b,d,7+random()*5,random)
          else if(!canyon)cactus(b,d,3+random()*3)
        }
        if(s%40===0&&city) town(b,side*(26+random()*13),random)
        if(s%80===0&&city) town(b,side*(58+random()*19),random)
        if(s%80===0&&s>100&&s<740)motel(b,side*(28+random()*22))
        if ((s%24===0&&canyon) || (s%80===0&&!city)) {
          const x=canyon?24+random()*10:60+random()*32
          const height=canyon?20+random()*21:10+random()*19
          mesa(b,side*x,canyon?9+random()*4:12+random()*25,height,random)
        }
        if (s%8===0&& detailed) {
          const seed=randomSequence(s*2+side)
          const d=side*(edge+1.95+seed()*8.04)
          for(let j=0;j<3;j++){
            const w=.32+seed()*.61
            b.box(d+seed()*1.78,-.3,seed()*1.42,w,.48+.33*seed(),w,seed()>.5?0x784233:0x676136)
          }
        }
      }
      if(s===32){
        motel(b,23)
        palm(b,16.1,9,random);palm(b,28.5,10.3,random)
        cactus(b,-14.96,5)
      }
      if(original){
        if(s===60||s===440||s===1780||s===5640)marker(b,road,s,-1,7,5.1,3.3)
        if(s===68||s===1120||s===2512||s===2880)marker(b,road,s,1,4,5.6,2.7)
        if(s===5400||s===5892||s===6600||s===7200)marker(b,road,s,1,6,5,2.65)
      }
    }else{
      decorate[theme](b,road,s,detailed,random)
      b.at(sample)
    }
    if(!original){
      if(s%24===0){
        const turn=road.sample(s+80).curvature
        if(Math.abs(turn)>.0022 || sample.tunnel && Math.abs(turn)>.00125){
          const side=turn>0?-1:1, tile=side<0?2:3
          if(sample.tunnel)b.panel(side*(sample.width/2+sample.shoulder+.5),1.8,0,1.55,.96,tile)
          else marker(b,road,s,side,tile,2.2,1.32)
        }
      }
      if(s===60)marker(b,road,s,-1,7,4.4,2.2)
      if(s===88)marker(b,road,s,1,0,5.2,2.6)
      if(!sample.tunnel&&road.landmarks?.some(m=>m.s>=s+100 && m.s<s+104)){
        marker(b,road,s,1,(road.endless?s%4000<2000:s<road.length*.55)?4:6,4,2)
      }
    }
    if(s>=0&&s%12===0&&s<48){
      for(const side of [-1,1]){
        if(side>0 && s===12)continue
        const x=(sample.width*.5+1.9)*side
        b.box(x,-.24,0,.095,5.14,.1,0x573348)
        b.panel(x+.63*side,2.36,.062,1.24,2.38,1)
      }
    }
    if(s===road.length){
      const post=original?9.22:sample.width/2+sample.shoulder+.35, w=(2*post+.44)/32
      for(const side of [-1,1])b.box(side*post,-.62,0,.65,9.37,1.24,colors[theme])
      b.box(0,6.1,0,post*2+.69,2.64,1,theme==='sunset'?0xd1362a:colors[theme])
      b.panel(0,5.67,.58,9.16,3.63,5)
      for(let i=-16;i<16;i++)for(let j=0;j<2;j++){
        b.box((i+.5)*w,4.98+j*.55,0,w,.55,.84,(i+j)%2?0xffe3ba:0x352739)
      }
    }
  }
  return b.finish()
}
