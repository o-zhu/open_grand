import {loadBank} from './lune-assets.mjs'
import {masterID,prepareConcert,exportConcert} from './lune-concert.mjs'
import {LuneSampler} from './lune-sampler.mjs'
import {withFlac} from './flac-client.mjs'
import {wav,normalGain,stereoPeak} from './wave.mjs'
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
export const heardTime=()=>now()-(context?.outputLatency||context?.baseLatency||0)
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
let context,node,bus,ready,engine,start,version=0,pausedAt=0,playing=false
let fail=()=>{}
export function onAudioError(f){fail=f}
export const now=()=>context?.currentTime??performance.now()/1000
export const position=()=>playing&&start?Math.max(pausedAt,start.pos+now()-start.context-(context.outputLatency||context.baseLatency||0)):pausedAt
function post(data){
  if(!node)return
  if(data.type==='play'||data.type==='stop'){
    data.plate=observer?++serial:0
    observer?.(null,data.type)
  }
  if(!engine){node.port.postMessage(data,data.state?[data.state.memory]:[]);return}
  if(data.type==='play'){
    engine.scheduleFrom(data.events,data.start,data.state,data.held)
    if(data.state)engine.apply(data.value)
    start={pos:engine.clock/context.sampleRate,context:now()}
  }
  if(data.type==='stop'){engine.clear(true);energy.fill(0)}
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
      engine.render(b.getChannelData(0),b.getChannelData(1))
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
  keyboard?.adjust(value)
  render?.adjust(value)
  if(playing&&(switched||value.lune&&(masterID(current,value,stops)!==mode||previousVoice!==value.voice))){
    go(current,position(),stops)
  }
}
let sampler,keyboard,render,current,mode,seek,stops={64:concertPreset.sustain}
async function instrument(){
  const bank=await loadBank(context)
  if(!sampler){
    sampler=new LuneSampler(context,context.destination,bank)
    sampler.adjust(value)
    // Share decoded buffers, but keep live voices out of score rescheduling.
    keyboard=new LuneSampler(context,context.destination,bank)
    keyboard.adjust(value)
  }
  return sampler
}
let preparing,pendingKeys
export function prepareKeyboard(){
  if(!value.lune||keyboard||preparing)return
  preparing=instrument().catch(()=>fail('Lune II unavailable. Using the physical model for MIDI.'))
    .finally(()=>{preparing=null})
}
// A Note On and its Note Off must never wait on the same download and
// then fire together. The running physics engine can sound the first
// phrase immediately. Change back only at a new, unpedalled attack.
export function midiStrike(clear){
  if(!value.lune)return
  prepareKeyboard()
  if(playing)return
  if(!keyboard)monitor(true)
  else if(clear)monitor(false)
}
function silence(keepKeys=false){
  monitor(false)
  if(!keepKeys){pendingKeys=null;keyboard?.stop()}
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
  document.body.dataset.seeking='true'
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
    const when=now()+.024
    if(concert){
      render=concert.start(when,value,()=>{
        if(ticket===version)go(song,position(),stops,true)
      })
    }else sampler.go(song,t,when,held)
    // The mechanical model keeps driving the action and soundboard displays.
    // Synchronize the visible score to the actual sound's start time.
    post({type:'play',id:-1,start:t,events:song.events})
    start={pos:t,context:when}
    document.body.dataset.lune=mode||'keyboard'
  }catch(error){
    if(ticket!==version)return
    // A missing stream or a browser without FLAC can always play the MIDI.
    if(mode)return go(song,t,held,true)
    stop();fail(error)
  }finally{
    if(ticket===version)delete document.body.dataset.seeking
  }
}
export function stop(tail=false){
  pausedAt=position()
  playing=false;start=null;version++
  delete document.body.dataset.seeking
  // Dragging the playhead to the end can finish the score before the seek
  // returns. There is no tail to preserve in that case.
  if(!tail||seek){silence();energy.fill(0);post({type:'stop'})}
}
export function live(events){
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
  if(monitoring||events.every(e=>e[1]===PEDAL)&&!keyboard?.output&&!pendingKeys)return
  const initial=()=>Object.entries(stops).map(([k,v])=>[0,PEDAL,+k,v])
  if(keyboard){
    if(!keyboard.output)keyboard.live(initial())
    keyboard.live(events);return
  }
  // During accompaniment the model is already following the score.
  // Preserve event spacing if its live samples are still being decoded.
  if(!pendingKeys){
    const pending=pendingKeys={origin:now(),events:initial()}
    instrument().then(()=>{
      if(pendingKeys!==pending)return
      pendingKeys=null
      if(!monitoring)keyboard.live(pending.events)
    }).catch(error=>{
      if(pendingKeys===pending){pendingKeys=null;fail(error)}
    })
  }
  const offset=now()-pendingKeys.origin
  for(const [t,...rest] of events)pendingKeys.events.push([t+offset,...rest])
}
export async function bounce(song,progress,signal,held={},flac=false){
  const rate=48000,options={...value,gain:settings.gain}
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
  if(song.duration>720)throw Error('For this long piece, reset sound before exporting the full concert version.')
  const offline=new OfflineAudioContext(2,Math.ceil((song.duration+5)*rate),rate)
  progress(.05)
  const piano=new LuneSampler(offline,offline.destination,await loadBank(offline))
  signal.throwIfAborted()
  piano.adjust(options)
  piano.go(song,0,0,held)
  progress(.4)
  const buffer=await offline.startRendering()
  signal.throwIfAborted()
  progress(.95)
  const left=buffer.getChannelData(0),right=buffer.getChannelData(1)
  if(flac)return withFlac(signal,async stream=>{
    await stream.start(buffer.length)
    await stream.write(left,right,normalGain(stereoPeak(left,right)))
  })
  return new Blob([wav(left,right,rate)],{type:'audio/wav'})
}
