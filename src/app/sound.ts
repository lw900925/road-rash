import { createAudio } from '../audio'
import { createMusic } from '../audio/music'
import type { BikeId, RaceConfig, RaceEvent, Road, Snapshot } from '../core/types'
import type { Preferences } from '../platform/profile'

/** 音乐播放器跨局复用。车库试听与比赛共用一个音效位置，永远只有一方持有。 */
export function createSound(initial:Preferences) {
  const music=createMusic()
  let settings=initial
  let effects:ReturnType<typeof createAudio>|undefined
  let garageBike:BikeId|undefined
  let racing=false, activated=false
  const silent=()=>settings.muted||!settings.effects||settings.volume===0

  function configure(next:Preferences) {
    settings=next
    music.configure(!next.muted&&next.music,next.volume)
    effects?.setVolume(next.volume)
    effects?.setMuted(silent())
  }
  function release() {
    effects?.dispose()
    effects=undefined
    garageBike=undefined
    racing=false
  }
  function testBike(bike:BikeId) {
    if(racing||silent())return
    effects??=createAudio()
    effects.setVolume(settings.volume)
    effects.garage(bike,playing=>music.menu(playing))
  }
  function menu(bike?:BikeId) {
    if(!bike){
      if(garageBike)release()
      music.menu(false)
    }else if(bike!==garageBike){
      garageBike=bike
      testBike(bike)
    }
  }
  function start(road:Road,config:Readonly<RaceConfig>) {
    release()
    racing=activated=true
    effects=createAudio(road)
    effects.setVolume(settings.volume)
    effects.setMuted(silent())
    effects.unlock()
    music.start(config)
    music.unlock()
  }
  configure(initial)
  music.menu(false)
  return {configure,menu,start,testBike,
    interact(){activated=true;music.unlock()},
    update(s:Snapshot,events:readonly RaceEvent[]){
      effects?.update(s,events)
      music.update(s)
    },
    finish(s:Snapshot,elapsed:number){effects?.finish(s,elapsed)},
    pause(){effects?.pause();music.pause()},
    resume(){
      if(racing)effects?.unlock()
      music.resume()
      if(activated)music.unlock()
    },
    home(){release();menu()},
    dispose(){release();music.dispose()},
    info:()=>effects?.info(),
    musicInfo:()=>music.info()
  }
}
