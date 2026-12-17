// Performed pitches, with simultaneous maximum-strength chords as a stress case.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {makeDSP} from '../src/audio/voicing.mjs'
import {scale,blows} from '../src/audio/scale.mjs'
import {offline} from '../src/audio/offline.mjs'
import {settings,concertPreset,playerGain,HIT} from '../src/audio/sequence.mjs'

const wasm=new WebAssembly.Module(readFileSync('src/audio/physical.wasm'))
const rate=48000
const shapes={
  third:[0,4],major:[0,4,7],minor:[0,3,7],octave:[0,12],
  dominant:[0,10,16,19],minor7:[0,7,10,15],ninth:[0,7,16,23,26],
  open:[0,12,19,24,28,31],double:[0,12,24,31,36,40,43,48]
}
const {d,L,R}=makeDSP(wasm,scale,rate,JSON.parse(readFileSync('src/audio/model.json')))
const top=playerGain(100)
assert.equal(playerGain(0),0)
for(let v=1;v<=100;v++)assert(playerGain(v)>playerGain(v-1))
const rows=[],mixes=[0,settings.mix,concertPreset.mix]
function chord(root,keys,velocity,mix,gain,bypass){
  d.reset()
  d.unbounded(+bypass)
  d.controls(mix,settings.mechanical,gain)
  d.spaceType(2)
  for(const k of keys)d.hit(root+k-21,blows[velocity])
  let peak=0
  for(let i=0;i<rate*.40;i+=128){
    d.render(128)
    for(let j=0;j<128;j++)peak=Math.max(peak,Math.abs(L[j]),Math.abs(R[j]))
  }
  assert(Number.isFinite(peak)&&peak>0)
  return peak
}
for(const mix of mixes){
  for(const [shape,keys]of Object.entries(shapes)){
    const start=keys.length<5?36:24,end=keys.length<5?78:51
    for(let root=start;root<=end;root+=3){
      for(const velocity of [86,103,115,127]){
        const peak=chord(root,keys,velocity,mix,settings.gain,true)
        rows.push({mix,shape,root,velocity,peak})
      }
    }
  }
}
const extreme=rows.reduce((a,b)=>a.peak>b.peak?a:b)
assert.equal(rows.length,480*mixes.length)
// Maximum-strength attacks can cross the guard. Keep all lower
// velocities linear, and check each affected chord against the curve.
for(const row of rows){
  // The worst unbounded hall transient (MIDI 127, eight notes) is
  // 1.037. Only the floating-point export may carry this level.
  const ceiling=row.velocity<127 ? .90 : row.mix===concertPreset.mix ? 1.04 : 1
  assert(row.peak<ceiling,JSON.stringify(row))
}
const linear=rows.filter(r=>r.peak<=.90).reduce((a,b)=>a.peak>b.peak?a:b)
assert.equal(chord(linear.root,shapes[linear.shape],linear.velocity,linear.mix,settings.gain,false),linear.peak)
const {root,shape,velocity,mix}=extreme
const keys=shapes[shape]
// Compare the actual linked stereo guard against the transfer curve
// in core.c at both listener and maximum gain.
function checkGuard({root,shape,velocity,mix,peak},gain){
  const keys=shapes[shape]
  const actual=chord(root,keys,velocity,mix,gain,false)
  const over=Math.max(0,peak-.90)
  const expected=Math.min(peak,.90)+over/Math.hypot(1,over/.085)
  assert(actual<.986&&Math.abs(actual-expected)<1e-6)
  return actual
}
const affected=rows.filter(row=>row.peak>.90)
for(const row of affected)if(row!==extreme)checkGuard(row,settings.gain)
const listenerPeak=checkGuard(extreme,settings.gain)
const guarded=checkGuard({...extreme,peak:chord(root,keys,velocity,mix,top,true)},top)
assert(guarded>.90&&guarded<.986)

// Deliberately exceed unity. A global gain change of exactly 4x must
// leave every PCM word of a peak-normalized file unchanged.
const events=keys.map(k=>[.10,HIT,root+k,blows[velocity]])
const render=gain=>offline({module:wasm,events,scale,duration:1.2,value:{...settings,mix,gain}})
const loud=render(top),soft=render(top/4)
let unboundedPeak=0
for(const key of ['left','right'])for(let i=0;i<loud[key].length;i++){
  assert.equal(loud[key][i],4*soft[key][i])
  unboundedPeak=Math.max(unboundedPeak,Math.abs(loud[key][i]))
}
assert(unboundedPeak>1)
assert.deepEqual(Buffer.from(loud.buffer),Buffer.from(soft.buffer))
const hash=createHash('sha256')
for(const f of ['model.json','physical.wasm','voicing.mjs','sequence.mjs','hall.mjs','scale.mjs']){
  hash.update(readFileSync('src/audio/'+f))
}
const groups=[]
for(const mix of mixes)for(const velocity of [86,103,115,127]){
  const p=rows.filter(row=>row.mix===mix&&row.velocity===velocity).map(row=>row.peak).sort((a,b)=>a-b)
  groups.push({mix,velocity,count:p.length,median:p[Math.floor(p.length/2)],maximum:p.at(-1)})
}
const report={sha256:hash.digest('hex'),rate,count:rows.length,gain:settings.gain,groups,
  extreme,affected,listenerPeak,guarded,unboundedPeak,normalizedFilesIdentical:true}
mkdirSync('private/qa',{recursive:true})
writeFileSync('private/qa/headroom.json',JSON.stringify(report,null,2)+'\n')
console.log({headroom:rows.length,extreme,affected,listenerPeak,guarded,unboundedPeak})
