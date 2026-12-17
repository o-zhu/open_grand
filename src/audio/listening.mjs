import {makeDSP} from './voicing.mjs'
import {scale,blows} from './scale.mjs'
import {settings} from './sequence.mjs'
import {strike} from '../action/action.mjs'
import {names,sampleRate,duration,chords,studies} from './examples.mjs'
import profile from './model.json' with {type:'json'}
export {names,sampleRate,duration} from './examples.mjs'

// Use the bridgeImpact calibration point in core.c for the full study
// and every solo. The player's independently adjustable action starts muted.
export const studyAction=.26

// Each solo changes only an observation tap. The same energy still
// travels to the other sections of the instrument. Leave headroom to
// ensure the five unscaled results sum to the entire waveform.
export function listening(module){
  const cache=[]
  return function render(selection,v,version,track=-1,depth=1){
    const warm=version===2
    const which=+!!version
    const {d,L,R}=cache[which]??=makeDSP(module,scale,sampleRate,which?profile:{})
    const chord=chords[selection]??studies[selection]
    const repeat=chord?.repeat
    const keys=chord?.notes??[[repeat??+selection,v]]
    const strokes=keys.map(([midi,touch])=>{
      const velocity=Math.max(1,Math.round(touch*v/keys.at(-1)[1]))
      const p=strike(midi,velocity)
      return {midi,velocity,speed:blows[velocity],lead:p.delay,flight:p.flight}
    })
    d.reset()
    d.spaceType(warm?settings.hall:0)
    d.voicing(warm?settings.voice:0)
    d.controls(warm?settings.mix:0,studyAction,.03125)
    d.layers(...names.map((_,i)=>+(track<0||track===i)))
    d.pedal(64,depth)
    d.settleTray()
    // Each key has a different driven interval. These hammers reach
    // the strings together before the first audio sample is integrated.
    for(const note of strokes)d.hit(note.midi-21,note.speed)
    const n=sampleRate*duration
    const left=new Float32Array(n),right=new Float32Array(n)
    // Five 200 ms gestures. The key returns for 65 ms before
    // the next blow. Leave the last strike down until one second.
    const changes=[]
    if(repeat)for(let k=0;k<4;k++){
      changes.push([k*9600+6480,()=>d.up(repeat-21)],
        [(k+1)*9600,()=>d.hit(repeat-21,strokes[0].speed)])
    }
    let peak=0,energy=0
    for(let f=0;f<n;){
      const limit=f<sampleRate?sampleRate:f<sampleRate*2.5?sampleRate*2.5:n
      const size=Math.min(128,limit-f,(changes[0]?.[0]??n)-f)
      d.render(size)
      for(let i=0;i<size;i++){
        const a=Math.min(1,(n-i-f-1)/(.22*sampleRate))
        const r=right[i+f]=R[i]*a,l=left[i+f]=L[i]*a
        peak=Math.max(peak,Math.abs(l),Math.abs(r))
        energy+=l*l+r*r
      }
      f+=size
      if(f===changes[0]?.[0])changes.shift()[1]()
      if(f===sampleRate)for(const note of strokes)d.up(note.midi-21)
      if(f===sampleRate*2.5)d.pedal(64,0)
    }
    for(const note of strokes){
      // The animation follows the player's gesture. At forte the contact
      // solver can use a lower speed and restore level at the pickup.
      note.impactSpeed=d.diagnostic(note.midi-21,40)
      note.force=d.diagnostic(note.midi-21,2)
      note.contact=d.diagnostic(note.midi-21,0)
    }
    return {left,right,rms:Math.sqrt(energy/(n*2)),peak,strokes,...strokes.at(-1)}
  }
}
