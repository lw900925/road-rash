import { neutral } from '../config/race'
import { DT, type ActionIntent, type InputFrame, type Side } from '../core/types'

export const HOLD_MS = 300
export const KICK_INTERVAL_MS = 1000/3
const KICK_STEPS = Math.round(KICK_INTERVAL_MS/(DT*1000))
export type Control = Side | 'steerLeft' | 'steerRight' | 'turn' | 'gas' | 'brake' | 'nitro'
type Change =
  | { type:'down'; source:string; time:number; control:Control; pad?:boolean }
  | { type:'move'; source:string; time:number; steer:number }
  | { type:'up'|'cancel'; source:string; time:number }

interface Press {
  control:Control
  since:number
  steer:number
  nextKickStep?:number
}

function isAction(control:Control):control is Side {
  return control==='left'||control==='right'
}

/**
 * 先按设备的原始时间排队，再由模拟步统一消费。长按没有独立浏览器定时器，
 * 所以页面卡顿后同批到达的松手事件仍按实际时长判定，暂停也不会遗留回调。
 */
export class InputTimeline {
  private queue:Change[]=[]
  private held=new Map<string,Press>()
  private nudge?:{source:string;steer:number;until:number}
  private sequence=0

  push(change:Change) {
    this.queue.push(change)
  }

  clear() {
    this.held.clear()
    this.nudge=undefined
    this.queue.length=0
  }

  private commitDue(time:number, frame:InputFrame, before?:Change) {
    // Map 按首次按下顺序迭代，两个方向同刻达到阈值时保持输入顺序。
    for(const [source,press] of this.held) {
      if(!isAction(press.control))continue
      if(press.nextKickStep===undefined){
        // 第一脚使用原始按压时长，松手恰好达到阈值也算长按。
        const first=press.since+HOLD_MS
        if(time<first || (before?.source===source && before.type==='cancel'))continue
        frame.actions.push({id:++this.sequence,side:press.control,kind:'long',timeMs:first})
      }else{
        // 连踢与动作动画都用固定比赛步。先处理本步的抬起或取消，卡顿后不补踢。
        if(before || frame.step<press.nextKickStep)continue
        frame.actions.push({id:++this.sequence,side:press.control,kind:'long',timeMs:time,repeat:true})
      }
      press.nextKickStep=frame.step+KICK_STEPS
    }
  }

  private consume(change:Change, actions:ActionIntent[],step:number) {
    const {source,time}=change
    const press=this.held.get(source)
    if(change.type==='down') {
      if(press) return
      if(isAction(change.control)) {
        for(const active of this.held.values()) {
          // 第二个同侧输入不继承第一次按压，仍需完整的下一次按下。
          if(active.control===change.control) return
        }
      }
      if(change.control==='turn')this.nudge=undefined
      if(change.control==='steerLeft'||change.control==='steerRight'){
        // 同一步按下并抬起也要能轻微纠偏。换方向或同时按两侧时不遗留前一次输入。
        const turning=[...this.held.values()].some(p=>
          p.control==='turn'||p.control==='steerLeft'||p.control==='steerRight')
        this.nudge=change.pad&&!turning ?
          {source,steer:change.control==='steerLeft'?-1:1,until:step+5}:undefined
      }
      this.held.set(source,{control:change.control,since:time,steer:0})
    } else if(press) {
      if(change.type==='move') {
        if(press.control==='turn'||press.control==='gas')this.nudge=undefined
        press.steer=Math.max(-1,Math.min(1,change.steer))
        return
      }
      if(change.type==='cancel'&&this.nudge?.source===source)this.nudge=undefined
      if(change.type==='up'&&isAction(press.control)&&press.nextKickStep===undefined){
        actions.push({id:++this.sequence,side:press.control,kind:'short',timeMs:time})
      }
      this.held.delete(source)
    }
  }

  read(step:number,endMs:number,automatic=false):InputFrame {
    const frame=neutral(step)
    if(this.queue.length) {
      this.queue.sort((a,b)=>a.time-b.time)
      let count=0
      for(const change of this.queue) {
        if(change.time>endMs) break
        this.commitDue(change.time,frame,change)
        this.consume(change,frame.actions,step)
        count++
      }
      this.queue.splice(0,count)
    }
    this.commitDue(endMs,frame)
    let left=false,right=false,gas=automatic,drag:number|undefined,gasDrag=0
    for(const press of this.held.values()) {
      switch(press.control) {
        case 'steerLeft': left=true; break
        case 'steerRight': right=true; break
        case 'turn': drag??=press.steer; break
        case 'gas': gas=true; if(press.steer) gasDrag=press.steer; break
        case 'brake': frame.brake=1; break
        case 'nitro': frame.nitro=true; break
      }
    }
    if(this.nudge && step>=this.nudge.until)this.nudge=undefined
    const buttons=left||right?Number(right)-Number(left):this.nudge?.steer??0
    frame.steer=Math.max(-1,Math.min(1,buttons+(drag??gasDrag)))
    frame.throttle=Number(gas&&!frame.brake)
    if(frame.brake) frame.nitro=false
    return frame
  }
}
