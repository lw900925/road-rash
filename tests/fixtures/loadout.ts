import type {RiderAction} from '../../src/core/types'

// 第一阶段只用样例核对已执行动作对应的表现。拾取、转移和正式库存留给第二阶段。
export type SampleItem='棒球棍'|'警棍'|'铁链'|null
export function sampleLoadout(item:SampleItem) {
  let remaining=item ? 5 : 0
  return (action:RiderAction)=>{
    const kind=action.kind==='long' ? '侧踢' : remaining ? item : '出拳'
    if(action.kind==='short'&&remaining)remaining--
    return {side:action.side,kind,remaining}
  }
}
