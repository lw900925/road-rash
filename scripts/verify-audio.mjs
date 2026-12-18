import {strict as assert} from 'node:assert'
import {createHash} from 'node:crypto'
import {readFileSync,readdirSync} from 'node:fs'
import {join,relative} from 'node:path'

// 直接核对仓库与发布目录，无需预览素材、转码工具或网络。
const bytes=path=>readFileSync(path)
const digest=data=>createHash('sha256').update(data).digest('hex')
const audio=/\.(?:mp3|m4a|ogg)$/
const source='assets/audio'
const credits=bytes('dist/audio-credits.html').toString()
const assets=readdirSync('dist/assets')
const js=assets.filter(name=>name.endsWith('.js')).map(name=>bytes('dist/assets/'+name).toString()).join('\n')
const outputs=new Map()
for(const name of assets.filter(name=>audio.test(name))){
  assert.match(name,/-[\w-]{8}\./,'缺少资源指纹 '+name)
  assert.ok(js.includes('/assets/'+name),'客户端未引用 '+name)
  outputs.set(digest(bytes('dist/assets/'+name)),name)
}
const totals={}
const ids=new Set()
for(const entry of readdirSync(source,{recursive:true,withFileTypes:true})){
  if(entry.isDirectory()||entry.name==='.DS_Store')continue
  const path=join(entry.parentPath,entry.name)
  const id=relative(source,path).replaceAll('\\','/')
  assert.ok(entry.isFile()&&audio.test(entry.name),'音频目录只能存放独立音频文件 '+id)
  const key=id.replace(audio,'').toLowerCase()
  assert.ok(!ids.has(key),'音频编号重复 '+key)
  ids.add(key)
  const file=bytes(path)
  assert.ok(file.length&&outputs.delete(digest(file)),'构建内容缺失、重复或已改变 '+id)
  const label=id.startsWith('music/')?id.slice(6):source+'/'+id
  assert.ok(credits.includes('<code>'+label+'</code>'),'致谢页缺少 '+id)
  const category=id.split('/')[0]
  const stats=totals[category]??={files:0,bytes:0}
  stats.files++
  stats.bytes+=file.length
}
assert.equal(outputs.size,0,'构建中有未登记的音频')
assert.deepEqual(Object.keys(totals).sort(),['engines','music','sfx'])
assert.equal(ids.size,assets.filter(name=>audio.test(name)).length,'文件数量不一致')
assert.doesNotMatch(bytes('dist/index.html').toString(),/\.(mp3|m4a|ogg)\b/,'首屏不应预取音频')
console.table(totals)
console.log('已核对 '+ids.size+' 个音频文件、客户端引用和署名。')
