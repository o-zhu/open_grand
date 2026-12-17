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
  const bytes=readFileSync(new URL('../src/audio/physical.wasm',import.meta.url))
  const module=new WebAssembly.Module(bytes)
  let context,processor,level
  globalThis.document={body:{dataset}}
  globalThis.fetch=async path=>{
    assert.equal(path,'./physical.wasm')
    return new Response(bytes)
  }
  globalThis.luneRead=async name=>{reads.push(name);throw Error('No recordings installed')}
  globalThis.Worker=class extends Worker{
    constructor(path){
      assert.equal(path,'./export.js')
      super(new URL(import.meta.url))
      this.on('message',data=>this.onmessage({data}))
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
  assert.equal(level.value,0,'Lune II is the default, with action noise off')
  audio.adjust({lune:false})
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
  // A score ID that would pick a concert master at these exact settings.
  const stock={...imported,performanceID:'pires'},held={64:concertPreset.sustain}
  const value={...concertPreset,lune:false}
  const ref=new Engine(module,scale,rate)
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

  const start=.295,seek={module,scale,rate,events:imported.events,start,value,held}
  await Promise.all([audio.go(imported,.12,held),audio.go(imported,start,held)])
  assert.equal(dataset.seekMode,'prepared')
  ref.clear()
  ref.scheduleFrom(imported.events,start,prepareSeek(seek),held)
  ref.apply(value)
  tick(true)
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
  const direct=offline({...seek,duration:stock.duration+2})
  assert(Buffer.from(await saved.arrayBuffer()).equals(Buffer.from(direct.buffer)))
  const cancel=new AbortController()
  await assert.rejects(audio.bounce(imported,x=>{if(x)cancel.abort()},cancel.signal),{name:'AbortError'})
  assert.deepEqual(reads,[])

  // A late concert load failure after switching back must not start a sampler.
  audio.adjust({gain:value.gain})
  await audio.go(stock,0,held)
  audio.adjust({lune:true,studio:true})
  assert.equal(level.value,0)
  assert.deepEqual(reads,['recital-pires-0.bin'])
  audio.adjust({lune:false})
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(dataset.lune,'physical')
  assert.equal(reads.length,1)
  assert.deepEqual(errors,[])
  assert(tick().some(x=>Math.abs(x)>.001))
  audio.stop()
  console.log('Physical score, live input, pedals, pause, seek, engine switch and WAV passed.')
}
