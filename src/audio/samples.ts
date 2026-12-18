import { audioUrl } from './catalog'

const MAX_REQUESTS=3
const TIMEOUT_MS=9000

/** 缓冲只在需要时读取。停止声音时取消待取文件，保留已经解码的样本。 */
export function createSamples(ctx:AudioContext) {
  const buffers=new Map<string,AudioBuffer>()
  const unavailable=new Set<string>()
  const waiting=new Map<string,{url:string;priority:number}>()
  const active=new Map<string,{controller:AbortController;priority:number}>()
  let failures=0

  async function decode(url:string,signal:AbortSignal) {
    const response=await fetch(url,{signal})
    if(!response.ok) throw new Error(String(response.status))
    const data=await response.arrayBuffer()
    if(signal.aborted) throw signal.reason
    return ctx.decodeAudioData(data)
  }
  async function load(id:string,url:string,priority:number) {
    const controller=new AbortController()
    const request={controller,priority}
    active.set(id,request)
    const timeout=setTimeout(()=>controller.abort(),TIMEOUT_MS)
    const cancelled=new Promise<never>((_,reject)=>{
      controller.signal.addEventListener('abort',()=>reject(controller.signal.reason),{once:true})
    })
    try {
      const buffer=await Promise.race([decode(url,controller.signal),cancelled])
      if(active.get(id)===request) buffers.set(id,buffer)
    } catch {
      if(active.get(id)===request) {
        unavailable.add(id)
        failures++
      }
    } finally {
      clearTimeout(timeout)
      if(active.get(id)===request) {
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
      const {url,priority}=waiting.get(next)!
      waiting.delete(next)
      void load(next,url,priority)
    }
  }
  function get(id:string,priority=1) {
    const buffer=buffers.get(id)
    if(buffer || unavailable.has(id) || active.has(id)) return buffer
    const pending=waiting.get(id)
    if(pending) {
      if(priority>pending.priority) {
        pending.priority=priority
        pump()
      }
      return
    }
    const url=audioUrl(id)
    if(url) {
      waiting.set(id,{url,priority})
      pump()
    } else unavailable.add(id)
    return undefined
  }
  function pause() {
    const requests=[...active.values()]
    active.clear()
    waiting.clear()
    for(const {controller} of requests) controller.abort()
  }
  return {get,pause,info:()=>({sampleLoads:buffers.size,sampleFailures:failures})}
}
