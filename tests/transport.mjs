// Compare worker/worklet boundaries to a directly calibrated instrument.
// Never open a sound device. Compare the two raw float channels separately.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Engine} from '../src/audio/engine.mjs'
import {preparedEngine} from '../src/audio/transport.mjs'
import {mechanismImage,mechanismFromImage} from '../src/audio/image.mjs'
import {plan,packEvents,settings,HIT,KEY,UP,PEDAL} from '../src/audio/sequence.mjs'
import {preroll} from '../src/audio/seek.mjs'
import {blows,scale} from '../src/audio/scale.mjs'
const load=name=>readFileSync('src/audio/'+name)
const module=new WebAssembly.Module(load('mechanism.wasm'))
const lune={code:new WebAssembly.Module(load('lune.wasm')),parameters:load('lune.bin'),blows}
const notes=Array.from({length:135},(_,i)=>({
  midi:40+(i*17)%29,velocity:35+(i*7)%85,time:.05+i*.016375,duration:.103+.012*(i%4)
}))
const pedals=[[.02,67,1],[.08,64,.7],[.11,66,1],[.22,67,0],[.37,66,0],[.45,64,0]]
  .map(([time,cc,down])=>({time,cc,down}))
const {events}=plan({notes,pedals,duration:2.5})
const sparse=events.slice(0,12),extended=[...events,[3,HIT,55,1,.03,.1,.9]]
assert.equal(packEvents(sparse),sparse)
assert.equal(packEvents(extended),extended)
const packed=packEvents(events)
assert.deepEqual(Array.from(packed.table),events.flat())
const transfer=structuredClone(packed,{transfer:[packed.table.buffer]})
assert.equal(packed.table.byteLength,0)
let frames=0
function identical(a,b,count){
  const l=new Float32Array(count),r=new Float32Array(count)
  const x=new Float32Array(count),y=new Float32Array(count)
  a.render(l,r)
  for(let i=0;i<count;i+=128)b.render(x,y,i,Math.min(128,count-i))
  assert.ok(l.some(v=>Math.abs(v)>.00001))
  assert.ok(l.every(Number.isFinite)&&r.every(Number.isFinite))
  assert.deepEqual(l,x);assert.deepEqual(r,y)
  assert.deepEqual(a.keys,b.keys);assert.equal(a.index,b.index)
  assert.deepEqual(a.scorePedals,b.scorePedals);assert.deepEqual(a.pedals,b.pedals)
  assert.equal(a.clock,b.clock)
  frames+=count
}
for(const rate of [44100,48000,96000]){
  const reference=new Engine(module,scale,rate,undefined,lune)
  const {d}=reference.synth
  const image=mechanismImage(module,d,rate)
  assert.ok(image.data.byteLength<d.memory.buffer.byteLength/2)
  assert.throws(()=>mechanismFromImage(module,image,rate+1),/calibration/)
  assert.throws(()=>mechanismFromImage(module,{...image,size:1},rate),/calibration/)
  const clone=()=>preparedEngine({module,lune,image},rate)
  const player=clone()
  const held={64:.14,67:.51},value={...settings,voice:1,concert:true}
  reference.apply(value);player.apply(value)
  reference.scheduleFrom(events,0,null,held);player.scheduleFrom(transfer,0,null,held)
  identical(reference,player,8192)
  player.watch(true)
  identical(reference,player,4096)
  player.watch(false)
  const live=[[0,KEY,76,0],[.01,HIT,76,blows[80]],[.015,PEDAL,67,0],[.04,UP,76,0]]
  reference.send(live,'midi');player.send(live,'midi')
  identical(reference,player,6144)
  for(const active of [false,true]){
    const start=.31534,control={...value,mechanical:active?.32:0}
    reference.clear();player.clear()
    reference.apply(control);player.apply(control)
    reference.scheduleFrom(events,0,null,held);player.scheduleFrom(transfer,0,null,held)
    identical(reference,player,16384)
    const state=preroll(clone(),{rate,lune,events:transfer,held,start,value:control})
    assert.equal(state.active,active)
    assert.equal(!!state.memory,active)
    assert.ok(state.luneMemory.byteLength<player.lune.w.memory.buffer.byteLength)
    // Dedicated jobs must meet on the very same sample even if one only
    // solves the plate and the other only the musical signal.
    const musical=preroll(preparedEngine({lune,part:'piano'},rate),{
      rate,lune,events:transfer,held,start,value})
    assert.equal(musical.clock,state.clock)
    assert.equal(musical.index,state.index)
    assert.deepEqual(musical.keys,state.keys)
    assert.ok(Buffer.from(musical.luneMemory).equals(Buffer.from(state.luneMemory)))
    if(active){
      const motion=preroll(preparedEngine({module,image,part:'mechanism'},rate),{
        rate,part:'mechanism',events:transfer,held,start,value:control})
      assert.equal(motion.clock,state.clock)
      assert.equal(motion.index,state.index)
      // The combined engine writes the final mixed audio over the two
      // output scratch arrays. Everything else must be byte-identical.
      const direct=Buffer.from(state.memory)
      const separate=Buffer.from(new Uint8Array(motion.memory))
      for(const ch of [0,1]){
        const first=d.output(ch)
        separate.set(direct.subarray(first,first+128*4),first)
      }
      assert.ok(separate.equals(direct))
      const one=clone(),two=clone()
      one.apply(control);two.apply(control)
      one.scheduleFrom(events,start,state,held)
      two.scheduleFrom(transfer,start,{...musical,active:true,memory:motion.memory},held)
      identical(one,two,8192)
    }
    const received=structuredClone(state,{transfer:[state.memory,state.luneMemory].filter(Boolean)})
    const a=clone(),b=clone()
    a.apply(control);b.apply(control)
    a.scheduleFrom(events,start,received,held)
    // The visual observer can be enabled while a seek is in flight.
    b.watch(!active)
    b.scheduleFrom(transfer,start,received,held)
    assert.ok(a.prepared&&b.prepared)
    a.apply(control);b.apply(control)
    identical(a,b,8192)
    if(active){
      b.watch(false)
      assert.ok(b.active,'hiding the plate must preserve mechanical sound')
      identical(a,b,4096)
    }
    for(const bad of [{rate:rate+1},{luneMemory:new ArrayBuffer(16)},{active:true,memory:null},{active:undefined}]){
      b.scheduleFrom(transfer,start,{...received,...bad},held)
      assert.equal(b.prepared,false)
      assert.equal(b.clock,Math.round(start*rate))
    }
  }
}
console.log({frames,events:events.length,rates:[44100,48000,96000]})
