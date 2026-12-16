import { chrome, coal, graphite, ivory, Parts, rubber, signs, steel, visor } from './shapes'

export function automobile(kind:'sedan'|'pickup'|'truck',paint:number){
  const p=new Parts()
  const truck=kind==='pickup'
  const bumper=truck?.52:.426,roof=truck?1.767:1.426
  const glass=truck?1.239:1.09
  const base=truck?1.043:.851, back=truck?.296:1.405
  p.loft(graphite,[[-2.344,bumper,.791,.196],[-1.297,bumper,.878,.222],[1.29,bumper,.879,.208],[2.345,bumper,.784,.186]],.26)
  p.loft(paint,[[-2.346,bumper+.126,.823,.202],[-1.143,bumper+.202,.9,base-bumper-.202],
    [1.239,bumper+.189,.9,base-bumper-.167],[2.342,bumper+.196,.864,base-bumper-.172]],.196)
  p.loft(visor,[[-1.247,base,.83,.028],[-.546,glass,.763,roof-glass-.047],
    [truck?.222:.713,glass,.733,roof-glass-.045],[back,base,.835,.037]],.135)
  p.loft(paint,[[-.567,roof-.037,.72,.043],[truck?.232:.564,roof-.049,.731,.057],[truck?.247:.78,roof-.092,.71,.022]],.296)
  if(truck){
    // 货斗凹槽与两侧护栏。
    p.box(rubber,[0,1.065,1.334],[1.642,.05,1.877])
    p.box(paint,[0,1.148,2.264],[1.707,.19,.137])
    p.box(steel,[0,1.165,2.34],[.277,.061,.022])
    for(let k=-4;k<=4;k++)p.box(graphite,[k*.153,1.096,1.344],[.054,.014,1.834])
  }
  p.box(coal,[0,bumper+.107,-2.354],[.844,.241,.015])
  p.box(steel,[0,bumper+.19,-2.368],[.794,.032,.014])
  p.box(coal,[0,bumper+.068,2.355],[1.57,.167,.027])
  p.box(ivory,[0,bumper+.073,2.378],[.426,.133,.013])
  p.box(0xff2c1d,[0,roof-.078,truck?.248:.786],[.5,.04,.024],2.4)
  for(const s of signs){
    if(truck)p.box(paint,[s*.828,1.124,1.315],[.124,.261,2.043])
    p.rod(paint,[s*.835,base,-1.219],[s*.733,roof-.057,-.529],.044)
    p.rod(paint,[s*.833,base,back],[s*.726,roof-.076,truck?.212:.721],truck?.047:.074)
    p.rod(rubber,[s*.875,base,.012],[s*.742,roof-.059,.018],.046)
    p.box(paint,[s*.921,base+.112,-.976],[.225,.115,.145])
    p.box(steel,[s*.9,base-.126,-.186],[.021,.037,.191])
    if(!truck)p.box(steel,[s*.9,base-.126,.959],[.021,.037,.191])
    p.box(0xff2f1e,[s*.601,bumper+.282,2.339],[.493,.156,.041],2.24)
    p.box(0xffbd71,[s*.69,bumper+.31,2.364],[.21,.035,.02],2)
    p.box(0xffebbc,[s*.633,bumper+.197,-2.348],[.413,.142,.044],2.1)
    p.box(0xfff3de,[s*.638,bumper+.154,-2.365],[.397,.041,.026],3)
    p.box(chrome,[s*.616,bumper-.112,2.331],[.184,.061,.076])
    for(const z of [-1.415,1.49]){
      const r=truck?.424:.341
      p.rod(rubber,[s*.674,r,z],[s*.926,r,z],r,r,14)
      p.rod(steel,[s*.914,r,z],[s*.94,r,z],r*.61,r*.56,10)
      p.rod(graphite,[s*.94,r,z],[s*.944,r,z],r*.31,r*.31,8)
    }
  }
  return p
}
