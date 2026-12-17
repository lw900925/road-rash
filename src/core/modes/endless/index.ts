import { DT, PLAYER, motorcycle, type EndlessProgress, type RaceEvent, type RaceState } from '../../types'

const WINDOW = 5, EPS = 1e-9
const base = { nearMiss:20, rider:50, police:80 }
type Award = NonNullable<EndlessProgress['last']>

function clearCombo(progress:EndlessProgress) {
  progress.combo=0
  progress.multiplier=1
  progress.until=0
}

function award(s:RaceState, progress:EndlessProgress, entry:Award) {
  s.score+=entry.points
  // 同一步也可能先跨百米再击倒。里程独立结算，不盖掉同刻或更晚的动作提示。
  if(!progress.last || entry.at>progress.last.at || (entry.at===progress.last.at && entry.kind!=='distance'))
    progress.last=entry
}

function action(s:RaceState, progress:EndlessProgress, kind:keyof typeof base, at:number) {
  progress.combo=at>progress.until+EPS ? 1 : progress.combo+1
  progress.bestCombo=Math.max(progress.bestCombo,progress.combo)
  progress.multiplier=Math.min(2,1+(progress.combo-1)*.25)
  progress.until=at+WINDOW
  award(s,progress,{kind,at,points:Math.floor(base[kind]*progress.multiplier)})
}

/** 每个固定步在事件排序后调用一次。只记当前局的步号和最远道路位置，不保留历史事件。 */
export function createScoring() {
  let raceId=-1, lastStep=-1, furthest=0
  return (s:RaceState, events:readonly RaceEvent[], beforeS:number, wasRecovering:boolean, beforeTime:number) => {
    const progress=s.endless
    if(!progress || s.config.mode!=='endless' || (s.phase!=='racing' && s.phase!=='finished'))return
    if(s.raceId!==raceId){
      raceId=s.raceId
      lastStep=-1
      furthest=0
    }
    if(s.step<=lastStep)return
    lastStep=s.step

    let seq=-1, crashAt=1
    for(const e of events){
      if(e.raceId!==raceId || e.step!==s.step || e.seq<=seq || e.source!==PLAYER)continue
      seq=e.seq
      const at=beforeTime+e.at*DT
      if(at>s.time+EPS || e.type==='broken' || e.type==='arrested')break
      if(e.type==='crash'){
        clearCombo(progress)
        crashAt=e.at
      }else if(e.type==='nearMiss')action(s,progress,'nearMiss',at)
      else if(e.type==='knockdown' && e.target!==undefined && e.target!==PLAYER){
        const target=motorcycle(s,e.target)
        if(target)action(s,progress,target.style==='police'?'police':'rider',at)
      }
    }
    if(progress.combo && s.time>progress.until+EPS)clearCombo(progress)

    const player=s.riders[PLAYER]
    if(wasRecovering){
      // 人车分离时的滑行不算进度。前移归位只抬高起算点，后移归位不降低它。
      if(!player.recovery)furthest=Math.max(furthest,player.s)
      return
    }
    // 退赛已在比赛模块截取步内位置。可恢复事故仍使用预测位置，截到实际摔车时。
    const endS=beforeS+(player.s-beforeS)*crashAt
    furthest=Math.max(beforeS,furthest)
    if(endS<=furthest)return
    const old=progress.distance
    progress.distance+=endS-furthest
    furthest=endS
    const mark=Math.floor(progress.distance/100)
    const crossed=mark-Math.floor(old/100)
    if(crossed){
      const fraction=1-(progress.distance-mark*100)/(endS-beforeS)
      const at=beforeTime+(s.time-beforeTime)*crashAt*fraction
      award(s,progress,{kind:'distance',at,points:crossed*10})
    }
  }
}
