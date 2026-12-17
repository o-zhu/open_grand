// Linear observation of the same coupled mechanics, all five mixes.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {listening,names,sampleRate} from '../src/audio/listening.mjs'
import {chords} from '../src/audio/examples.mjs'
import {spectrogram} from '../src/audio/spectrogram.mjs'

const module=new WebAssembly.Module(fs.readFileSync('src/audio/physical.wasm'))
const render=listening(module)
let maximum=0,relative=0,largest=0
for(const [selection,v,version] of [['bells',61,2],['debussy',127,1],['major',53,0],['ab3',75,1],['ab4',75,2],['ninth',108,1],[108,5,2],[21,106,1]]){
  const full=render(selection,v,version)
  assert(full.rms>0&&full.peak<.72,'headroom for linear superposition')
  assert(full.strokes.every(x=>x.contact>0&&x.force>0&&x.speed>0))
  assert(full.strokes.every(x=>x.impactSpeed>0&&x.impactSpeed<=x.speed+1e-6))
  for(const note of full.strokes){
    if(note.speed<2.8||!version)assert(Math.abs(note.speed-note.impactSpeed)<1e-6)
  }
  if(selection==='ninth')assert(full.speed-full.impactSpeed>.5)
  if(chords[selection]){
    assert.equal(full.strokes.length,chords[selection].notes.length)
    assert(new Set(full.strokes.map(x=>x.lead)).size>1)
  }
  const layers=names.map((_,j)=>render(selection,v,version,j))
  for(const layer of [0,1,2,3])assert(layers[layer].rms>0&&layers[layer].peak>1e-10,`${selection}: silent ${names[layer]}`)
  for(const solo of layers)assert.deepEqual(solo.strokes,full.strokes)
  for(const which of ['left','right']){
    const signal=full[which],sum=new Float64Array(signal.length)
    for(const layer of layers)for(let i=0;i<sum.length;i++)sum[i]+=layer[which][i]
    let e=0,p=0
    for(let i=0;i<signal.length;i++){
      const err=signal[i]-sum[i]
      maximum=Math.max(maximum,Math.abs(err))
      e+=err*err;p+=signal[i]**2
    }
    relative=Math.max(relative,Math.sqrt(e/p))
  }
  largest=Math.max(largest,full.peak)
  const replay=render(selection,v,version)
  assert(Buffer.from(replay.left.buffer).equals(Buffer.from(full.left.buffer)),'determinism after solo')
}
assert(maximum<1e-5&&relative<.0001)
for(const hz of [55,440,2200,8400]){
  const l=Float32Array.from({length:sampleRate/4},(_,j)=>Math.sin(2*Math.PI*hz*j/sampleRate))
  const r=l.map(v=>-v)
  const {db,width,height,from,octaves}=spectrogram(l,r,sampleRate,9,280)
  const coherent=spectrogram(l,l,sampleRate,width,height)
  let diff=0
  for(let i=0;i<db.length;i++)diff=Math.max(diff,Math.abs(db[i]-coherent.db[i]))
  assert(diff<=1)
  const mid=Array.from({length:height},(_,j)=>db[width*j+4])
  const y=mid.indexOf(Math.max(...mid))
  const dominant=from*2**(octaves*(1-(y+.5)/height))
  assert(Math.abs(hz-dominant)<Math.max(hz*.025,7))
}
console.log({maximum,relative,largest})
