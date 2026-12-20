// Exercise the real worklet and display worker without any audio device.
// A controllable message queue also lets us suspend the worker mid-note.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Engine} from '../src/audio/engine.mjs'
import {mechanismImage} from '../src/audio/image.mjs'
import {scale,blows} from '../src/audio/scale.mjs'
import {preparedEngine} from '../src/audio/transport.mjs'
import {preroll} from '../src/audio/seek.mjs'
import {concertPreset,KEY,HIT,UP,PEDAL} from '../src/audio/sequence.mjs'

const queue=[]
function channel(){
  const a={},b={}
  for(const [source,target] of [[a,b],[b,a]]){
    source.postMessage=(value,transfer=[])=>{
      const data=structuredClone(value,{transfer})
      queue.push(()=>{if(!source.closed&&!target.closed)target.onmessage({data})})
    }
    source.close=()=>{source.closed=true}
  }
  return [a,b]
}
const drain=()=>{while(queue.length)queue.shift()()}
const rate=48000
globalThis.sampleRate=rate
globalThis.currentTime=0
globalThis.self={}
globalThis.AudioWorkletProcessor=class{
  constructor(){
    const [port,client]=channel()
    this.port=port;this.client=client
    this.field=[];this.bars=[]
    client.onmessage=({data})=>{
      if(data.type==='plate'){
        const {time,count,id,first,modes,samples,remote}=data
        this.field.push({time,count,id,first,values:samples.slice(0,modes*count)})
        client.postMessage({type:'recycle',remote,samples},[samples.buffer])
      }
      if(data.type==='board')this.bars.push(data.energy)
      if(data.type==='fallback')this.fallback=true
      if(data.type==='idle')this.idle=data.id
      if(data.type==='anchor')this.anchor=data
    }
  }
}
let Piano
globalThis.registerProcessor=(_,c)=>{Piano=c}
await import('../src/audio/worklet.mjs')
await import('../src/audio/display-worker.mjs')
const load=f=>readFileSync('src/audio/'+f)
const module=new WebAssembly.Module(load('mechanism.wasm'))
const lune={code:new WebAssembly.Module(load('lune.wasm')),parameters:load('lune.bin'),blows}
const image=mechanismImage(module,new Engine(module,scale,rate).synth.d,rate)
const processorOptions={module,lune,image}
const reference=new Piano({processorOptions}),split=new Piano({processorOptions}),plain=new Piano({processorOptions})
const [out,worker]=channel()
self.onmessage({data:{module,image,rate,port:worker}})
split.port.onmessage({data:{type:'display',port:out}})
function send(data){
  for(const p of [reference,split])p.client.postMessage(data)
  if(!['watchPlate','inspect'].includes(data.type))plain.client.postMessage({...data,plate:0})
  drain()
}
const output=()=>[new Float32Array(128),new Float32Array(128)]
const value=concertPreset,held={64:value.sustain}
const events=[]
for(let n=0;n<48;n++){
  const t=n*.02791,m=38+n%31
  events.push([t,KEY,m,0],[t+.015,HIT,m,3.2],[t+.142,UP,m,0])
}
events.sort((a,b)=>a[0]-b[0])
const start=.32
const state=preroll(preparedEngine(processorOptions,rate),{watching:true,lune,rate,value,start,events,held})
send({type:'settings',value})
send({type:'watchPlate',plate:1})
send({type:'play',plate:1,start,events,state,value,held})
const block=(count,plainReference=false)=>{
  for(let n=0;n<count;n++){
    const [a,b,c]=[output(),output(),output()]
    reference.process([],[a]);split.process([],[b]);plain.process([],[c])
    drain()
    assert.deepEqual(b,plainReference?c:a)
    globalThis.currentTime+=128/rate
  }
}
block(40)
send({type:'live',events:[[0,KEY,83,0],[.023,HIT,83,3.4,.026,.041,.4],[.074,UP,83,0]],source:'midi'})
send({type:'live',events:[[0,PEDAL,67,1],[.1,PEDAL,67,0]]})
block(48)
assert.equal(split.engine.synth.d,split.link)
assert(!split.fallback)
assert(split.field.length>20)
// Arming action sound during an observation must not replay a strike.
// Sound follows the ordinary piano, the field keeps its existing history.
send({type:'settings',value:{...value,mechanical:.31}})
block(32,true)
send({type:'settings',value})
block(24)
assert.deepEqual(split.field,reference.field)
send({type:'watchPlate',plate:0})
send({type:'inspect',value:true})
block(55)
assert(split.bars.length>=4)
assert.deepEqual(split.bars,reference.bars)
worker.onmessage=()=>{}
block(90)
assert(split.fallback)
assert.equal(split.engine.synth.d,split.native)
assert(split.bars.at(-1).some(x=>x>0))
send({type:'standby',id:17})
block(2)
assert.equal(split.idle,undefined)
send({type:'stop',plate:0})
block(5)
assert.equal(split.idle,17)
console.log('Plate commands, controls, worker stall, live sound and idle acknowledgement passed')

// A paused performance must resume from the next undelivered sample.
// Compare with an uninterrupted instrument after each 7 ms transition.
function comparePause(sound,remote){
  const piano=new Piano({processorOptions}),continuous=new Piano({processorOptions})
  if(remote){
    const [port,worker]=channel()
    self.onmessage({data:{module,image,rate,port:worker}})
    piano.port.onmessage({data:{type:'display',port}})
  }
  const options={...value,mechanical:sound}
  for(const p of [piano,continuous]){
    p.client.postMessage({type:'settings',value:options})
    p.client.postMessage({type:'watchPlate',plate:1})
    p.client.postMessage({type:'play',plate:1,start,events,state,value:options,held})
  }
  drain()
  function render(compare=true){
    const a=output(),b=output()
    piano.process([],[a])
    continuous.process([],[b])
    drain()
    if(compare)assert.deepEqual(a,b)
    globalThis.currentTime+=128/rate
    return a
  }
  for(let k=0;k<29;k++)render()
  for(const blocks of [0,1,2,3,55]){
    piano.client.postMessage({type:'stop',plate:0,retain:true})
    drain()
    for(let n=0;n<blocks;n++){
      if(n<3)render(false)
      else{
        const a=output()
        piano.process([],[a]);drain()
        assert.deepEqual(a,output())
        globalThis.currentTime+=128/rate
      }
    }
    const pos=continuous.engine.clock
    assert.equal(piano.engine.clock,pos)
    piano.client.postMessage({type:'play',resume:true,plate:2,id:blocks})
    drain()
    assert.equal(piano.anchor.pos,pos/rate)
    assert(piano.anchor.resumed)
    for(let n=0;n<25;n++)render(n>=3)
  }
  // A cancelled resume cannot make a parked piano ring a second time.
  piano.client.postMessage({type:'stop',plate:0,retain:true});drain()
  for(let n=0;n<8;n++){piano.process([],[output()]);drain()}
  piano.client.postMessage({type:'stop',plate:0});drain()
  const test=output()
  piano.process([],[test]);drain()
  assert.deepEqual(test,output())
  assert.equal(piano.engine.clock,0)
  assert(!piano.fallback)
}
comparePause(0,false)
comparePause(.31,false)
comparePause(0,true)
console.log('Retained score, action, remote observation, fast reversal and silent cancellation passed')
