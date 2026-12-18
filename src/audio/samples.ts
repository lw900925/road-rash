import { audioUrl } from './catalog'

const MAX_REQUESTS=3
const TIMEOUT_MS=9000
const RETRY_DELAYS_MS=[300,1000]
type Request={url:string;priority:number;attempt:number}

class SampleFailure extends Error {
  constructor(readonly retryable:boolean) { super() }
}

/** 缓冲只在需要时读取。停止声音时取消待取文件，保留已经解码的样本。 */
export function createSamples(ctx:AudioContext) {
  const buffers=new Map<string,AudioBuffer>()
  const unavailable=new Set<string>()
  const waiting=new Map<string,Request>()
  const backoff=new Map<string,{request:Request;timer:ReturnType<typeof setTimeout>}>()
  const active=new Map<string,{controller:AbortController;priority:number}>()
  let failures=0

  async function decode(url:string,signal:AbortSignal) {
    let data:ArrayBuffer
    try {
      const response=await fetch(url,{signal})
      if(!response.ok) throw new SampleFailure(response.status>=500 && response.status<600)
      data=await response.arrayBuffer()
    } catch (error) {
      if(signal.aborted) throw signal.reason
      if(error instanceof SampleFailure) throw error
      throw new SampleFailure(true)
    }
    if(signal.aborted) throw signal.reason
    // 音频损坏或编码不支持，重复下载同一文件无效。
    return ctx.decodeAudioData(data)
  }

  async function load(id:string,request:Request) {
    const controller=new AbortController()
    const job={controller,priority:request.priority}
    active.set(id,job)
    const timeout=setTimeout(()=>controller.abort(new SampleFailure(true)),TIMEOUT_MS)
    const cancelled=new Promise<never>((_,reject)=>{
      controller.signal.addEventListener('abort',()=>reject(controller.signal.reason),{once:true})
    })
    try {
      const buffer=await Promise.race([decode(request.url,controller.signal),cancelled])
      if(active.get(id)===job) buffers.set(id,buffer)
    } catch (error) {
      if(active.get(id)!==job) return
      const delay=RETRY_DELAYS_MS[request.attempt]
      if(error instanceof SampleFailure && error.retryable && delay!==undefined) {
        request.attempt++
        const timer=setTimeout(()=>{
          backoff.delete(id)
          waiting.set(id,request)
          pump()
        },delay)
        backoff.set(id,{request,timer})
      } else {
        unavailable.add(id)
        failures++
      }
    } finally {
      clearTimeout(timeout)
      if(active.get(id)===job) {
        active.delete(id)
        pump()
      }
    }
  }

  function pump() {
    while(active.size<MAX_REQUESTS && waiting.size) {
      let next:string|undefined, highest=-1
      for(const [id,{priority}] of waiting) if(priority>highest) {
        next=id
        highest=priority
      }
      if(!next || (highest===0 && [...active.values()].some(req=>req.priority===0))) return
      const request=waiting.get(next)!
      waiting.delete(next)
      void load(next,request)
    }
  }
  function get(id:string,priority=1) {
    const buffer=buffers.get(id)
    if(buffer || unavailable.has(id) || active.has(id)) return buffer
    const pending=waiting.get(id)??backoff.get(id)?.request
    if(pending) {
      if(priority>pending.priority) {
        pending.priority=priority
        pump()
      }
      return
    }
    const url=audioUrl(id)
    if(url) {
      waiting.set(id,{url,priority,attempt:0})
      pump()
    } else unavailable.add(id)
    return undefined
  }
  function pause() {
    const requests=[...active.values()]
    active.clear()
    waiting.clear()
    for(const {timer} of backoff.values()) clearTimeout(timer)
    backoff.clear()
    for(const {controller} of requests) controller.abort()
  }
  return {get,pause,info:()=>({sampleLoads:buffers.size,sampleFailures:failures})}
}
