import type { Mounts } from './bike-fit'
import { chrome, coal, gold, graphite, ivory, Parts, rubber, signs, steel, visor, type XYZ } from './shapes'

const alloy=0x686e7f, lens=0xdcfaff, red=0xff2112

/** 贴合车轮的挡泥板，两层切面形成翻边。 */
function fender(p:Parts,color:number,r:number,axle:number,w:number,clearance:number) {
  const arc=(radius:number,t:number):[number,number]=>[axle+radius*Math.sin(t),r+radius*Math.cos(t)]
  const angles=[-.85,-.65,-.45,-.22,0,.22,.45,.65,.85]
  p.loft(color,angles.map(t=>[...arc(r+clearance,t),w*(1-.16*t*t),.021]),.48)
  p.loft(steel,angles.map(t=>[...arc(r+clearance+.021,t),w*.1,.005]))
}

/** 两段缩口排气管，包括深色内壁和外缘。 */
function exhaust(p:Parts,at:XYZ,end:XYZ,w:number,coat:number) {
  const [x,y,z]=end
  p.rod(coat,at,end,w*.76,w,12)
  p.rod(chrome,end,[x,y+.002,z+.025],w,w*.96,12)
  p.rod(coal,[x,y+.002,z+.025],[x,y+.004,z+.028],w*.76,w*.70,12)
}

function chassis(p:Parts,a:Mounts,c:number,full:boolean){
  const {axle,radius:r,saddle:[,y,z]}=a
  const x=a.rearWidth+.032
  const pivot=.447+(y-.8)*.58
  p.loft(graphite,[[-.413,pivot+.075,.086,.11],[-.16,pivot+.045,.154,.175],[.134,pivot,.14,.123],[.259,pivot,.088,.07]])
  for(const s of signs){
    // 摇臂、避震、三角车架和脚踏分别以轴心、座垫和实际踩踏点为基准。
    p.rod(alloy,[s*.134,pivot,.105],[s*x,r,axle],.052,.032,7)
    p.rod(steel,[s*x,r,axle],[s*(x+.017),r,axle],.032,.028)
    p.rod(c,[s*.095,y+.044,-.416],[s*.137,pivot,.105],.026)
    p.rod(alloy,[s*.14,pivot,.105],[s*.109,y-.044,z+.18],.022)
    p.rod(graphite,[s*.121,y-.069,z],[s*.126,y-.026,z+.379],.029)
    const [px,py,pz]=a.footpeg(s)
    p.rod(steel,[s*.138,pivot,.083],[px,py,pz],.018)
    p.rod(rubber,[px-s*.05,py,pz],[px+s*.05,py,pz],.019)
    p.rod(steel,[s*x,r+.052,axle-.148],[s*.122,y-.036,z+.151],.017)
    p.rod(gold,[s*x,r+.052,axle-.148],[s*.13,y-.125,z+.176],.032)
    if(!full)continue
    p.rod(alloy,[s*.13,pivot,-.06],[s*.183,pivot,-.06],.115,.101,16)
    p.rod(graphite,[s*.182,pivot,-.06],[s*.187,pivot,-.06],.08,.076,12)
    for(let i=0;i<6;i++){
      const angle=i*Math.PI/3, by=pivot+Math.sin(angle)*.088, bz=-.06+Math.cos(angle)*.088
      p.rod(chrome,[s*.182,by,bz],[s*.19,by,bz],.008,.008,5)
    }
  }
  if(full){
    for(const dy of [-.05,.05])p.rod(rubber,[-x,pivot+dy,.105],[-x,r+dy*1.5,axle],.009)
    p.rod(alloy,[-x,r,axle],[-x-.012,r,axle],.078,.076,14)
  }
}

function steering(p:Parts,a:Mounts,c:number,full:boolean) {
  const storm=a.id==='storm', trail=a.id==='eagle'||a.id==='aurora'
  const offset=storm?.34:.203
  const top=a.grip(1)[1]-(trail?.09:.045)
  for(const s of signs){
    const x=s*(a.frontWidth+.035)
    const [gx,gy,gz]=a.grip(s)
    const lower:XYZ=[x,a.radius,0], upper:XYZ=[x,top,offset]
    // 前轴和上联板之间的压缩行程。越野车在长前叉上保留防尘套。
    const h=(f:number):XYZ=>[x,a.radius+(top-a.radius)*f,offset*f]
    p.rod(chrome,lower,upper,.031,.028)
    p.rod(trail?graphite:alloy,lower,h(.41),.043,.036)
    p.rod(storm?steel:gold,h(.56),upper,.036,.038)
    if(trail && full)for(let i=0;i<6;i++)p.rod(coal,h(.39+i*.036),h(.4+i*.036),.042)
    p.rod(alloy,upper,[0,top,offset],.035)
    p.rod(steel,[0,top,offset],[gx-s*.078,gy,gz-.014],.022)
    p.rod(coal,[gx-s*.08,gy,gz-.014],[gx+s*.047,gy,gz+.008],.026)
    p.rod(chrome,[gx-s*.094,gy-.012,gz-.021],[gx+s*.032,gy-.025,gz-.044],.009)
    if(trail){
      p.loft(c,[[gz-.11,gy,.091,.045,gx-s*.037],[gz-.086,gy,.102,.062,gx-s*.037],[gz+.008,gy,.016,.038,gx+s*.041]])
      p.box(ivory,[gx-s*.03,gy,gz-.111],[.129,.012,.005])
    }
    if(!full || a.id==='eagle')continue
    p.rod(coal,[gx-s*.083,gy,gz-.022],[gx,gy+.11,gz-.102],.009)
    p.oval(graphite,[gx,gy+.115,gz-.105],[.067,.043,.025],10)
    p.oval(0x7da4b6,[gx,gy+.115,gz-.094],[.058,.035,.02],10)
  }
  if(a.id!=='eagle')fender(p,c,a.radius,0,a.frontWidth+.027,.048)
  if(full){
    p.box(coal,[0,top+.034,offset],[.147,.073,.054])
    p.box(0x9bfffb,[0,top+.037,offset+.028],[.12,.04,.007],1.25)
    p.box(visor,[0,top+.033,offset+.034],[.095,.014,.01])
  }
}

function cruiser(p:Parts,f:Parts,tail:Parts,a:Mounts,c:number,full:boolean){
  const [,y,z]=a.saddle
  // 水滴油箱、低马鞍、后轮包边和双排气。
  p.loft(c,[[-.484,.829,.058,.073],[-.338,.84,.202,.144],[-.18,.811,.206,.132],[.079,.72,.123,.047]],.55)
  p.loft(coal,[[-.453,.895,.03,.014],[-.338,.982,.047,.009],[-.18,.942,.045,.006],[.078,.765,.023,.009]])
  p.rod(chrome,[0,.972,-.32],[0,.997,-.32],.049,.045,12)
  p.loft(0x261b19,[[.034,y+.009,.137,.051],[z,y-.046,.168,.046],[.386,y-.019,.18,.056],[.528,y+.059,.143,.061],[.59,y+.066,.121,.042]],.41)
  fender(p,c,a.radius,a.axle,a.rearWidth+.032,.057)
  p.loft(c,[[.35,.555,.108,.067],[.534,.667,.155,.083],[.795,.707,.149,.053],[1,.684,.116,.043]])
  p.loft(rubber,[[.444,.74,.119,.072],[.638,.795,.13,.04],[.735,.786,.099,.021]])
  p.box(coal,[0,.695,1.012],[.203,.088,.042])
  tail.oval(red,[0,.699,1.031],[.091,.034,.018],12)
  for(const s of signs){
    // 两个汽缸以曲轴为中心张开，缸盖和散热片保持同一倾角。
    const tip:XYZ=[0,.679,-.131+s*.191]
    p.rod(graphite,[0,.423,-.116],tip,.119,.152,8)
    p.rod(steel,tip,[0,.72,tip[2]+s*.021],.161,.15,8)
    p.rod(chrome,[s*.101,.419,.039],[s*.11,.626,tip[2]+.016],.015)
    p.rod(c,[s*.13,.307,.19],[s*.132,.238,-.267],.023)
    p.rod(c,[s*.132,.238,-.267],[s*.096,.813,-.46],.023)
    p.rod(chrome,[s*.18,.46,.39],[s*.177,.735,.559],.018)
    f.rod(chrome,[s*.105,.795,.211],[s*.24,.842,.19],.012)
    f.oval(gold,[s*.231,.841,.18],[.036,.034,.04],8)
    if(full)for(let j=0;j<5;j++){
      const t=.32+j*.132
      const y=.423+.256*t,z=-.116+(tip[2]+.116)*t
      p.rod(alloy,[0,y,z],[0,y+.015,z+s*.011],.137+t*.028,.137+t*.028)
    }
  }
  p.rod(chrome,[.114,.525,-.115],[.213,.525,-.115],.096,.091,16)
  p.rod(0x393444,[.213,.525,-.115],[.22,.525,-.115],.078,.077,16)
  for(let i=0;i<2;i++){
    const z=-.345+.388*i, y=.182+.12*i
    p.rod(0xb78e6d,[.088,.58,z],[.179,y,z+.039],.034)
    p.rod(chrome,[.179,y,z+.039],[.208,y,.208],.034,.044)
    exhaust(p,[.208,y,.208],[.238,y+.046,1.045-i*.105],.063,chrome)
  }
  // 复古单圆灯和外露镀铬灯圈。
  f.rod(graphite,[0,.887,.277],[0,.881,.068],.08,.143,18)
  f.rod(chrome,[0,.881,.069],[0,.881,.026],.151,.147,18)
  f.rod(ivory,[0,.881,.024],[0,.881,.012],.121,.112,18,1.9)
  f.box(0xffdf8f,[0,.88,.012],[.21,.016,.008],1.6)
}

function sport(p:Parts,f:Parts,tail:Parts,a:Mounts,c:number,full:boolean){
  const [,y,z]=a.saddle
  // 一体下整流罩、前倾风挡与独立的高位尖尾。
  p.loft(c,[[-.476,.708,.072,.133],[-.343,.594,.169,.278],[-.158,.488,.187,.248],[.232,.368,.125,.123]],.24)
  p.loft(graphite,[[-.386,.357,.124,.078],[-.31,.27,.165,.057],[.166,.249,.159,.05],[.332,.293,.102,.023]])
  p.loft(c,[[-.475,.817,.109,.074],[-.278,.862,.181,.116],[-.139,.859,.189,.117],[.078,.778,.112,.035]],.48)
  p.loft(rubber,[[.033,y-.034,.1,.047],[z,y-.044,.136,.044],[.379,y,.112,.04],[.469,.899,.113,.062]])
  p.loft(c,[[.158,.724,.118,.05],[.376,.806,.162,.083],[.546,.924,.167,.079],[.823,1.013,.105,.03]])
  p.loft(coal,[[.338,.734,.114,.032],[.554,.863,.146,.051],[.807,.98,.111,.037]])
  p.loft(0x302e43,[[.424,.914,.104,.029],[.557,.992,.126,.034],[.727,1.023,.08,.013]])
  f.loft(c,[[-.211,.828,.115,.029],[-.105,.844,.212,.112],[.087,.859,.234,.153],[.342,.875,.145,.067]],.2)
  f.loft(visor,[[-.115,.922,.103,.027],[.026,1.013,.158,.067],[.182,1.113,.107,.021]])
  for(const s of signs){
    p.loft(c,[[-.621,.867,.061,.062,s*.171],[-.397,.688,.073,.173,s*.167],[-.211,.621,.052,.152,s*.169],[.113,.675,.008,.022,s*.144]])
    p.loft(coal,[[-.455,.706,.026,.126,s*.216],[-.25,.591,.027,.106,s*.213],[-.109,.593,.011,.018,s*.196]])
    p.rod(ivory,[s*.239,.749,-.514],[s*.237,.572,-.264],.019,.014,5)
    p.rod(0x7ce9ff,[s*.173,.336,-.255],[s*.155,.272,.191],.016,.01,5)
    p.rod(s===1?ivory:c,[s*.15,.939,.506],[s*.12,1.015,.762],.012,.008,5)
    f.loft(coal,[[-.229,.833,.043,.033,s*.083],[-.143,.845,.068,.06,s*.126],[.061,.906,.057,.045,s*.183]])
    f.rod(lens,[s*.064,.833,-.231],[s*.174,.862,-.154],.018,.029,6,2.7)
    f.loft(graphite,[[-.087,.782,.046,.019,s*.224],[.006,.774,.084,.014,s*.23],[.123,.781,.035,.011,s*.213]])
    tail.rod(red,[s*.012,.963,.814],[s*.117,1.007,.815],.015,.011,5)
    if(full){
      for(let i=0;i<3;i++)p.rod(alloy,[s*.242,.687-i*.043,-.354],[s*.238,.638-i*.043,-.248],.009,.005)
      p.rod(steel,[s*.129,.788,.405],[s*.117,.933,.73],.018)
    }
  }
  p.rod(0xb87855,[.119,.38,-.122],[.179,.244,.254],.042)
  exhaust(p,[.169,.266,.226],[.21,.457,.623],.076,alloy)
}

function rally(p:Parts,f:Parts,tail:Parts,a:Mounts,c:number,full:boolean){
  const [,y,z]=a.saddle
  // 狭长的一体鞍座和抬高的前后翼子板，露出减振器行程。
  p.loft(c,[[-.498,.806,.123,.104],[-.332,.834,.173,.17],[-.022,.798,.119,.113],[.375,.853,.121,.048]])
  p.loft(rubber,[[-.33,.952,.067,.036],[-.123,.896,.104,.051],[z,y-.047,.112,.047],[.632,.929,.116,.046],[.699,.943,.067,.028]])
  p.loft(c,[[.243,.824,.102,.056],[.459,.868,.146,.065],[.73,.916,.128,.043],[.981,.959,.093,.018]])
  p.loft(0x474d54,[[-.372,.463,.121,.088],[-.19,.371,.135,.036],[.151,.381,.108,.031]])
  p.box(coal,[0,.919,.929],[.175,.058,.049])
  tail.box(red,[0,.93,.958],[.173,.026,.012])
  f.loft(c,[[-.358,.889,.08,.016],[-.167,.926,.106,.033],[.112,.889,.084,.038],[.309,.824,.059,.022]])
  f.loft(ivory,[[-.053,1.017,.105,.122],[.043,1.052,.152,.153],[.144,1.052,.129,.137]])
  f.box(graphite,[0,1.014,-.054],[.187,.135,.018])
  f.box(lens,[0,1.012,-.066],[.141,.079,.015],2)
  f.box(c,[0,1.152,.002],[.276,.026,.112])
  for(const s of signs){
    p.loft(c,[[-.505,.896,.037,.142,s*.131],[-.343,.77,.054,.184,s*.145],[-.044,.79,.021,.045,s*.135]])
    p.rod(graphite,[s*.194,.874,-.389],[s*.182,.754,-.24],.029,.018,5)
    p.loft(ivory,[[.265,.738,.017,.018,s*.112],[.44,.799,.036,.112,s*.119],[.736,.88,.011,.041,s*.123]])
    p.rod(coal,[s*.156,.819,.482],[s*.152,.746,.43],.019)
    p.rod(steel,[s*.125,.442,.14],[s*.145,.774,.512],.023)
    if(full)for(let i=0;i<5;i++)p.box(alloy,[s*.129,.533+i*.026,-.164],[.078,.013,.194])
  }
  p.rod(0x9e7357,[.146,.559,-.221],[.149,.624,.233],.028)
  exhaust(p,[.15,.612,.22],[.198,.812,.862],.076,steel)
}

function allTerrain(p:Parts,f:Parts,tail:Parts,a:Mounts,c:number,full:boolean){
  const [,y,z]=a.saddle
  // 双层防撞管、宽护板、侧箱和行李架形成宽后轮廓。
  p.loft(c,[[-.542,.849,.102,.087],[-.353,.795,.218,.206],[-.168,.775,.227,.183],[.034,.759,.123,.074]],.18)
  p.loft(0x343d49,[[-.468,.465,.133,.129],[-.28,.337,.222,.091],[.185,.304,.177,.061],[.258,.369,.139,.051]])
  p.loft(rubber,[[-.073,y-.021,.119,.054],[z,y-.055,.154,.055],[.367,y-.016,.156,.053],[.554,.882,.14,.048]])
  p.loft(c,[[.171,.721,.13,.062],[.457,.79,.17,.083],[.875,.883,.156,.055]])
  p.box(graphite,[0,.889,.877],[.339,.094,.066])
  p.box(alloy,[0,.93,.727],[.37,.039,.367])
  f.loft(graphite,[[-.118,.858,.164,.073],[.042,.935,.232,.117],[.242,.969,.183,.092]])
  f.loft(visor,[[-.047,.986,.164,.019],[.083,1.134,.192,.103],[.188,1.264,.142,.021]])
  f.loft(c,[[-.267,.815,.111,.021],[-.083,.837,.182,.054],[.131,.846,.178,.038]])
  for(const s of signs){
    p.loft(graphite,[[-.482,.742,.046,.11,s*.185],[-.319,.723,.061,.166,s*.214],[-.068,.682,.035,.077,s*.19]])
    p.loft(c,[[-.466,.802,.041,.074,s*.204],[-.292,.784,.048,.135,s*.233],[-.04,.743,.016,.021,s*.215]])
    p.rod(steel,[s*.269,.394,-.27],[s*.29,.736,-.337],.021)
    p.rod(steel,[s*.29,.736,-.337],[s*.23,.748,-.098],.021)
    p.rod(alloy,[s*.269,.394,-.27],[s*.146,.368,.147],.022)
    p.loft(0x242a34,[[.432,.671,.079,.132,s*.244],[.533,.659,.105,.155,s*.249],[.88,.681,.106,.155,s*.251]],.18)
    p.box(alloy,[s*.248,.847,.669],[.218,.042,.443])
    p.box(c,[s*.248,.729,.881],[.187,.083,.011])
    p.box(ivory,[s*.248,.764,.887],[.187,.018,.015])
    p.box(graphite,[s*.248,.788,.9],[.054,.068,.017])
    p.rod(alloy,[s*.178,.741,.62],[s*.112,.837,.623],.031)
    p.rod(alloy,[s*.173,.988,.58],[s*.177,.971,.898],.019)
    f.rod(0x73edff,[s*.068,.911,-.129],[s*.161,.951,-.093],.037,.044,8,2.8)
    f.rod(steel,[s*.125,.987,.056],[s*.244,.87,-.074],.013)
    tail.box(red,[s*.09,.88,.916],[.112,.032,.016])
    if(full){
      for(let j=0;j<4;j++)p.box(rubber,[s*.254,.699,.521+.069*j],[.211,.112,.012])
      for(let j=0;j<3;j++)p.rod(chrome,[s*.28,.749-j*.038,-.309],[s*.252,.69-j*.032,-.188],.008)
      p.box(0x90f7ff,[s*.248,.674,.891],[.137,.023,.015],1.7)
    }
  }
  for(let i=0;i<4;i++)p.box(graphite,[0,.957,.598+i*.089],[.312,.018,.044])
  exhaust(p,[.179,.34,.208],[.231,.424,.752],.063,alloy)
}

const models={storm:cruiser,shadow:sport,eagle:rally,aurora:allTerrain}
export function bodywork(a:Mounts,paint:number,full:boolean){
  const frame=new Parts(),forks=new Parts(),lamp=new Parts()
  chassis(frame,a,paint,full)
  steering(forks,a,paint,full)
  if(a.id!=='flame')models[a.id](frame,forks,lamp,a,paint,full)
  const [x,y,z]=a.tail
  // 牌照、转向灯、反光条与各自尾罩末端相连。
  const distance=a.id==='storm'?.067:.085
  frame.rod(graphite,[0,y-.014,z-.043],[0,y-.112,z+distance],.02)
  frame.box(coal,[0,y-.137,z+distance],[.182,.104,.016])
  frame.box(ivory,[0,y-.137,z+distance+.009],[.157,.081,.007])
  if(full){
    frame.box(paint,[0,y-.108,z+distance+.015],[.158,.016,.005])
    for(let i=0;i<5;i++)frame.box(graphite,[(i-2)*.024,y-.144,z+distance+.016],[.013,.034,.005])
  }
  for(const s of signs){
    frame.rod(graphite,[s*x,y-.027,z-.043],[s*(x+.071),y-.044,z-.017],.011)
    frame.oval(gold,[s*(x+.071),y-.044,z-.012],[.031,.017,.024],8,1.4)
  }
  return {frame,forks,lamp}
}
