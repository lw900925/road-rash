import { chrome, coal, graphite, ivory, Parts, rubber, signs, steel, visor } from './shapes'

export function automobile(kind:'sedan'|'pickup'|'truck',paint:number){
  if(kind==='truck') return boxTruck(paint)
  const p=new Parts()
  const pickup=kind==='pickup'
  const bumper=pickup?.52:.426,roof=pickup?1.767:1.426
  const glass=pickup?1.239:1.09
  const base=pickup?1.043:.851, back=pickup?.296:1.405
  p.loft(graphite,[[-2.344,bumper,.791,.196],[-1.297,bumper,.878,.222],[1.29,bumper,.879,.208],[2.345,bumper,.784,.186]],.26)
  p.loft(paint,[[-2.346,bumper+.126,.823,.202],[-1.143,bumper+.202,.9,base-bumper-.202],
    [1.239,bumper+.189,.9,base-bumper-.167],[2.342,bumper+.196,.864,base-bumper-.172]],.196)
  p.loft(visor,[[-1.247,base,.83,.028],[-.546,glass,.763,roof-glass-.047],
    [pickup?.222:.713,glass,.733,roof-glass-.045],[back,base,.835,.037]],.135)
  p.loft(paint,[[-.567,roof-.037,.72,.043],[pickup?.232:.564,roof-.049,.731,.057],[pickup?.247:.78,roof-.092,.71,.022]],.296)
  if(pickup){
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
  p.box(0xff2c1d,[0,roof-.078,pickup?.248:.786],[.5,.04,.024],2.4)
  for(const s of signs){
    if(pickup)p.box(paint,[s*.828,1.124,1.315],[.124,.261,2.043])
    p.rod(paint,[s*.835,base,-1.219],[s*.733,roof-.057,-.529],.044)
    p.rod(paint,[s*.833,base,back],[s*.726,roof-.076,pickup?.212:.721],pickup?.047:.074)
    p.rod(rubber,[s*.875,base,.012],[s*.742,roof-.059,.018],.046)
    p.box(paint,[s*.921,base+.112,-.976],[.225,.115,.145])
    p.box(steel,[s*.9,base-.126,-.186],[.021,.037,.191])
    if(!pickup)p.box(steel,[s*.9,base-.126,.959],[.021,.037,.191])
    p.box(0xff2f1e,[s*.601,bumper+.282,2.339],[.493,.156,.041],2.24)
    p.box(0xffbd71,[s*.69,bumper+.31,2.364],[.21,.035,.02],2)
    p.box(0xffebbc,[s*.633,bumper+.197,-2.348],[.413,.142,.044],2.1)
    p.box(0xfff3de,[s*.638,bumper+.154,-2.365],[.397,.041,.026],3)
    p.box(chrome,[s*.616,bumper-.112,2.331],[.184,.061,.076])
    for(const z of [-1.415,1.49]){
      const r=pickup?.424:.341
      p.rod(rubber,[s*.674,r,z],[s*.926,r,z],r,r,14)
      p.rod(steel,[s*.914,r,z],[s*.94,r,z],r*.61,r*.56,10)
      p.rod(graphite,[s*.94,r,z],[s*.944,r,z],r*.31,r*.31,8)
    }
  }
  return p
}

/** 8.40 米厢式卡车。原点在车体地面投影中心，-Z 为驾驶室。 */
function boxTruck(paint:number) {
  const p=new Parts()
  p.box(graphite,[0,.69,0],[1.88,.46,8.15])
  p.loft(paint,[[-4.14,1.16,1.102,.586],[-3.94,1.20,1.14,.62],[-1.74,1.20,1.14,.62]],.15)
  p.loft(visor,[[-4.096,1.83,1.068,.18],[-3.89,2.03,1.074,.417],[-1.8,2.03,1.074,.417]],.14)
  p.loft(paint,[[-3.96,2.46,1.102,.065],[-2.78,2.58,1.14,.191],[-1.71,2.62,1.14,.233]],.15)
  p.box(coal,[0,1.16,-4.151],[1.316,.596,.028])
  p.box(steel,[0,.609,-4.14],[2.298,.201,.12])
  for(let i=0;i<4;i++) p.box(steel,[0,.952+i*.125,-4.176],[1.26,.025,.02])
  p.box(chrome,[0,1.137,-4.185],[.227,.142,.022])

  // 后门分缝、包角、反光条和高位示廓灯，在逆光下也能看清车宽。
  p.box(0xe9dbc3,[0,2.135,1.264],[2.414,2.42,5.668])
  p.box(steel,[0,.986,1.265],[2.46,.15,5.71])
  p.box(chrome,[0,3.287,1.265],[2.46,.126,5.71])
  p.box(graphite,[0,2.159,4.108],[.041,2.19,.026])
  p.box(graphite,[0,.72,4.128],[2.398,.414,.112])
  p.box(steel,[0,.389,4.12],[2.38,.129,.148])
  p.box(ivory,[0,.733,4.187],[.493,.182,.018])
  for(const s of signs) {
    p.box(paint,[s*1.073,2.008,-2.039],[.108,.946,.57])
    p.rod(paint,[s*1.052,1.673,-4.099],[s*1.052,2.48,-3.884],.054)
    p.box(rubber,[s*1.176,1.993,-3.806],[.098,.384,.183])
    p.box(steel,[s*1.107,.608,-1.971],[.18,.222,.674])
    p.box(0xfff1c0,[s*.905,.994,-4.161],[.34,.206,.046],2.9)
    p.box(0xffac28,[s*.905,1.164,-4.161],[.34,.067,.046],2)
    p.box(0xffc451,[s*.864,2.483,-3.955],[.2,.063,.031],2.3)
    p.box(paint,[s*1.214,2.115,1.267],[.016,.755,5.619])
    p.box(paint,[s*.59,2.115,4.105],[1.12,.755,.014])
    for(let i=0;i<3;i++) {
      const z=-.95+i*.499
      p.rod(ivory,[s*1.218,1.77,z],[s*1.218,2.46,z+.355],.012,.012,4)
    }
    for(const z of [-1.521,4.05]) p.box(steel,[s*1.207,2.119,z],[.04,2.294,.079])
    for(const z of [-1.4,.408,2.217,3.963]) p.box(0xffae38,[s*1.22,1.083,z],[.02,.067,.205],2)
    p.box(steel,[s*.378,2.139,4.135],[.034,2.17,.04])
    p.box(chrome,[s*.476,1.61,4.161],[.208,.067,.023])
    for(const h of [1.29,2.909]) p.box(graphite,[s*1.118,h,4.124],[.151,.067,.045])
    p.box(0xff3225,[s*.892,.763,4.189],[.486,.154,.02],2.5)
    p.box(0xffbd5c,[s*1.029,.763,4.196],[.129,.138,.008],2.2)
    p.box(0xff2b23,[s*1.01,3.283,4.13],[.242,.064,.025],2.5)
    for(const z of [-3.026,1.942,3.107]) {
      p.rod(rubber,[s*.733,.512,z],[s*1.154,.512,z],.512,.512,16)
      p.rod(steel,[s*1.148,.512,z],[s*1.166,.512,z],.322,.304,12)
      p.rod(graphite,[s*1.166,.512,z],[s*1.18,.512,z],.164,.164,8)
    }
  }
  return p
}
