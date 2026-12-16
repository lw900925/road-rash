import { describe, expect, it } from 'vitest'
import { neutral } from '../src/config/race'
import { InputTimeline, type Control } from '../src/input/timeline'
import { canResume, interruption } from '../src/platform/play-surface'
import { prepareActions } from '../src/core/actions'
import { sampleLoadout } from './fixtures/loadout'
import { poseSample,straight } from './fixtures/race'
import { drive } from '../src/core/physics'

function clock() {
  const timeline=new InputTimeline()
  let step=0
  return {
    down:(source:string,control:Control,time:number)=>timeline.push({type:'down',source,control,time}),
    pad:(source:string,control:Control,time:number)=>timeline.push({type:'down',source,control,time,pad:true}),
    up:(source:string,time:number)=>timeline.push({type:'up',source,time}),
    drag:(source:string,steer:number,time:number)=>timeline.push({type:'move',source,steer,time}),
    cancel:(source:string,time:number)=>timeline.push({type:'cancel',source,time}),
    read:(time:number,auto=false)=>timeline.read(++step,time,auto),
    at:(time:number,simulationMs=time)=>timeline.read(Math.floor(simulationMs*60/1000+1e-8),time),
    reset:()=>timeline.clear()
  }
}

describe('统一输入时间线',()=>{
  it.each([null,'棒球棍','警棍','铁链'] as const)('操01、操03 使用状态样例 %s 检查双侧短按和长按',item=>{
    for(const side of ['left','right'] as const){
      for(const long of [false,true]){
        const t=clock(), s=poseSample(), show=sampleLoadout(item)
        t.down('p1',side,0)
        if(!long)t.up('p1',90)
        prepareActions(s,[t.at(300)],straight,()=>{})
        expect(show(s.riders[0].action!)).toEqual({
          side,kind:long?'侧踢':item??'出拳',remaining:item?(long?5:4):0
        })
        if(long){
          for(let i=1;i<9;i++){
            s.riders[0].action=null
            prepareActions(s,[t.at(300+i*1000/3)],straight,()=>{})
            expect(show(s.riders[0].action!)).toEqual({side,kind:'侧踢',remaining:item?5:0})
          }
          t.up('p1',3000)
        }
        expect(t.at(3100).actions).toEqual([])
      }
    }
  })
  it.each(['KeyJ','p8'])('操01～03 %s 在 299/300/301ms 松手和跨步长按互斥',source=>{
    for(const held of [299,300,301]){
      for(const buffered of [false,true]){
        const t=clock()
        t.down(source,'left',20)
        const expected={id:1,side:'left',kind:held<300?'short':'long',timeMs:20+Math.min(held,300)}
        if(buffered){
          // 暂时没有绘制，松手与按下同批交给识别器。
          t.up(source,20+held)
          expect(t.read(500).actions).toEqual([expected])
        }else{
          expect(t.read(318).actions).toEqual([])
          if(held>=300) expect(t.read(320).actions).toEqual([expected])
          t.up(source,20+held)
          expect(t.read(500).actions).toEqual(held>=300?[]:[expected])
        }
        expect(t.read(600).actions).toEqual([])
      }
    }
  })
  it.each(['KeyK','p9'])('操03 %s 按住三秒共九脚，重复按键不加速，松手无补发',source=>{
    for(const side of ['left','right'] as const){
      const t=clock()
      t.down(source,side,0)
      t.down(source,side,120)
      t.down(source,side,2100)
      for(let i=0;i<9;i++){
        const at=300+i*1000/3
        expect(t.at(at-1).actions).toEqual([])
        expect(t.at(at).actions).toEqual([{id:i+1,side,kind:'long',timeMs:at,...(i?{repeat:true}:{})}])
      }
      t.up(source,3000)
      expect(t.at(3600).actions).toEqual([])
      t.down(source,side,3620)
      t.up(source,3640)
      expect(t.at(3650).actions).toEqual([{id:10,side,kind:'short',timeMs:3640}])
    }
  })
  it('长按中断后不再连踢，卡顿也不会成串补发',()=>{
    for(const end of ['up','cancel','reset'] as const){
      const t=clock()
      t.down('p2','right',0)
      expect(t.at(301).actions).toHaveLength(1)
      if(end==='reset')t.reset()
      else t[end]('p2',633)
      expect(t.at(3000).actions).toEqual([])
    }
    const t=clock()
    t.down('J','left',0)
    t.at(300)
    // 浏览器时钟前进两秒，但模拟只补了 5 步。后续每 20 个实际比赛步出腿。
    expect(t.at(2300,384).actions).toEqual([])
    expect(t.at(2549,633).actions).toEqual([])
    expect(t.at(2550,634).actions.map(a=>a.id)).toEqual([2])
    expect(t.at(2883,967).actions.map(a=>a.id)).toEqual([3])
  })
  it('操04 连续短按各自独立，未来的输入不提前消费',()=>{
    const t=clock()
    for(const start of [10,120,230]){
      t.down('J','left',start)
      t.up('J',start+100)
    }
    expect(t.read(109).actions).toEqual([])
    expect(t.read(110).actions).toEqual([{id:1,side:'left',kind:'short',timeMs:110}])
    expect(t.read(440).actions.map(a=>[a.id,a.timeMs,a.kind])).toEqual([[2,220,'short'],[3,330,'short']])
    expect(t.read(550).actions).toEqual([])
  })
  it('操05 左右独立计时，同一时刻按首次输入顺序',()=>{
    const t=clock()
    t.down('J','left',0)
    t.down('K','right',120)
    t.up('K',150)
    t.up('J',180)
    t.down('K','right',200)
    t.down('J','left',200)
    expect(t.read(600).actions.map(a=>[a.side,a.kind,a.timeMs])).toEqual([
      ['right','short',150],['left','short',180],['right','long',500],['left','long',500]
    ])
  })
  it('操06 取消触点不结算，新按压可按原方向执行',()=>{
    const t=clock()
    t.down('p1','left',0)
    t.drag('p1',1,120)
    t.cancel('p1',200)
    t.up('p1',240)
    expect(t.read(300)).toEqual(neutral(1))
    t.down('p1','left',350)
    t.up('p1',400)
    expect(t.read(420).actions).toHaveLength(1)
  })
  it('操07 转向、右侧动作、刹车和氮气各自释放，刹车优先',()=>{
    const t=clock()
    t.down('p0','turn',0)
    t.drag('p0',1.2,10)
    t.down('p1','right',80)
    t.down('p2','brake',90)
    t.down('p3','nitro',90)
    t.up('p1',140)
    expect(t.read(150,true)).toMatchObject({steer:1,throttle:0,brake:1,nitro:false,actions:[{side:'right'}]})
    t.up('p2',180)
    expect(t.read(200,true)).toMatchObject({steer:1,throttle:1,brake:0,nitro:true,actions:[]})
    t.up('p0',210)
    expect(t.read(220,true)).toMatchObject({steer:0,throttle:1,nitro:true})
  })
  it('自动跟速仅用于手机自动给油，外接键盘和手动油门照常驾驶',()=>{
    const t=clock()
    expect(t.read(0,true)).toMatchObject({automatic:true,throttle:1})
    t.pad('p0','steerLeft',1)
    t.pad('p1','right',2)
    expect(t.read(10,true)).toMatchObject({automatic:true,steer:-1,throttle:1})
    t.down('KeyW','gas',11)
    expect(t.read(20,true).automatic).toBeFalsy()
    t.up('KeyW',25)
    expect(t.read(30,true).automatic).toBe(true)
    t.reset()
    t.pad('p2','gas',40)
    const manual=t.read(45)
    expect(manual.throttle).toBe(1)
    expect(manual.automatic).toBeFalsy()
    t.reset()
    t.down('KeyW','gas',50)
    expect(t.read(55).automatic).toBeFalsy()
  })
  it.each([false,true])('自动油门 %s 下，同一步点按氮气也能退出跟速，按住松手不多算一步',auto=>{
    const t=clock()
    t.pad('p1','nitro',11)
    t.up('p1',12)
    expect(t.read(10,auto).nitro).toBe(false)
    expect(t.read(17,auto).nitro).toBe(true)
    expect(t.read(34,auto).nitro).toBe(false)
    t.pad('p2','nitro',35)
    expect(t.read(50,auto).nitro).toBe(true)
    expect(t.read(67,auto).nitro).toBe(true)
    t.up('p2',70)
    expect(t.read(84,auto).nitro).toBe(false)
  })
  it('取消、暂停和刹车均不会错误补发氮气输入',()=>{
    const t=clock()
    t.pad('p','nitro',1)
    t.cancel('p',2)
    expect(t.read(17,true).nitro).toBe(false)
    t.down('Space','nitro',18)
    t.up('Space',19)
    t.reset()
    expect(t.read(34).nitro).toBe(false)
    t.pad('p1','brake',35)
    t.pad('p2','nitro',36)
    t.up('p2',37)
    expect(t.read(50,true)).toMatchObject({brake:1,throttle:0,nitro:false})
    t.up('p1',51)
    expect(t.read(67,true).nitro).toBe(false)
  })
  it('操08 独立转向可覆盖手动油门拖动，互不影响',()=>{
    const t=clock()
    t.down('p1','gas',0)
    t.drag('p1',-.5,10)
    expect(t.read(20)).toMatchObject({steer:-.5,throttle:1})
    t.down('p2','turn',30)
    t.drag('p2',.8,40)
    expect(t.read(45)).toMatchObject({steer:.8,throttle:1})
    t.up('p2',50)
    expect(t.read(70)).toMatchObject({steer:-.5,throttle:1})
    t.up('p1',100)
    expect(t.read(110)).toEqual(neutral(4))
  })
  it('操09 混用同侧不转移，两个松手顺序均只产生原始意图',()=>{
    for(const [first,last] of [['J','p1'],['p1','J']]){
      const t=clock()
      t.down('J','left',0)
      t.down('p1','left',20)
      t.up(first,60)
      t.up(last,500)
      expect(t.read(600).actions).toEqual([{id:1,side:'left',kind:first==='J'?'short':'long',timeMs:first==='J'?60:300}])
    }
  })
  it('相反方向等强抵消，释放独立来源不影响其他按键',()=>{
    const t=clock()
    t.down('A','steerLeft',10)
    t.down('ArrowLeft','steerLeft',15)
    t.down('D','steerRight',30)
    expect(t.read(40).steer).toBe(0)
    t.up('A',50)
    expect(t.read(60).steer).toBe(0)
    t.up('D',70)
    expect(t.read(80).steer).toBe(-1)
  })
  it('转向箭头同一步点按也能纠偏，按住持续转，松开平滑回正',()=>{
    for(const sign of [-1,1]){
      const key=sign<0?'steerLeft':'steerRight'
      const t=clock(), p=poseSample().riders[0]
      p.h=0 // 在直路贴地驾驶，排除默认姿态样例的腾空减弱转向。
      t.pad('p1',key,0)
      t.up('p1',2)
      for(let i=1;i<=90;i++){
        const frame=t.read(i*1000/60,true)
        expect(frame.steer).toBe(i<=5?sign:0)
        drive(p,frame,straight)
      }
      if(process.env.STEER_REPORT)console.info('直路轻点偏移',p.d)
      expect(p.d*sign).toBeGreaterThan(.2)
      expect(p.d*sign).toBeLessThan(.65)
      expect(Math.abs(p.steer)).toBeLessThan(.001)
      t.pad('p2',key,1600)
      expect(t.read(1610).steer).toBe(sign)
      for(let i=1;i<=20;i++)expect(t.read(1610+17*i).steer).toBe(sign)
      t.up('p2',2000)
      expect(t.read(2010).steer).toBe(0)
    }
  })
  it('方向键换向、双侧抵消、摇杆接管、触点取消和暂停不残留短按',()=>{
    const t=clock()
    t.pad('p1','steerLeft',10);t.up('p1',14)
    expect(t.read(15).steer).toBe(-1)
    t.pad('p2','steerRight',16)
    expect(t.read(20).steer).toBe(1)
    t.pad('p3','steerLeft',21)
    expect(t.read(25).steer).toBe(0)
    t.up('p2',26);t.up('p3',27)
    expect(t.read(30).steer).toBe(0)
    t.pad('p4','steerRight',40);t.cancel('p4',44)
    expect(t.read(45).steer).toBe(0)
    t.pad('p5','steerLeft',51);t.up('p5',52)
    t.pad('p6','turn',53);t.drag('p6',.36,54)
    expect(t.read(55).steer).toBe(.36)
    t.up('p6',57)
    expect(t.read(60).steer).toBe(0)
    t.pad('p7','steerLeft',62)
    expect(t.read(65).steer).toBe(-1)
    t.reset()
    expect(t.read(70).steer).toBe(0)
  })
})

describe('强制暂停和恢复条件',()=>{
  const surface={mobile:true,portrait:false,visible:true,focused:true}
  it('暂01～03 旋转、后台、失焦都必须冻结，回到横屏只解除禁止恢复条件',()=>{
    const vertical={...surface,portrait:true}
    expect(interruption(surface,vertical)).toBe('turn')
    expect(interruption(vertical,surface)).toBe('turn')
    expect(canResume(vertical)).toBe(false)
    for(const next of [{...surface,visible:false},{...surface,focused:false}]){
      expect(interruption(surface,next)).toBe('background')
      expect(canResume(next)).toBe(false)
    }
    expect(canResume(surface)).toBe(true)
  })
  it('暂04 暂停时清除按住的键、未消费的短按和 299ms 的候选长按',()=>{
    const t=clock()
    t.down('W','gas',0)
    t.down('J','left',0)
    expect(t.read(299)).toMatchObject({throttle:1,actions:[]})
    t.down('p1','right',299)
    t.up('p1',299.5)
    t.reset()
    t.up('J',30500)
    expect(t.read(31000)).toEqual(neutral(2))
    t.down('J','left',31020)
    t.up('J',31100)
    expect(t.read(31200).actions).toEqual([{id:1,kind:'short',side:'left',timeMs:31100}])
  })
  it('暂08 普通尺寸变化与电脑窄窗口不强制暂停',()=>{
    expect(interruption(surface,{...surface})).toBeUndefined()
    const desktop={...surface,mobile:false}
    expect(interruption(desktop,{...desktop,portrait:true})).toBeUndefined()
    expect(canResume({...desktop,portrait:true})).toBe(true)
  })
})
