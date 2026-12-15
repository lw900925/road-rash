import { PLAYER, type RaceEvent } from '../core/types'

/** 每个表现模块各维护一个游标。主循环按步和步内序号发布事件，不保留整局历史。 */
export function feedbackCursor() {
  let race = -1, step = -1, seq = -1
  return (raceId:number, events:readonly RaceEvent[], consume:(event:RaceEvent)=>void) => {
    if (raceId !== race) {
      race = raceId
      step = seq = -1
    }
    for (const e of events) {
      if (e.raceId !== race || e.step < step || (e.step === step && e.seq <= seq)) continue
      step = e.step
      seq = e.seq
      if (e.source === PLAYER || e.target === PLAYER) consume(e)
    }
  }
}
