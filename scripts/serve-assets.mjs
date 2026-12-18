import {createReadStream,readdirSync,statSync} from 'node:fs'
import {join,extname} from 'node:path'
import {pipeline} from 'node:stream'

const types={
  '.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.png':'image/png','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2','.glb':'model/gltf-binary',
  '.mp3':'audio/mpeg','.m4a':'audio/mp4','.ogg':'audio/ogg'
}

// 浏览器一般只请求一段。不支持的多段请求按完整资源返回，越界返回 416。
function byteRange(header, size) {
  const m=/^bytes=(\d*)-(\d*)$/i.exec(header??'')
  if(!m||(!m[1]&&!m[2]))return
  const start=m[1]?Number(m[1]):Math.max(0,size-Number(m[2]))
  const end=m[1]&&m[2]?Math.min(size-1,Number(m[2])):size-1
  return start>end||start>=size?null:{start,end}
}

// 只允许本次构建中的普通文件，忽略点文件与符号链接。音频按需读取，不常驻内存。
export function serveAssets(root, onRequest=()=>{}) {
  const files=new Map()
  function index(dir=''){
    for(const entry of readdirSync(join(root,dir),{withFileTypes:true})){
      if(entry.name.startsWith('.'))continue
      const key=dir+entry.name
      const type=types[extname(key)]
      if(entry.isDirectory())index(key+'/')
      if(!entry.isFile()||!type)continue
      const file=join(root,key)
      files.set('/'+key,{file,type,size:statSync(file).size})
    }
  }
  index()
  if(!files.has('/index.html'))throw Error('请先运行 npm run build')
  return (req,res)=>{
    const key=req.url.split('?')[0]
    const asset=files.get(key==='/'?'/index.html':key)
    if(!asset||!['GET','HEAD'].includes(req.method)){
      res.writeHead(404);res.end();return
    }
    onRequest()
    const {file,type,size}=asset
    const hashed=/^\/assets\/[^/]+-[\w-]{8}\.(js|css|mp3|m4a|ogg)$/.test(key)
    const headers={'Content-Type':type,'Accept-Ranges':'bytes',
      'Cache-Control':hashed?'private, max-age=31536000, immutable':'no-store',
      'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}
    const range=req.method==='GET'?byteRange(req.headers.range,size):undefined
    if(range===null){
      res.writeHead(416,{...headers,'Content-Range':'bytes */'+size});res.end();return
    }
    if(range)headers['Content-Range']='bytes '+range.start+'-'+range.end+'/'+size
    headers['Content-Length']=range?range.end-range.start+1:size
    res.writeHead(range?206:200,headers)
    if(req.method==='HEAD'){res.end();return}
    pipeline(createReadStream(file,range),res,err=>{if(err)res.destroy()})
  }
}
