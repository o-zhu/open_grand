// Exercise the shipping WASM without the archived sampler. Use whole render
// blocks except at actual event boundaries, independent of the CSV windows.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const code=new WebAssembly.Module(readFileSync('src/audio/lune.wasm'))
const params=readFileSync('src/audio/lune.bin')
const w=new WebAssembly.Instance(code,{env:Math}).exports
assert.equal(w.parameterBytes(),params.length)
new Uint8Array(w.memory.buffer,w.params(),params.length).set(params)
const mem=new Float32Array(w.memory.buffer)
const csv=readFileSync('docs/lune/pedals.csv','utf8').trim().split(/\r?\n/)
const fields=csv.shift().split(',')
const rows=csv.map(line=>{
  const a=line.split(',').map(Number)
  return Object.fromEntries(fields.map((k,i)=>[k,a[i]]))
})
assert.equal(rows.length,440)

let rate
function block(seconds,quantum=128){
  const frames=Math.round(rate*seconds),x=new Float32Array(frames*2)
  for(let t=0;t<frames;t+=quantum){
    const n=Math.min(quantum,frames-t),p=w.render(n)>>>2
    x.set(mem.subarray(p,p+n*2),t*2)
  }
  return x
}
function level(x,start=0,end=x.length){
  let e=0
  for(let i=start;i<end;i++)e+=x[i]*x[i]
  assert.ok(Number.isFinite(e))
  return 10*Math.log10(e/(end-start))
}
function release({key,v},cc=64,depth=1,quantum=128){
  w.reset()
  w.event(1,key,v)
  w.event(3,cc,depth)
  block(.3,quantum)
  w.event(2,key,0)
  const held=block(.35,quantum)
  w.event(3,cc,cc===64?.1:0)
  const tail=block(.3,quantum)
  const pre=level(held,held.length-.16*rate)
  return [pre,...[[0,.04],[.04,.12],[.12,.30]].map(([a,b])=>level(tail,2*rate*a,2*rate*b)-pre)]
}
for(rate of [48000,44100,96000]){
  w.init(rate)
  w.space(0)
  let worst=0
  for(const r of rows){
    const got=release(r)
    const expected=[r.pre_live_dbfs,r.live0,r.live1,r.live2]
    const err=Math.max(...got.map((v,i)=>Math.abs(v-expected[i])))
    assert.ok(Number.isFinite(err),JSON.stringify(r))
    worst=Math.max(err,worst)
  }
  console.log('Dry release at',rate,'Hz, maximum deviation from 48 kHz Live (dB)',worst)
  assert.ok(worst<(rate===48000?.01:.25))
  const c={key:60,v:68}
  const damper=release(c),held=release(c,66),short=release(c,64,0),half=release(c,64,.39)
  assert.ok(damper[0]>half[0]&&half[0]>short[0]&&held[0]>short[0]+20)
  assert.ok(damper[3]<-15&&held[3]<-15)
  const high={key:97,v:68}
  assert.ok(Math.abs(release(high)[0]-release(high,64,0)[0])<.02)
  const odd=release(c,64,1,29)
  assert.ok(odd.every((v,i)=>Math.abs(v-damper[i])<.01))
  w.reset()
  assert.ok(block(.04).every(v=>v===0))
}
