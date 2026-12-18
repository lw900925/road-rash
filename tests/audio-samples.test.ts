import { afterEach, expect, it, vi } from 'vitest'
import { createSamples } from '../src/audio/samples'

vi.mock('../src/audio/catalog',()=>({audioUrl:(id:string)=>'/audio/'+id}))

function setup(){
  vi.useFakeTimers()
  const buffer={duration:1} as AudioBuffer
  const decodeAudioData=vi.fn(async()=>buffer)
  const samples=createSamples({decodeAudioData} as unknown as AudioContext)
  const fetch=vi.fn<typeof globalThis.fetch>()
  vi.stubGlobal('fetch',fetch)
  return {samples,fetch,buffer,decodeAudioData}
}

afterEach(()=>{
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('断网和 5xx 分两次退避；同一资源成功后由所有声源复用缓冲',async()=>{
  const {samples,fetch,buffer,decodeAudioData}=setup()
  fetch.mockRejectedValueOnce(new TypeError('offline'))
    .mockResolvedValueOnce(new Response(null,{status:503}))
    .mockResolvedValueOnce(new Response(Uint8Array.of(1)))
  samples.get('engine')
  await vi.advanceTimersByTimeAsync(299)
  samples.get('engine',2)
  expect(fetch).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(1)
  expect(fetch).toHaveBeenCalledTimes(2)
  await vi.advanceTimersByTimeAsync(999)
  expect(fetch).toHaveBeenCalledTimes(2)
  await vi.advanceTimersByTimeAsync(1)
  expect(fetch).toHaveBeenCalledTimes(3)
  expect(samples.get('engine')).toBe(buffer)
  expect(samples.info()).toEqual({sampleLoads:1,sampleFailures:0})
  expect(decodeAudioData).toHaveBeenCalledTimes(1)
})

it('404 立即放弃，5xx 最多三次，重复取样也不会越过预算',async()=>{
  const {samples,fetch}=setup()
  fetch.mockImplementation(async url=>new Response(null,{status:String(url).endsWith('missing')?404:502}))
  samples.get('missing')
  samples.get('server')
  await vi.advanceTimersByTimeAsync(10000)
  for(let i=0;i<12;i++) {
    expect(samples.get('missing')).toBeUndefined()
    expect(samples.get('server')).toBeUndefined()
  }
  await vi.advanceTimersByTimeAsync(10000)
  expect(fetch.mock.calls.map(([url])=>url)).toEqual(['/audio/missing','/audio/server','/audio/server','/audio/server'])
  expect(samples.info()).toEqual({sampleLoads:0,sampleFailures:2})
})

it('超时会终止对应请求，并在退避后重新获取',async()=>{
  const {samples,fetch,buffer}=setup()
  fetch.mockImplementationOnce(()=>new Promise(()=>{}))
    .mockResolvedValueOnce(new Response(Uint8Array.of(1)))
  samples.get('loop')
  const first=fetch.mock.calls[0][1]?.signal
  await vi.advanceTimersByTimeAsync(9299)
  expect(first?.aborted).toBe(true)
  expect(fetch).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(1)
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(samples.get('loop')).toBe(buffer)
})

it('退避请求释放队列位置，暂停取消重试定时器、等待和在途下载',async()=>{
  const {samples,fetch}=setup()
  fetch.mockImplementation(async url=>{
    if(String(url).endsWith('retry'))return new Response(null,{status:504})
    return new Promise(()=>{})
  })
  for(const id of ['retry','a','b','c','d']) samples.get(id)
  expect(fetch).toHaveBeenCalledTimes(3)
  await vi.advanceTimersByTimeAsync(0)
  expect(fetch.mock.calls.map(([url])=>url)).toEqual(['/audio/retry','/audio/a','/audio/b','/audio/c'])
  const active=fetch.mock.calls.slice(1).map(([,init])=>init?.signal)
  samples.pause()
  await vi.advanceTimersByTimeAsync(20000)
  expect(fetch).toHaveBeenCalledTimes(4)
  expect(active.every(signal=>signal?.aborted)).toBe(true)
  expect(samples.info()).toEqual({sampleLoads:0,sampleFailures:0})
  samples.get('retry')
  await vi.advanceTimersByTimeAsync(0)
  expect(fetch).toHaveBeenCalledTimes(5)
  samples.pause()
})
