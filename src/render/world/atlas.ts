import { CanvasTexture, Texture } from 'three'

import type {TrackId} from '../../core/types'

const themes={
  sunset:['#291e34','#e63a1c','#ffbb2a','#00796b','S U N S E T','MOTEL','N O    V A C A N C Y','RED ROCK','C A N Y O N','SUNSET','C I T Y','F U E L','GAS'],
  neon:['#181242','#cc2887','#68fff3','#3b409e','H A R B O R','NEON','C I T Y    L I G H T S','DOWNTOWN','F L Y O V E R','SKYLINE','E X P R E S S','N I G H T','CLUB'],
  highland:['#18283b','#d74723','#ffd356','#155352','R I D G E','ALPINE','H I G H L A N D S','CANYON','R I D G E','SUMMIT','P A S S','T R A I L','PEAK'],
  snow:['#0f294d','#d54f12','#ffce41','#12519a','A L P I N E','FROST','B A S E   C A M P','ICE ROAD','C A U T I O N','GLACIER','P A S S','S N O W','LODGE']
}

/** 自绘路牌图集。每块牌占 512×256，四周留出防渗色边。 */
export function signTexture(track:TrackId='sunset',length=8000):Texture {
  if(typeof document==='undefined') return new Texture()
  const canvas=document.createElement('canvas')
  canvas.width=1024
  canvas.height=1024
  const g=canvas.getContext('2d')!
  g.textAlign='center'
  g.textBaseline='middle'
  function label(words:string,x:number,y:number,size:number,ink:string,italic=false) {
    g.fillStyle=ink
    g.font=(italic?'italic ':'')+'900 '+size+'px Arial, sans-serif'
    g.fillText(words,x,y,463)
  }
  const ivory=track==='sunset'?'#fff4cc':'#f3fbff'
  const [dark,red,gold,sign,top,name,tag,mid,midTag,end,endTag,ad,word]=themes[track]
  const number=Number.isFinite(length)?String(length/1000).padStart(2,'0'):'∞'
  for(let i=0;i<8;i++){
    g.save()
    g.translate((i%2)*512,Math.floor(i/2)*256)
    const bg=[dark,red,gold,gold,sign,dark,sign,dark][i]
    g.fillStyle=bg
    g.fillRect(0,0,512,256)
    g.strokeStyle=i===2||i===3?dark:ivory
    g.lineWidth=8
    g.strokeRect(12,12,488,232)
    if(i===0){
      label('★    '+top+'    ★',256,58,46,gold)
      label(name,256,145,133,ivory,true)
      label(tag,256,218,23,'#ff6840')
    } else if(i===1){
      g.translate(256,128)
      if(Number.isFinite(length)){
        g.rotate(-Math.PI/2);g.scale(.57,1.76)
        label(number,0,4,222,ivory,true)
      }else{
        // 立旗会把 2:1 图块压成窄竖幅。横着画无穷符号，避免沿用数字的旋转后变成 8。
        g.scale(3.8,1)
        g.lineWidth=11
        g.beginPath()
        g.moveTo(0,0)
        g.bezierCurveTo(-68,-94,-68,94,0,0)
        g.bezierCurveTo(68,-94,68,94,0,0)
        g.stroke()
      }
    } else if(i===2 || i===3){
      if(i===3){g.translate(512,0);g.scale(-1,1)}
      g.fillStyle=dark
      for(let n=0;n<2;n++){
        const left=42+206*n
        g.beginPath()
        g.moveTo(left,30);g.lineTo(left+117,30);g.lineTo(left+222,128)
        g.lineTo(left+117,226);g.lineTo(left,226);g.lineTo(left+101,128)
        g.fill()
      }
    } else if(i===4 || i===6){
      label(i===4?mid:end,256,82,81,ivory)
      label((i===4?midTag:endTag)+'    ↑',256,175,58,ivory)
    } else if(i===5){
      label('FINISH',256,126,165,ivory,true)
    } else {
      label(ad+'   ★   '+number,256,57,43,ivory)
      label(word,256,155,157,gold,true)
    }
    g.restore()
  }
  const texture=new CanvasTexture(canvas)
  texture.anisotropy=4
  return texture
}
