import {strict as assert} from 'node:assert'
import {readFileSync} from 'node:fs'
import {scale,blows} from '../src/audio/scale.mjs'
import {Engine} from '../src/audio/engine.mjs'
import {prepareSeek} from '../src/audio/seek.mjs'
import {settings,plan} from '../src/audio/sequence.mjs'
const module=new WebAssembly.Module(readFileSync('src/audio/physical.wasm'))
const physical={code:new WebAssembly.Module(readFileSync('src/audio/lune.wasm')),
  parameters:readFileSync('src/audio/lune.bin'),blows}
const score={notes:[
  {midi:45,time:0,duration:1,velocity:43},
  {midi:58,time:.37,duration:.64,velocity:81},
  {midi:63,time:1.77,duration:1.8,velocity:55},
  {midi:68,time:2.21,duration:.3,velocity:64},
  {midi:77,time:2.81,duration:.32,velocity:71},
  {midi:90,time:3.12,duration:.48,velocity:91},
  {midi:36,time:4.98,duration:.9,velocity:94}
],duration:6,pedals:[
  {cc:66,time:.5,down:1},{cc:64,time:1.8,down:1},
  {cc:66,time:2.5,down:0},{cc:64,time:3.4,down:.5},{cc:64,time:3.59,down:0}
]}
const {events}=plan(score)
const report={cases:0,frames:0,maxError:0,maxOffsetMs:0}
for(const lune of [undefined,physical])for(const rate of [44100,48000,96000]){
  for(const start of [1.34,2.3135,3.226,5.212]){
    const held={67:1,64:.23},value={...settings,concert:rate===48000}
    const state=prepareSeek({module,scale,lune,rate,events,start,value,held})
    assert(state.clock<=start*rate&&start*rate-state.clock<128)
    report.maxOffsetMs=Math.max(report.maxOffsetMs,1000*(start-state.clock/rate))
    const length=16384,offset=state.clock-state.origin
    const direct=new Engine(module,scale,rate,undefined,lune)
    direct.apply(value)
    direct.pedals[64]=held[64];direct.pedals[67]=held[67]
    direct.scheduleFrom(events,state.origin/rate)
    const a=new Float32Array(offset+length),b=new Float32Array(a.length)
    direct.render(a,b)
    const seek=new Engine(module,scale,rate,undefined,lune)
    const copy=structuredClone(state,{transfer:[state.memory,state.luneMemory].filter(Boolean)})
    seek.scheduleFrom(events,start,copy)
    seek.apply(value)
    const l=new Float32Array(length),r=new Float32Array(length)
    for(let i=0;i<length;i+=128)seek.render(l,r,i,128)
    assert(l[0]===0&&r[0]===0)
    for(let i=seek.fade;i<length;i++){
      report.maxError=Math.max(report.maxError,Math.abs(a[offset+i]-l[i]),Math.abs(b[offset+i]-r[i]))
      report.frames++
    }
    assert.equal(seek.clock,direct.clock)
    assert.deepEqual(seek.scorePedals,direct.scorePedals)
    assert.deepEqual(seek.keys,direct.keys)
    assert(l.some(x=>Math.abs(x)>.0001))
    report.cases++
  }
}
console.log(report)
assert.equal(report.maxError,0)
