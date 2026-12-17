// From MIDI 1 to 127, verify pressure continuity and the register transition
// at every key. Measures rendered stereo energy, including the room, over
// the first 12–280 ms. Use one independent process per room and stop.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {makeDSP} from '../src/audio/voicing.mjs'
import {scale,blows} from '../src/audio/scale.mjs'
import {settings} from '../src/audio/sequence.mjs'
import fit from '../src/audio/model.json' with {type:'json'}

const [room='warm',shift='0',start='21',end='108']=process.argv.slice(2)
assert(['warm','scoring','stage','dry','muted'].includes(room)&&['0','1','2'].includes(shift))
const rate=Number(process.env.OPEN_GRAND_RATE||48000),warm=room==='warm'
assert([44100,48000,96000].includes(rate))
const module=new WebAssembly.Module(fs.readFileSync(new URL('../src/audio/physical.wasm',import.meta.url)))
const {d,L,R}=makeDSP(module,scale,rate,fit)
d.controls(['stage','scoring','warm'].includes(room)?settings.mix:0,room==='muted'?0:settings.mechanical,.20)
d.spaceType(warm?settings.hall:room==='scoring'?1:0)
d.voicing(warm?settings.voice:0)
d.shiftStop(+shift===2?1:0)
const n=Math.round(.280*rate),first=Math.round(.012*rate)
const stats=[]
for(let midi=+start;midi<=+end;midi++){
  const values=[]
  for(let v=1;v<=127;v++){
    d.reset()
    d.pedal(67,+shift>0?1:0)
    d.hit(midi-21,blows[v])
    let power=0
    for(let k=0;k<n;k+=128){
      const frames=Math.min(128,n-k)
      d.render(frames)
      for(let j=Math.max(0,first-k);j<frames;j++)power+=L[j]**2+R[j]**2
    }
    const level=10*Math.log10(power/(2*(n-first)*.04))
    assert(Number.isFinite(level),midi+' '+v)
    values.push(level)
  }
  const delta=values.slice(1).map((x,i)=>x-values[i])
  const min=Math.min(...delta),max=Math.max(...delta)
  stats.push({midi,min,max,from:delta.indexOf(min)+1,dynamicRange:values[126]-values[0],
    drops:delta.filter(a=>a<0).length,levels:values.map(y=>+y.toFixed(5))})
}
const lowest=stats.reduce((a,b)=>a.min<b.min?a:b)
const steepest=stats.reduce((a,b)=>a.max>b.max?a:b)
const span=stats.map(a=>a.dynamicRange)
const summary={room,shift,rate,tones:stats.length*127,falls:stats.reduce((a,b)=>a+b.drops,0),
  minimum:[lowest.min,lowest.midi,lowest.from],maximum:[steepest.max,steepest.midi],
  dynamicRange:[Math.min(...span),Math.max(...span)]}
console.log(summary)
fs.mkdirSync('private/qa',{recursive:true})
const prefix=rate===48000?'':rate+'-'
fs.writeFileSync('private/qa/response-'+prefix+room+shift+'.json',JSON.stringify({summary,stats}))
// All fitted stops should remain strictly increasing.
assert.ok(lowest.min>0&&Math.min(...span)>14)
