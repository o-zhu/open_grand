import {loadBank} from './lune-assets.mjs'
import {masterID,prepareConcert,exportConcert} from './lune-concert.mjs'
import {LuneSampler} from './lune-sampler.mjs'
import {midiBank,MidiSampler} from './lune-response.mjs'
import {withFlac} from './flac-client.mjs'
import {renderPiano} from './lune-export.mjs'
import {scale} from './scale.mjs'
import {settings,concertPreset,PEDAL} from './sequence.mjs'
import {voicing} from './voicing.mjs'
import {laboratory} from './analysis.mjs'
import fit from './model.json' with {type:'json'}
import {Engine} from './engine.mjs'
import {PlateCapture} from './plate-capture.mjs'
const energy=new Float32Array(40)
let inspect=false
let module,probe
export const primed=(async()=>{
  const r=await fetch('./physical.wasm')
  if(!r.ok)throw new Error('Acoustic model unavailable. Reload the page to retry.')
  module=await WebAssembly.compile(await r.arrayBuffer())
  probe=laboratory(module)
  probe.shiftStop(value.concert)
  probe.voicing(value.voice)
})()
primed.catch(()=>{})
export function contact(...args){return probe?.(...args)??null}
export function contactSpeed(...args){return probe?.bySpeed(...args)??null}
export function watchBoard(enabled){
  inspect=enabled
  energy.fill(0)
  post({type:'inspect',value:enabled})
}
export function boardEnergy(){return energy}
let observer=null,capture,serial=0
export function watchVibrations(fn){
  observer=fn
  post({type:'watchPlate',plate:fn?++serial:0})
}
// Translate the render clock to the sound reaching the output device.
// Some browsers report the render head itself as the output timestamp,
// even with wireless latency. Keep the reported device delay in that case.
export function heardTime(){
  const current=now()
  if(!context)return current
  const latency=context.outputLatency||context.baseLatency||0
  const stamp=context.getOutputTimestamp?.()
  if(stamp?.contextTime>0&&stamp.performanceTime>0&&context.state==='running'){
    const age=(performance.now()-stamp.performanceTime)/1000
    const output=stamp.contextTime+age
    if(age>=-.01&&age<.1&&current-output>=latency-.012&&current-output<1)
      return Math.min(current,output)
  }
  return current-latency
}
function observed(data){
  try{
    if(observer&&serial===data.id)observer(data)
  }finally{
    if(capture)capture.recycle(data.samples)
    else node.port.postMessage({type:'recycle',samples:data.samples},[data.samples.buffer])
  }
}
export const courseInfo=m=>voicing(scale[m-21],fit)
const value={...concertPreset,lune:true}
let monitoring=false
const modelLevel=()=>value.lune&&!monitoring&&!value.mechanical?0:1
function modelControls(){
  post({type:'settings',value:monitoring?{...value,lune:false}:value})
  if(bus)bus.gain.setTargetAtTime(modelLevel(),now(),.008)
}
function monitor(on){
  if(on===monitoring)return
  monitoring=on
  modelControls()
}
let compatibilityStart=0
let context,node,bus,ready,engine,start,version=0,pausedAt=0,playing=false
let fail=()=>{}
export function onAudioError(f){fail=f}
export const now=()=>context?.currentTime??performance.now()/1000
function scoreClock(){
  // Never run a stroke backwards if a latency estimate jitters.
  const cursor=start.pos+heardTime()-start.context
  return start.last=Math.max(start.last??-Infinity,cursor)
}
export const position=()=>playing&&start?Math.max(pausedAt,scoreClock()):pausedAt
export function motionTime(lead){
  // A score can have a hammer impact exactly at zero. Its key must stay
  // at rest while loading, then travel through the negative-time pickup.
  if(!playing)return pausedAt
  if(!start)return pausedAt||-Infinity
  const t=scoreClock()+lead
  return pausedAt?Math.max(pausedAt,t):t
}
function post(data){
  if(!node)return
  if(data.type==='play'||data.type==='stop'){
    data.plate=observer?++serial:0
    observer?.(null,data.type)
  }
  if(!engine){node.port.postMessage(data,data.state?[data.state.memory]:[]);return}
  if(data.type==='play'){
    compatibilityStart=data.when||0
    engine.scheduleFrom(data.events,data.start,data.state,data.held)
    if(data.state)engine.apply(data.value)
    start={pos:engine.clock/context.sampleRate,context:now()}
  }
  if(data.type==='stop'){compatibilityStart=0;engine.clear(true);energy.fill(0)}
  if(data.plate!==undefined)capture.set(data.plate)
  if(data.type==='live')engine.send(data.events)
  if(data.type==='settings')engine.apply(data.value,true)
}
async function setup(){
  await primed
  bus=context.createGain()
  bus.gain.value=modelLevel()
  bus.connect(context.destination)
  if(context.audioWorklet&&globalThis.AudioWorkletNode){
    try{
      await context.audioWorklet.addModule('./worklet.js')
      node=new AudioWorkletNode(context,'concert-grand',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2],processorOptions:{module,scale}})
      await new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(new Error('Worklet initialization timed out')),5000)
        node.onprocessorerror=()=>{clearTimeout(timer);reject(new Error('Could not initialize sound'))}
        node.port.onmessage=({data})=>{
          if(data.type==='ready'){clearTimeout(timer);resolve()}
          if(data.type==='board'&&inspect)energy.set(data.energy)
          if(data.type==='plate')observed(data)
          if(data.type==='anchor'&&data.id===version)start=data
        }
      })
      node.onprocessorerror=()=>fail('The audio thread stopped. Reload to restart the piano.')
    }catch(err){
      node?.disconnect();node=null
    }
  }
  if(!node){
    engine=new Engine(module,scale,context.sampleRate)
    capture=new PlateCapture(engine.synth.d,context.sampleRate,observed,1)
    node=context.createScriptProcessor(1024,0,2)
    node.onaudioprocess=({outputBuffer:b,playbackTime})=>{
      const skip=Math.max(0,Math.round((compatibilityStart-(playbackTime||now()))*context.sampleRate))
      if(skip>=b.length)return
      compatibilityStart=0
      engine.render(b.getChannelData(0),b.getChannelData(1),skip,b.getChannelData(0).length-skip)
      if(inspect)engine.energy(energy)
      if(capture.id)capture.read((playbackTime||now())+b.duration,true)
    }
  }
  node.connect(bus)
  post({type:'inspect',value:inspect})
  if(observer)post({type:'watchPlate',plate:serial})
  post({type:'settings',value})
  const events=Object.entries(stops).filter(([,v])=>v).map(([k,v])=>[0,PEDAL,+k,v])
  if(events.length)post({type:'live',events})
  document.body.dataset.audio=engine?'compatibility':'worklet'
}
export async function unlock(){
  if(!context)context=new AudioContext({latencyHint:'interactive',sampleRate:48000})
  if(context.state!=='running')await context.resume()
  if(!ready)ready=setup()
  await ready
}
export function adjust(updates){
  const previousVoice=value.voice,previousLune=value.lune
  Object.assign(value,updates)
  const switched=value.lune!==previousLune
  if(switched){
    // Invalidate an outstanding live sample request even with no score.
    if(!playing)stop()
    document.body.dataset.lune=value.lune?'keyboard':'physical'
  }
  probe?.shiftStop(value.concert)
  probe?.voicing(value.voice)
  modelControls()
  sampler?.adjust(value)
  for(const input of Object.values(inputs))input.sampler?.adjust(value)
  render?.adjust(value)
  if(playing&&(switched||value.lune&&(masterID(current,value,stops)!==mode||previousVoice!==value.voice))){
    go(current,position(),stops)
  }
}
let sampler,render,current,mode,seek,bank,stops={64:concertPreset.sustain}
// Each source owns its voices and any events waiting for the shared MP3s.
// An Original Note Off still belongs to Original after a touch change.
const inputs={keys:{},midi:{},original:{}}
export function warmBank(){
  // A failed speculative load is retried on demand.
  loadBank().then(b=>{bank=b}).catch(()=>{})
}
async function instrument(){
  bank=await loadBank()
  if(!sampler){
    sampler=new LuneSampler(context,context.destination,bank)
    sampler.adjust(value)
    attach(inputs.keys)
  }
  return sampler
}
function midiOutput(){
  if(!engine){
    const output=new AudioWorkletNode(context,'midi-output',{outputChannelCount:[2],channelCount:2,channelCountMode:'explicit'})
    output.onprocessorerror=node.onprocessorerror
    output.connect(context.destination)
    return output
  }
  // Compatibility path. Keep ordinary levels linear and round off peaks.
  const output=context.createGain(),guard=context.createWaveShaper()
  output.gain.value=.125
  guard.curve=Float32Array.from({length:32769},(_,i)=>{
    const x=(i-16384)/2048,over=Math.abs(x)-.90
    return over<=0?x:Math.sign(x)*(.90+over/Math.hypot(1,over/.085))
  })
  output.connect(guard).connect(context.destination)
  return output
}
function attach(input){
  if(input.sampler)return
  if(input===inputs.midi){
    const voiced=midiBank(context,bank)
    input.sampler=new MidiSampler(context,midiOutput(),voiced)
  }else input.sampler=new LuneSampler(context,context.destination,bank)
  input.sampler.adjust(value)
}
export function prepareKeyboard(source){
  const input=inputs[source]
  if(!value.lune||input.preparing)return
  const prepare=()=>{
    if(input!==inputs[source]||!value.lune)return
    attach(input)
    input.sampler.prepareRoom?.()
  }
  // A completed background load is usable on this very first key.
  if(bank){prepare();return}
  input.preparing=instrument().then(prepare)
    .catch(()=>{if(input===inputs[source])fail('Lune II unavailable. Using the physical model for MIDI.')})
    .finally(()=>{input.preparing=null})
}
// A Note On and its Note Off must never wait on the same download and
// then fire together. The running physics engine can sound the first
// phrase immediately. Change back only at a new, unpedalled attack.
export function midiStrike(clear,source){
  if(!value.lune)return
  prepareKeyboard(source)
  if(playing)return
  if(!inputs[source].sampler)monitor(true)
  else if(clear)monitor(false)
}
export function endMidi(){
  monitor(false)
  // Discard pending controller loads without interrupting a score or other keys.
  const guard=inputs.midi.sampler?.destination
  for(const source of ['midi','original']){
    const input=inputs[source]
    input.pending=null
    input.sampler?.stop()
    inputs[source]={}
  }
  if(guard)setTimeout(()=>guard.disconnect(),65)
}
let loadingTimer
export function loadingScore(active){
  clearTimeout(loadingTimer)
  const status=document.getElementById?.('preparing')
  if(status)status.hidden=true
  if(!active){delete document.body.dataset.seeking;return}
  document.body.dataset.seeking='true'
  if(status)loadingTimer=setTimeout(()=>{
    status.textContent=value.lune&&!mode?'Loading the piano…':'Preparing playback…'
    status.hidden=false
  },450)
}
function silence(keepKeys=false){
  monitor(false)
  if(!keepKeys)for(const input of Object.values(inputs)){
    input.pending=null
    input.sampler?.stop()
  }
  seek?.abort()
  seek=null
  sampler?.stop()
  render?.stop()
  render=null
}
// A seek can be superseded while an independent export is running. Each
// job owns its worker so cancellation also stops the synchronous WASM solve.
function physicalJob(job,signal,progress){
  signal.throwIfAborted()
  let worker,timer,abort
  return new Promise((resolve,reject)=>{
    abort=()=>reject(signal.reason)
    signal.addEventListener('abort',abort,{once:true})
    function run(){
      try{
        worker=job.flac?new Worker('./flac.js',{type:'module'}):new Worker('./export.js',{type:'module'})
        worker.onmessage=({data})=>{
          if(data.error)reject(Error(data.error))
          else if(data.done!==undefined)progress(data.done)
          else resolve(data)
        }
        worker.onerror=event=>{
          event.preventDefault()
          reject(Error(event.message||'Could not load the acoustic model worker.'))
        }
        worker.onmessageerror=()=>reject(Error('Could not read the acoustic model result.'))
        worker.postMessage({...job,module,scale})
      }catch(error){reject(error)}
    }
    // Skip intermediate targets during a drag before cloning the score.
    if(job.seek)timer=setTimeout(run,45)
    else run()
  }).finally(()=>{
    clearTimeout(timer)
    worker?.terminate()
    signal.removeEventListener('abort',abort)
  })
}
export async function go(song,t,held={},interactive=false,keepKeys=false){
  const ticket=++version
  silence(keepKeys)
  post({type:'stop'})
  current=song;stops={...held};mode=!value.lune||interactive?null:masterID(song,value,held)
  pausedAt=t;start=null;playing=true
  loadingScore(true)
  delete document.body.dataset.seekMode
  try{
    if(!value.lune){
      let state=null
      if(t>0&&!interactive){
        seek=new AbortController()
        // If workers are unavailable, scheduleFrom can still reconstruct
        // the held notes and pedals directly at the requested position.
        state=await physicalJob({seek:true,rate:context.sampleRate,events:song.events,start:t,value,held:stops},
          seek.signal).catch(()=>null)
        if(ticket!==version)return
        seek=null
      }
      document.body.dataset.seekMode=state?'prepared':'direct'
      document.body.dataset.lune='physical'
      // The worklet's anchor, or the compatibility callback above, supplies
      // the actual sample clock. No streaming or decoding in this branch.
      post({type:'play',id:ticket,start:t,events:song.events,state,value,held:stops})
      return
    }
    const concert=mode?await prepareConcert(context,mode,t):null
    if(!concert)await instrument()
    if(ticket!==version)return
    // Leave enough time for a zero-time hammer to travel to the string.
    const pickup=t===0?-(song.strokes?.[0]?.start||0):0
    const epoch=()=>now()+Math.max(.024,pickup)
    let when
    if(concert){
      when=epoch()
      render=concert.start(when,value,()=>{
        if(ticket===version)go(song,position(),stops,true)
      })
    }else when=sampler.go(song,t,epoch,held)
    // The mechanical model keeps driving the action and soundboard displays.
    // Synchronize the visible score to the actual sound's start time.
    post({type:'play',id:-1,start:t,when,events:song.events})
    start={pos:t,context:when}
    document.body.dataset.lune=mode||'keyboard'
  }catch(error){
    if(ticket!==version)return
    // A missing stream or a browser without FLAC can always play the MIDI.
    if(mode)return go(song,t,held,true)
    stop();fail(error)
  }finally{
    if(ticket===version)loadingScore(false)
  }
}
export function stop(tail=false){
  pausedAt=position()
  playing=false;start=null;version++
  loadingScore(false)
  // Dragging the playhead to the end can finish the score before the seek
  // returns. There is no tail to preserve in that case.
  if(!tail||seek){silence();energy.fill(0);post({type:'stop'})}
}
export function live(events,source='keys'){
  // A key arriving while a seek is pending takes precedence over pre-roll.
  // Install the new score first so the gesture survives the reset.
  if(seek&&events.some(e=>e[1]!==PEDAL))go(current,pausedAt,stops,true)
  post({type:'live',events})
  let changed=false
  for(const [,type,key,v] of events){
    if(type===PEDAL&&v!==(stops[key]||0)){stops[key]=v;changed=true}
  }
  if(!context||!value.lune)return
  if(playing&&changed)go(current,position(),stops,false,true)
  // Pedals still operate the whole piano. Notes never cross input paths.
  if(events.every(e=>e[1]===PEDAL)){
    for(const input of Object.values(inputs)){
      if(input.sampler?.output||input.pending)playKeys(input,events)
    }
    return
  }
  if(monitoring){
    if(source!=='keys')return
    monitor(false)
  }
  playKeys(inputs[source],events)
}
function playKeys(input,events){
  const initial=()=>Object.entries(stops).map(([k,v])=>[0,PEDAL,+k,v])
  if(input.sampler&&!input.pending){
    if(!input.sampler.output)input.sampler.live(initial())
    input.sampler.live(events);return
  }
  // During accompaniment the model is already following the score.
  // Preserve event spacing if its live samples are still being decoded.
  if(!input.pending){
    const pending=input.pending={origin:now(),events:initial()}
    instrument().then(()=>{
      if(input.pending!==pending)return
      attach(input)
      input.pending=null
      input.sampler.live(pending.events)
    }).catch(error=>{
      if(input.pending===pending){input.pending=null;fail(error)}
    })
  }
  const offset=now()-input.pending.origin
  for(const [t,...rest] of events)input.pending.events.push([t+offset,...rest])
}
export async function bounce(song,progress,signal,held={},flac=false){
  const options={...value,gain:settings.gain}
  held={...held}
  await primed
  signal.throwIfAborted()
  if(!options.lune){
    progress(0)
    return physicalJob({flac,events:song.events,duration:song.duration,value:options,held},signal,progress)
  }
  const id=masterID(song,options,held)
  if(id&&flac)return withFlac(signal,stream=>exportConcert(id,options,progress,signal,stream))
  if(id)return exportConcert(id,options,progress,signal)
  const bank=await loadBank()
  const render=stream=>renderPiano(song,held,options,bank,progress,signal,stream)
  return flac?withFlac(signal,render):render()
}
