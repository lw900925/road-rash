import type { BikeId } from '../core/types'
import type { createSamples } from './samples'
import { motorLoop } from './synthesis'

const anchor=[1200,3000,5500,8000]
const bands=['low','mid','high']
const clamp=(n:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,n))

export function filteredLoop(ctx:AudioContext,buffer:AudioBuffer,out:AudioNode,type:BiquadFilterType,q:number) {
  const source=ctx.createBufferSource(), filter=ctx.createBiquadFilter(), gain=ctx.createGain()
  source.buffer=buffer
  source.loop=true
  filter.type=type
  filter.Q.value=q
  gain.gain.value=0
  source.connect(filter).connect(gain).connect(out)
  source.start()
  return {source,filter,gain,dispose(){
    source.stop()
    source.disconnect()
    filter.disconnect()
    gain.disconnect()
  }}
}

/** 合成声填补尚未解码的层。录音只在进入有效转速带时开声，离开后留出淡变时间。 */
export function createEngine(ctx:AudioContext,bike:BikeId,out:AudioNode,samples:ReturnType<typeof createSamples>) {
  const motor=filteredLoop(ctx,motorLoop(ctx,bike),out,'lowpass',.68)
  const layers=new Map<string,{voice:typeof motor;expires:number}>()
  let echo:AudioNode|undefined

  function sample(name:string) {
    return samples.get('engines/'+bike+'/'+name,2)
  }
  function prepare(name:string) { sample(name) }

  function update(rpm:number,load:number,shifting:boolean,amount:number,immediate=false) {
    const now=ctx.currentTime
    const set=(param:AudioParam,value:number,tc:number)=>{
      if(immediate){
        param.cancelScheduledValues(now)
        param.setValueAtTime(value,now)
      } else param.setTargetAtTime(value,now,tc)
    }
    const high=anchor.findIndex((value,index)=>index>0&&value>rpm)
    const band=high<0 ? 3 : high
    const mix=high<0 ? 1 : clamp((rpm-anchor[band-1])/(anchor[band]-anchor[band-1]),0,1)
    const pitch=shifting?.92:1
    let recorded=0
    const used=new Set<string>()
    function add(name:string,weight:number,reference:number){
      if(weight<=.005) return
      const buffer=sample(name)
      if(!buffer) return
      let layer=layers.get(name)
      if(!layer && amount>0) {
        const voice=filteredLoop(ctx,buffer,out,'lowpass',.68)
        if(echo) voice.gain.connect(echo)
        layers.set(name,layer={voice,expires:0})
      }
      if(!layer) return
      used.add(name)
      recorded+=weight
      const {source,filter,gain}=layer.voice
      set(source.playbackRate,clamp(rpm/reference,.76,1.25)*pitch,.03)
      set(filter.frequency,2400+rpm*.30+load*1100,.055)
      set(gain.gain,amount*weight*.91,.046)
      layer.expires=now+.26
    }
    function blend(index:number,weight:number){
      if(index===0) add('idle',weight,anchor[index])
      else {
        const band=bands[index-1]
        add(band+'-on',weight*load,anchor[index])
        add(band+'-off',weight*(1-load),anchor[index])
      }
    }
    if(amount>0){
      blend(band-1,1-mix)
      blend(band,mix)
    }
    for(const [name,layer] of layers) {
      if(used.has(name)) continue
      if(now>=layer.expires) {
        layer.voice.dispose()
        layers.delete(name)
      } else set(layer.voice.gain.gain,0,.045)
    }
    set(motor.source.playbackRate,(rpm/3000)*(shifting?.94:1),.026)
    set(motor.filter.frequency,420+rpm*.11+1300*load,.042)
    set(motor.gain.gain,amount*(1-recorded),.046)
  }

  function silence() {
    for(const layer of layers.values()) layer.voice.dispose()
    layers.clear()
  }
  return {
    prepare,update,silence,
    connectEcho(node:AudioNode){echo=node;motor.gain.connect(node)},
    count:()=>layers.size,
    dispose(){silence();motor.dispose()}
  }
}
