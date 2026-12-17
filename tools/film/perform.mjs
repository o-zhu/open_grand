import {stateAt} from '../../src/action/action.mjs'
import {trayAt,damperLift} from '../../src/action/pedals.mjs'
import {laboratory} from '../../src/audio/analysis.mjs'
import {plan,atOrBefore,concertPreset} from '../../src/audio/sequence.mjs'
import {trackAt,filmScore} from './timeline.mjs'
import {clamp} from './cameras.mjs'
export function performance(wasm,sheets){
  laboratory(wasm).voicing(concertPreset.voice)
  const songs={}
  const min=concertPreset.sustain
  for(const sheet of sheets){
    const song=plan(filmScore(sheet))
    let p={time:0,target:min,position:min,velocity:0}
    const tray=[p]
    for(const e of song.pedals){
      p={...trayAt(p,e.time-p.time),time:e.time,target:Math.max(min,+e.down)}
      tray.push(p)
    }
    songs[sheet.id]={...song,tray}
  }
  return t=>{
    const cut=trackAt(t),time=t+cut.offset
    const {tray,tracks,strokes}=songs[cut.piece]
    const prev=tray[atOrBefore(tray,time)]
    const depth=clamp(trayAt(prev,time-prev.time).position)
    const lift=damperLift(depth)
    const notes=new Map()
    for(const n of strokes){
      if(n.start>time)break
      if(n.end+.18<time&&n.time+3.4<time)continue
      const elapsed=time-n.start
      notes.set(n.midi,{...stateAt(n.midi,n.velocity,elapsed,n.end-n.start,lift,n.from),
        midi:n.midi,velocity:n.velocity,elapsed,delay:n.delay,speed:n.speed})
    }
    const latch=tracks[66][atOrBefore(tracks[66],time)]
    const soft=tracks[67][atOrBefore(tracks[67],time)]?.down
    return {notes,lift,time,aux:{depth,soft,sostenuto:latch?.down,captured:latch?.captured}}
  }
}
