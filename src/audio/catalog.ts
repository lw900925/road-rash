// 只把文件地址交给播放器，短采样也独立缓存。资源 ID 与构建后的文件指纹无关。
const files = import.meta.glob<string>('../../assets/audio/**/*.{mp3,m4a,ogg}', {
  eager: true, import: 'default', query: '?url&no-inline'
})
const urls = new Map<string,string>()
for (const [path, url] of Object.entries(files)) {
  const id = path.slice('../../assets/audio/'.length, path.lastIndexOf('.'))
  if (urls.has(id)) throw new Error('音频编号重复 ' + id)
  urls.set(id, url)
}

export function audioUrl(id:string):string|undefined {
  return urls.get(id)
}
