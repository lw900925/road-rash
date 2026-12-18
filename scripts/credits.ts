import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'

// 只在致谢页展开项目自己的标题、链接和表格，不给游戏首屏增加依赖或署名文本。
function inline(text:string) {
  return text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,'<a href="$2" rel="noreferrer">$1</a>')
    .replace(/\x60([^\x60]+)\x60/g,'<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>')
}

function credits(markdown:string) {
  const lines=markdown.trim().split(/\r?\n/), out:string[]=[]
  function row(line:string, tag:'th'|'td'){
    return '<tr>'+line.slice(1,-1).split('|').map(cell=>'<'+tag+'>'+inline(cell.trim())+'</'+tag+'>').join('')+'</tr>'
  }
  for(let i=0;i<lines.length;i++){
    const line=lines[i].trim()
    if(!line)continue
    if(line.startsWith('|') && /^\|\s*:?-+/.test(lines[i+1]??'')){
      out.push('<table><thead>'+row(line,'th')+'</thead><tbody>')
      i++
      while(lines[i+1]?.startsWith('|'))out.push(row(lines[++i].trim(),'td'))
      out.push('</tbody></table>')
      continue
    }
    const heading=/^(#{1,3}) (.+)/.exec(line)
    const tag=heading?'h'+heading[1].length:'p'
    out.push('<'+tag+'>'+inline(heading?.[2]??line.replace(/^- /,''))+'</'+tag+'>')
  }
  return out.join('\n')
}

export function audioCredits():Plugin {
  return {
    name:'audio-credits',
    transformIndexHtml(html,ctx){
      if(!ctx.filename.endsWith('audio-credits.html'))return
      return html.replace('<!-- credits -->',()=>credits(readFileSync('AUDIO_CREDITS.md','utf8')))
    }
  }
}
