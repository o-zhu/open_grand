import {scale,blows} from './scale.mjs'
import {settings,concertPreset,PEDAL} from './sequence.mjs'
import {voicing} from './voicing.mjs'
import {laboratory} from './analysis.mjs'
import fit from './model.json' with {type:'json'}
import {Engine} from './engine.mjs'
import {PlateCapture} from './plate-capture.mjs'
const energy=new Float32Array(40)
let inspect=false,boardChanged
let module,probe,lune
async function bytes(request){
  const r=await request
  if(!r.ok)throw Error('Acoustic model unavailable. Reload the page to retry.')
  return r.arrayBuffer()
}
export const primed=(async()=>{
  const [mechanism,code,parameters]=await Promise.all([
    bytes(fetch('./mechanism.wasm')).then(x=>WebAssembly.compile(x)),
    bytes(fetch('./lune.wasm')).then(x=>WebAssembly.compile(x)),
    bytes(fetch('./lune.bin'))
  ])
  module=mechanism
  lune={code,parameters,blows}
  probe=laboratory(module)
  probe.shiftStop(value.concert)
  probe.voicing(value.voice)
})()
primed.catch(()=>{})
export function contact(...args){return probe?.(...args)??null}
export function contactSpeed(...args){return probe?.bySpeed(...args)??null}
export function watchBoard(enabled,changed){
  boardChanged=enabled?changed:null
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
const value={...concertPreset}
let compatibilityStart=0,compatRunning=false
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
  if(!engine){node.port.postMessage(data,data.state?[data.state.memory,data.state.luneMemory].filter(Boolean):[]);return}
  if(data.type==='play'||data.type==='live')compatRunning=true
  if(data.type==='play'){
    compatibilityStart=data.when||0
    engine.scheduleFrom(data.events,data.start,data.state,data.held)
    if(data.state)engine.apply(data.value)
    start={pos:engine.clock/context.sampleRate,context:now()}
  }
  if(data.type==='stop'){compatibilityStart=0;compatRunning=false;engine.clear(true);energy.fill(0)}
  if(data.plate!==undefined)capture.set(data.plate)
  if(data.type==='inspect'||data.plate!==undefined)engine.watch(inspect||capture.id)
  if(data.type==='live')engine.send(data.events,data.source)
  if(data.type==='settings')engine.apply(data.value,true)
}
async function setup(){
  await primed
  bus=context.createGain()
  bus.gain.value=1
  bus.connect(context.destination)
  if(context.audioWorklet&&globalThis.AudioWorkletNode){
    try{
      await context.audioWorklet.addModule('./worklet.js')
      node=new AudioWorkletNode(context,'concert-grand',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2],processorOptions:{module,scale,lune}})
      await new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(new Error('Worklet initialization timed out')),5000)
        node.onprocessorerror=()=>{clearTimeout(timer);reject(new Error('Could not initialize sound'))}
        node.port.onmessage=({data})=>{
          if(data.type==='ready'){clearTimeout(timer);resolve()}
          if(data.type==='board'&&inspect){energy.set(data.energy);boardChanged?.()}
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
    engine=new Engine(module,scale,context.sampleRate,undefined,lune)
    capture=new PlateCapture(engine.synth.d,context.sampleRate,observed,1)
    node=context.createScriptProcessor(1024,0,2)
    node.onaudioprocess=({outputBuffer:b,playbackTime})=>{
      const skip=Math.max(0,Math.round((compatibilityStart-(playbackTime||now()))*context.sampleRate))
      if(skip>=b.length)return
      compatibilityStart=0
      if(!compatRunning&&engine.cross>=engine.fade)return
      engine.render(b.getChannelData(0),b.getChannelData(1),skip,b.getChannelData(0).length-skip)
      if(engine.index>=engine.schedule.length&&!engine.live.length&&engine.quiet())compatRunning=false
      if(inspect){engine.energy(energy);boardChanged?.()}
      if(capture.id)capture.read((playbackTime||now())+b.duration,true)
    }
  }
  node.connect(bus)
  post({type:'inspect',value:inspect})
  if(observer)post({type:'watchPlate',plate:serial})
  post({type:'settings',value})
  const events=Object.entries(stops).filter(([,v])=>v).map(([k,v])=>[0,PEDAL,+k,v])
  if(events.length)post({type:'live',events})
  document.body.dataset.lune='physical'
  document.body.dataset.audio=engine?'compatibility':'worklet'
}
export async function unlock(){
  if(!context)context=new AudioContext({latencyHint:'interactive',sampleRate:48000})
  if(context.state!=='running')await context.resume()
  if(!ready)ready=setup()
  await ready
}
export function adjust(updates){
  Object.assign(value,updates)
  probe?.shiftStop(value.concert)
  probe?.voicing(value.voice)
  post({type:'settings',value})
}
let current,seek,stops={64:concertPreset.sustain}
let loadingTimer
export function loadingScore(active){
  clearTimeout(loadingTimer)
  const status=document.getElementById?.('preparing')
  if(status)status.hidden=true
  if(!active){delete document.body.dataset.seeking;return}
  document.body.dataset.seeking='true'
  if(status)loadingTimer=setTimeout(()=>{
    status.textContent=module?'Preparing playback…':'Loading the piano…'
    status.hidden=false
  },450)
}
function silence(){
  seek?.abort()
  seek=null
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
        worker.postMessage({...job,module,scale,lune})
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
export async function go(song,t,held={},interactive=false){
  const ticket=++version
  silence()
  post({type:'stop'})
  current=song;stops={...held}
  pausedAt=t;start=null;playing=true
  loadingScore(true)
  delete document.body.dataset.seekMode
  try{
    let state=null
    if(t>0&&!interactive){
      seek=new AbortController()
      // If dedicated workers are unavailable the instrument can reconstruct
      // held keys and pedals directly at the requested position.
      state=await physicalJob({seek:true,watching:inspect||!!observer,rate:context.sampleRate,events:song.events,start:t,value,held:stops},
        seek.signal).catch(()=>null)
      if(ticket!==version)return
      seek=null
    }
    document.body.dataset.seekMode=state?'prepared':'direct'
    // A score with an impact at zero needs time for the visible pickup.
    const pickup=t===0?Math.max(0,-(song.strokes?.[0]?.start||0)):0
    const when=pickup&&!engine?now()+pickup:0
    post({type:'play',id:ticket,start:t,when,events:song.events,state,value,held:stops})
  }catch(error){
    if(ticket!==version)return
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
  for(const [,type,key,v] of events)if(type===PEDAL)stops[key]=v
  post({type:'live',events,source})
}
export async function bounce(song,progress,signal,held={},flac=false){
  const options={...value,gain:settings.gain}
  held={...held}
  await primed
  signal.throwIfAborted()
  progress(0)
  return physicalJob({flac,events:song.events,duration:song.duration,value:options,held},signal,progress)
}
