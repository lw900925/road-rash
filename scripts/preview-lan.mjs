// 只提供正式构建中的普通文件。默认选取可用的 Wi-Fi 私有 IPv4 地址。
import {createServer} from 'node:http'
import {networkInterfaces} from 'node:os'
import {fileURLToPath} from 'node:url'
import {readFileSync, readdirSync} from 'node:fs'
import {extname} from 'node:path'
const addresses=Object.entries(networkInterfaces())
  .filter(([name])=>/^(en\d+|eth\d+|wlan\d+|Wi-Fi|Ethernet)$/.test(name))
  .flatMap(([name,entries])=>entries.map(r=>({...r,name})))
  .filter(r=>!r.internal && r.family==='IPv4' && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(r.address))
const host=addresses.find(r=>r.name===(process.env.LAN_INTERFACE || 'en1'))?.address ??
  (!process.env.LAN_INTERFACE ? addresses[0]?.address : undefined)
if(!host) throw Error('没有找到可用的局域网 IPv4 网卡，请检查 Wi-Fi 或 LAN_INTERFACE')
const root=fileURLToPath(new URL('../dist/',import.meta.url))
const files=new Map()
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.png':'image/png','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2','.glb':'model/gltf-binary'}
function load(dir=''){
  for(const item of readdirSync(root+dir,{withFileTypes:true})){
    if(item.name.startsWith('.'))continue
    const path=dir+item.name
    if(item.isDirectory())load(path+'/')
    if(item.isFile() && types[extname(path)]) files.set('/'+path,readFileSync(root+path))
  }
}
load()
if(!files.has('/index.html')) throw Error('请先运行 npm run build')
const port=Number(process.env.PORT || 4173)
const ttl=60*60*1000
let idle
function refresh(){
  clearTimeout(idle)
  idle=setTimeout(stop,ttl)
}
const server=createServer((req,res)=>{
  const key=req.url.split('?')[0] || '/'
  const path=key==='/' ? '/index.html':key
  if(!['GET','HEAD'].includes(req.method)||!files.has(path)){
    res.writeHead(404);res.end();return
  }
  refresh()
  const file=files.get(path)
  // 仅 Vite 生成的带指纹资源可长期复用。页面和固定名称文件每次都读本次构建。
  const fingerprint=/^\/assets\/[^/]+-[\w-]{8}\.(js|css)$/.test(path)
  res.writeHead(200,{'Content-Type':types[extname(path)],'Content-Length':file.length,
    'Cache-Control':fingerprint?'private, max-age=31536000, immutable':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'})
  res.end(req.method==='GET'?file:undefined)
})
function stop(){clearTimeout(idle);server.close();server.closeIdleConnections()}
process.once('SIGINT',stop)
process.once('SIGTERM',stop)
server.listen(port,host,()=>{
  refresh()
  console.log('手机横屏访问 http://'+host+':'+port+'/  仅提供本次构建，按 Ctrl+C 停止，空闲一小时自动退出。')
})
