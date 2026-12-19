// The worklet, transfer-size fallback and file render use one sample clock.
// Compare actual stereo samples, including score seeks, releases and pedal.
import {strict as assert} from 'node:assert'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {scale,blows} from '../src/audio/scale.mjs'
import {Engine} from '../src/audio/engine.mjs'
import {concertPreset as settings,plan} from '../src/audio/sequence.mjs'
import {offline} from '../src/audio/offline.mjs'
import {wav} from '../src/audio/wave.mjs'
const module=new WebAssembly.Module(fs.readFileSync('src/audio/physical.wasm'))
const physical={code:new WebAssembly.Module(fs.readFileSync('dist/lune.wasm')),
  parameters:Uint8Array.from(fs.readFileSync('dist/lune.bin')).buffer,blows}
const digest=buf=>createHash('sha256').update(Buffer.from(buf)).digest('hex')
let frames=0, comparisons=0
for(const [id,tempo,start,held] of [['bells',1,0,{64:settings.sustain}],['mendelssohn',.71,4.44,{64:1,67:1}],['debussy',1.35,90.4,{}]]){
  const score=JSON.parse(fs.readFileSync('private/lab/'+id+'.json'))
  const {events}=plan(score,tempo)
  // Include the mechanics demonstration and the listener's fitted model.
  for(const lune of [undefined,physical])for(const rate of [44100,48000,96000]){
    const duration=5.517,value={...settings,concert:id==='mendelssohn',mix:id==='bells'?0:settings.mix}
    const n=Math.ceil(duration*rate)
    function render(chunk){
      const e=new Engine(module,scale,rate,undefined,lune)
      const left=new Float32Array(n),right=new Float32Array(n)
      e.apply(value)
      for(const k of [64,67])e.pedals[k]=held[k]||0
      e.scheduleFrom(events,start)
      for(let i=0;i<n;i+=chunk)e.render(left,right,i,Math.min(n-i,chunk))
      assert(left.some(x=>Math.abs(x)>.0001))
      return {left,right}
    }
    const live=render(128),fallback=render(2048)
    for(const key of ['left','right']){
      assert.equal(digest(live[key].buffer),digest(fallback[key].buffer))
      comparisons++
    }
    if(rate===48000){
      const file=offline({module,scale,lune,events,duration,value,offset:start,held})
      const length=rate*(lune?.012:1.5)
      for(const channel of Object.values(live)){
        for(let i=0;i<length;i++)channel[n-i-1]*=i/length
      }
      assert.equal(digest(wav(live.left,live.right,rate)),digest(file.buffer))
      comparisons++
    }
    frames+=n
  }
}
console.log({frames,comparisons})
