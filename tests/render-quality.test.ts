import {expect,it} from 'vitest'
import {createDrawCadence,createQuality,renderBudgets} from '../src/render/quality'

it('自动档延迟降档和恢复，单次慢帧不会改变档位',()=>{
  const quality=createQuality(false)
  expect(quality.observe(.2)).toBe('full')
  for(let i=0;i<50;i++)quality.observe(.035)
  expect(quality.current()).toBe('balanced')
  for(let i=0;i<120;i++)quality.observe(.035)
  expect(quality.current()).toBe('light')
  for(let i=0;i<600;i++)quality.observe(1/60)
  expect(quality.current()).toBe('light')
  for(let i=0;i<625;i++)quality.observe(i%111===0?.028:1/60)
  expect(quality.current()).toBe('balanced')
  for(let i=0;i<1200;i++)quality.observe(i%170===0?.028:1/60)
  expect(quality.current()).toBe('full')
  expect(quality.configure('light')).toBe('light')
  for(let i=0;i<1500;i++)quality.observe(1/120)
  expect(quality.current()).toBe('light')
  expect(quality.configure('balanced')).toBe('balanced')
})

for(const frequency of [30,60,90,120]){
  it(frequency+'Hz 刷新下三种画质按预算提交帧，绘制时长累计准确',()=>{
    for(const {fps} of Object.values(renderBudgets)){
      const cadence=createDrawCadence()
      let draws=0, time=0
      for(let i=0;i<frequency*2;i++){
        const dt=cadence.sample(1/frequency,fps)
        if(dt!==null){draws++;time+=dt}
      }
      expect(draws).toBe(Math.min(frequency,fps)*2)
      expect(time).toBeCloseTo(2,8)
      expect(cadence.sample(0,fps)).toBe(0)
      expect(cadence.sample(.001,fps,true)).toBe(.001)
    }
  })
}
