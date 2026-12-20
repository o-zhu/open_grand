// Drive the public player through its compatibility callback. Only the
// browser shell is replaced. The worker, WASM and MIDI parser are real.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Worker,isMainThread,parentPort} from 'node:worker_threads'
import {writeMidi} from 'midi-file'
import {readMidi} from '../src/score/midi.mjs'
import {Engine} from '../src/audio/engine.mjs'
import {scale,blows} from '../src/audio/scale.mjs'
import {concertPreset,plan,KEY,HIT,UP,PEDAL} from '../src/audio/sequence.mjs'
import {offline} from '../src/audio/offline.mjs'
import {prepareSeek} from '../src/audio/seek.mjs'

if(!isMainThread){
  globalThis.self={postMessage:(...args)=>parentPort.postMessage(...args)}
  await import('../src/audio/export.mjs')
  parentPort.on('message',data=>self.onmessage({data}))
}else await test()

async function test(){
  const rate=48000,block=1024,reads=[],errors=[],dataset={}
  const bytes=readFileSync(new URL('../src/audio/mechanism.wasm',import.meta.url))
  const module=new WebAssembly.Module(bytes)
  const parts={'./mechanism.wasm':bytes,'./lune.wasm':readFileSync('src/audio/lune.wasm'),
    './lune.bin':readFileSync('src/audio/lune.bin')}
  const lune={code:new WebAssembly.Module(parts['./lune.wasm']),parameters:parts['./lune.bin'],blows}
  let context,processor,level,onPrepared
  const seeks=[]
  Object.defineProperty(globalThis,'navigator',{value:{hardwareConcurrency:8},configurable:true})
  globalThis.document={body:{dataset}}
  globalThis.fetch=async path=>{
    reads.push(path)
    assert(Object.hasOwn(parts,path))
    return new Response(parts[path])
  }
  globalThis.Worker=class extends Worker{
    constructor(path){
      assert.equal(path,'./export.js')
      super(new URL(import.meta.url))
      this.on('message',data=>{
        this.onmessage({data})
        if(data.luneMemory)onPrepared?.()
      })
    }
    postMessage(data,...rest){
      if(data.seek)seeks.push(data.start)
      super.postMessage(data,...rest)
    }
  }
  globalThis.AudioContext=class{
    constructor(){context=this;this.currentTime=0;this.sampleRate=rate;this.state='running'}
    createGain(){
      level={setTargetAtTime(value){this.value=value}}
      return {gain:level,connect(){}}
    }
    createScriptProcessor(){return processor={connect(){}}}
  }
  const audio=await import('../src/audio/player.mjs')
  audio.onAudioError(e=>errors.push(e))
  await audio.unlock()
  audio.watchBoard(true)
  assert.equal(level.value,1)
  const event=(type,deltaTime,fields={})=>({type,deltaTime,channel:0,...fields})
  const file=writeMidi({header:{format:0,ticksPerBeat:480},tracks:[[
    event('noteOn',0,{noteNumber:52,velocity:77}),
    event('controller',80,{controllerType:64,value:127}),
    event('noteOff',120,{noteNumber:52,velocity:0}),
    event('noteOn',40,{noteNumber:67,velocity:82}),
    event('noteOff',240,{noteNumber:67,velocity:0}),
    event('controller',120,{controllerType:64,value:0}),event('endOfTrack',0)
  ]]})
  const imported=plan(readMidi(file,'Pedal study'))
  // A featured performance ID must render just like imported music.
  const stock={...imported,performanceID:'pires'},held={64:concertPreset.sustain}
  const value={...concertPreset}
  const ref=new Engine(module,scale,rate,undefined,lune)
  function tick(compare=false){
    const l=new Float32Array(block),r=new Float32Array(block)
    processor.onaudioprocess({outputBuffer:{getChannelData:c=>c?r:l,duration:block/rate}})
    context.currentTime+=block/rate
    if(compare){
      const a=new Float32Array(block),b=new Float32Array(block)
      ref.render(a,b)
      assert(l.some(v=>Math.abs(v)>1e-5))
      assert.deepEqual(l,a)
      assert.deepEqual(r,b)
    }
    return l
  }
  await audio.go(stock,0,held)
  // Some outputs report the right latency, then momentarily lose both
  // the delay and the timestamp before the first note reaches the device.
  context.outputLatency=.168
  context.getOutputTimestamp=()=>({contextTime:0,performanceTime:12})
  const pickup=audio.motionTime(0)
  context.outputLatency=0
  context.getOutputTimestamp=()=>({contextTime:0,performanceTime:0})
  assert.equal(audio.motionTime(0),pickup)
  assert.equal(audio.position(),0)
  delete context.outputLatency
  delete context.getOutputTimestamp
  ref.apply(value)
  ref.scheduleFrom(stock.events,0,null,held)
  tick(true)
  assert(audio.boardEnergy().some(x=>x>0))
  const gesture=[[0,PEDAL,64,.6],[0,KEY,63,0],[.003,HIT,63,blows[72]],[.018,UP,63,0]]
  audio.live(gesture);ref.send(gesture)
  tick(true)
  audio.adjust({voice:.4});ref.apply({...value,voice:.4},true)
  tick(true)
  assert.equal(audio.position(),context.currentTime)
  audio.stop()
  const paused=audio.position()
  tick()
  assert(tick().every(x=>x===0))
  assert.equal(audio.position(),paused)
  audio.adjust({voice:0})

  const start=.295,seek={module,scale,lune,watching:true,rate,events:imported.events,start,value,held}
  await Promise.all([audio.go(imported,.12,held),audio.go(imported,start,held)])
  assert.equal(dataset.seekMode,'prepared')
  ref.clear()
  ref.scheduleFrom(imported.events,start,prepareSeek(seek),held)
  ref.apply(value)
  tick(true)
  // The pause optimization can consume exactly one prepared state. Keep
  // the same samples as a fresh seek and ignore work for an obsolete cue.
  async function cue(){
    audio.stop()
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('No pause state')),5000)
      onPrepared=()=>{clearTimeout(timer);onPrepared=null;resolve()}
      audio.cueResume(imported,start,held)
    })
    return seeks.length
  }
  const before=await cue()
  await audio.go(imported,start,held)
  assert.equal(seeks.length,before)
  assert.equal(dataset.seekMode,'prepared')
  ref.clear()
  ref.scheduleFrom(imported.events,start,prepareSeek(seek),held)
  ref.apply(value)
  tick(true)
  for(const change of ['position','song','pedals','setting','visibility','live','watch']){
    const count=await cue()
    if(change==='setting'){audio.adjust({voice:.4});audio.adjust({voice:0})}
    if(change==='visibility'){audio.showVisuals(false);audio.showVisuals(true)}
    if(change==='live')audio.live(gesture)
    if(change==='watch'){audio.watchBoard(false);audio.watchBoard(true)}
    await audio.go(change==='song'?stock:imported,change==='position'?.19:start,change==='pedals'?{...held,66:1}:held)
    assert.equal(seeks.length,count+1,change)
    assert.equal(dataset.seekMode,'prepared')
  }
  const pending=audio.go(imported,.18,held)
  audio.live(gesture)
  await pending
  assert.equal(dataset.seekMode,'direct')
  assert(tick().some(x=>Math.abs(x)>.001))
  const end=audio.go(imported,imported.duration,held)
  audio.stop(true)
  await end
  tick()
  audio.live(gesture)
  assert(tick().some(x=>Math.abs(x)>.001))
  assert.equal(audio.position(),imported.duration,'live notes must not resume a cancelled seek')

  const progress=[]
  audio.adjust({gain:0})
  const saved=await audio.bounce(stock,x=>progress.push(x),new AbortController().signal,held)
  assert.equal(saved.type,'audio/wav')
  assert.equal(progress[0],0)
  assert.equal(progress.at(-1),1)
  assert(progress.every((v,i)=>!i||v>=progress[i-1]))
  const direct=offline({...seek,duration:stock.duration+5})
  assert(Buffer.from(await saved.arrayBuffer()).equals(Buffer.from(direct.buffer)))
  const cancel=new AbortController()
  await assert.rejects(audio.bounce(imported,x=>{if(x)cancel.abort()},cancel.signal),{name:'AbortError'})
  assert.deepEqual(reads,Object.keys(parts))
  audio.adjust({gain:value.gain})
  await audio.go(stock,0,held)
  assert.equal(dataset.lune,'physical')
  assert.deepEqual(errors,[])
  assert(tick().some(x=>Math.abs(x)>.001))
  audio.stop()
  console.log('Lune Physical score, live input, pedals, pause, seek, cancellation and WAV passed.')
}
