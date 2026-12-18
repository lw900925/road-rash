import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {mkdtemp,rm,writeFile,mkdir,symlink} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {serveAssets} from './serve-assets.mjs'

test('媒体支持分段、后缀、越界、HEAD、缓存与文件白名单',async t=>{
  const root=await mkdtemp(join(tmpdir(),'moto-preview-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  await mkdir(join(root,'assets'))
  const track='/assets/test-a5Df_76z.mp3'
  await writeFile(join(root,track),'0123456789')
  await writeFile(join(root,'index.html'),'ok')
  await symlink(join(root,'index.html'),join(root,'fake.mp3'))
  const server=createServer(serveAssets(root))
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>server.close())
  const url='http://127.0.0.1:'+server.address().port
  const bytes=range=>fetch(url+track+'?v=1',{headers:{Range:'bytes='+range}})
  const part=await bytes('3-5')
  assert.equal(part.status,206)
  assert.equal(part.headers.get('Content-Range'),'bytes 3-5/10')
  assert.match(part.headers.get('Cache-Control'),/immutable/)
  assert.equal(await part.text(),'345')
  assert.equal(await (await bytes('7-')).text(),'789')
  assert.equal(await (await bytes('-4')).text(),'6789')
  assert.equal(await (await bytes('0-120')).text(),'0123456789')
  assert.equal((await bytes('10-')).status,416)
  assert.equal((await bytes('4-1')).status,416)
  const head=await fetch(url+track,{method:'HEAD'})
  assert.equal(head.headers.get('Content-Length'),'10')
  assert.equal(head.headers.get('Content-Type'),'audio/mpeg')
  assert.equal(await head.text(),'')
  assert.equal((await fetch(url+'/fake.mp3')).status,404)
  assert.equal((await fetch(url+'/')).headers.get('Cache-Control'),'no-store')
})
