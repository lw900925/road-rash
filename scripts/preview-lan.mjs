// 只提供正式构建中的普通文件。默认选取可用的 Wi-Fi 私有 IPv4 地址。
import {createServer} from 'node:http'
import {networkInterfaces} from 'node:os'
import {fileURLToPath} from 'node:url'
import {serveAssets} from './serve-assets.mjs'
const addresses=Object.entries(networkInterfaces())
  .filter(([name])=>/^(en\d+|eth\d+|wlan\d+|Wi-Fi|Ethernet)$/.test(name))
  .flatMap(([name,entries])=>entries.map(r=>({...r,name})))
  .filter(r=>!r.internal && r.family==='IPv4' && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(r.address))
const host=addresses.find(r=>r.name===(process.env.LAN_INTERFACE || 'en1'))?.address ??
  (!process.env.LAN_INTERFACE ? addresses[0]?.address : undefined)
if(!host) throw Error('没有找到可用的局域网 IPv4 网卡，请检查 Wi-Fi 或 LAN_INTERFACE')
const root=fileURLToPath(new URL('../dist/',import.meta.url))
const port=Number(process.env.PORT || 4173)
const ttl=60*60*1000
let idle
function refresh(){
  clearTimeout(idle)
  idle=setTimeout(stop,ttl)
}
const server=createServer(serveAssets(root,refresh))
function stop(){clearTimeout(idle);server.close();server.closeIdleConnections()}
process.once('SIGINT',stop)
process.once('SIGTERM',stop)
server.listen(port,host,()=>{
  refresh()
  console.log('手机横屏访问 http://'+host+':'+port+'/  仅提供本次构建，按 Ctrl+C 停止，空闲一小时自动退出。')
})
