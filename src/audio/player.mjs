import {scale,blows} from './scale.mjs'
import {settings,concertPreset,packEvents,PEDAL} from './sequence.mjs'
import {voicing,makeDSP} from './voicing.mjs'
import {mechanismImage,mechanismFromImage} from './image.mjs'
import {laboratory} from './analysis.mjs'
import fit from './model.json' with {type:'json'}
import {preparedEngine} from './transport.mjs'
import {PlateCapture} from './plate-capture.mjs'
const energy=new Float32Array(40)
let inspect=false,boardChanged,visible=!document.hidden
let module,probe,lune,image,deviceImage
function calibration(rate){
  if(rate===image?.rate)return image
  if(rate===deviceImage?.rate)return deviceImage
  const {d}=makeDSP(module,scale,rate,fit)
  return deviceImage=mechanismImage(module,d,rate)
}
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
  // Start the independent string fit before the first gesture. Both the
  // probe and the audio thread need a clean instance, never each other's
  // mutable state. Keep an in-page fallback for worker-restricted hosts.
  let d
  try{
    image=await physicalJob({prime:true,rate:48000},new AbortController().signal)
    d=mechanismFromImage(module,image,48000).d
  }catch{
    d=makeDSP(module,scale,48000,fit).d
    image=mechanismImage(module,d,48000)
  }
  probe=laboratory(module,fit,d)
  probe.shiftStop(value.concert)
  probe.voicing(value.voice)
})()
primed.catch(()=>{})
export function contact(...args){return probe?.(...args)??null}
export function contactSpeed(...args){return probe?.bySpeed(...args)??null}
export function watchBoard(enabled,changed){
  if(enabled!==inspect)forgetCue()
  boardChanged=enabled?changed:null
  inspect=enabled
  energy.fill(0)
  post({type:'inspect',value:visible&&enabled})
}
export function boardEnergy(){return energy}
let observer=null,capture,serial=0
export function watchVibrations(fn){
  if(!!observer!==!!fn)forgetCue()
  observer=fn
  post({type:'watchPlate',plate:visible&&fn?++serial:0})
}
// The score and live input stay on the audio clock in background tabs.
// Switch off only the visual consumers. Action sound remains independent.
export function showVisuals(show){
  if(show===visible)return
  visible=show
  if(visible)wake()
  else{forgetCue();standby()}
  if(inspect)watchBoard(inspect,boardChanged)
  if(observer)watchVibrations(observer)
}
// Translate the render clock to the sound reaching the output device.
// Some browsers report the render head itself as the output timestamp,
// even with wireless latency. Keep the reported device delay in that case.
export function heardTime(transport=false){
  const current=now()
  if(!context)return current
  const latency=context.outputLatency||context.baseLatency||0
  const stamp=context.getOutputTimestamp?.()
  // A fresh device can briefly return a zero timestamp and latency even
  // *after* reporting its actual output delay. Hold the first pickup at
  // its last valid time across those callbacks, otherwise the monotonic
  // cursor jumps ahead by the whole wireless delay. Bound the wait for
  // backends which never populate the timestamp.
  if(transport&&current<.1&&context.outputLatency===0&&stamp?.performanceTime===0)return -Infinity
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
    if(visible&&observer&&serial===data.id)observer(data)
  }finally{
    if(capture)capture.recycle(data.samples)
    else node.port.postMessage({type:'recycle',remote:data.remote,samples:data.samples},[data.samples.buffer])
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
  const cursor=start.pos+heardTime(true)-start.context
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
let display,disposeDisplay,unavailable=false
function releaseDisplay(reject){
  clearTimeout(disposeDisplay)
  if(reject)unavailable=true
  if(!display)return
  display.terminate();display=null
  node.port.postMessage({type:'display',port:null})
}
function displayWorker(){
  if(engine||unavailable||(navigator.hardwareConcurrency||0)<6||navigator.deviceMemory<=4)return
  clearTimeout(disposeDisplay)
  if(!(visible&&(inspect||observer))){
    if(display)disposeDisplay=setTimeout(()=>releaseDisplay(false),5000)
    return
  }
  if(display||value.mechanical)return
  try{
    const rate=context.sampleRate
    const {port1,port2}=new MessageChannel()
    display=new Worker('./display.js',{type:'module'})
    display.onerror=e=>{e.preventDefault();releaseDisplay(true)}
    display.onmessageerror=()=>releaseDisplay(true)
    display.postMessage({port:port1,module,image:calibration(rate),rate},[port1])
    node.port.postMessage({type:'display',port:port2},[port2])
  }catch{releaseDisplay(true)}
}
// An idle AudioWorklet still wakes on every device callback. Only suspend
// a background context after its last audible tail and a five second grace
// period. A connected MIDI instrument must remain playable without focus.
let standbyTimer,sleeping=false,activity=0,connected=false
function wake(){
  clearTimeout(standbyTimer)
  activity++
  if(sleeping){
    sleeping=false
    context.resume().catch(()=>{})
  }
}
export function keepInput(active){
  connected=active
  if(active)wake()
  else standby()
}
function standby(){
  clearTimeout(standbyTimer)
  if(visible||!node||playing||connected||sleeping)return
  const id=++activity
  standbyTimer=setTimeout(()=>{
    if(engine){
      if(!compatRunning&&engine.cross>=engine.fade)suspend(id)
      else standby()
    }else node.port.postMessage({type:'standby',id})
  },5000)
}
function suspend(id){
  if(id!==activity||visible||playing||connected||context.state!=='running')return
  sleeping=true
  context.suspend().catch(()=>{sleeping=false})
}
function post(data){
  if(!node)return
  if(data.type==='live'||data.type==='play'||data.type==='stop'){
    wake()
    standby()
  }
  if(data.type==='inspect'||data.type==='watchPlate')displayWorker()
  if(data.type==='play'||data.type==='stop'){
    data.plate=visible&&observer?++serial:0
    observer?.(null,data.type)
  }
  if(!engine){
    if(data.type!=='play'||data.resume){node.port.postMessage(data);return}
    data.events=packEvents(data.events)
    const buffers=[data.events.table?.buffer,data.state?.memory,data.state?.luneMemory]
    node.port.postMessage(data,buffers.filter(Boolean))
    return
  }
  if(data.type==='play'||data.type==='live')compatRunning=true
  if(data.type==='play'){
    compatibilityStart=data.when||0
    engine.scheduleFrom(data.events,data.start,data.state,data.held)
    if(engine.prepared)engine.apply(data.value)
    document.body.dataset.seekMode=engine.prepared?'prepared':'direct'
    start={pos:engine.clock/context.sampleRate,context:now()}
  }
  if(data.type==='stop'){compatibilityStart=0;compatRunning=false;engine.clear(true);energy.fill(0)}
  if(data.plate!==undefined)capture.set(data.plate)
  if(data.type==='inspect'||data.plate!==undefined)engine.watch(visible&&inspect||capture.id)
  if(data.type==='live')engine.send(data.events,data.source)
  if(data.type==='settings')engine.apply(data.value,true)
}
async function setup(){
  await primed
  const options={module,image:calibration(context.sampleRate),lune}
  bus=context.createGain()
  bus.gain.value=1
  bus.connect(context.destination)
  if(context.audioWorklet&&globalThis.AudioWorkletNode){
    try{
      await context.audioWorklet.addModule('./worklet.js')
      node=new AudioWorkletNode(context,'concert-grand',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2],processorOptions:options})
      await new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(new Error('Worklet initialization timed out')),5000)
        node.onprocessorerror=()=>{clearTimeout(timer);reject(new Error('Could not initialize sound'))}
        node.port.onmessage=({data})=>{
          if(data.type==='idle')suspend(data.id)
          if(data.type==='ready'){clearTimeout(timer);resolve()}
          if(data.type==='board'&&visible&&inspect){energy.set(data.energy);boardChanged?.()}
          if(data.type==='plate')observed(data)
          if(data.type==='fallback')releaseDisplay(true)
          if(data.type==='anchor'&&data.id===version){
            start=data
            document.body.dataset.seekMode=data.prepared?'prepared':'direct'
          }
        }
      })
      node.onprocessorerror=()=>fail('The audio thread stopped. Reload to restart the piano.')
    }catch(err){
      if(node){
        node.port.onmessage=null
        node.onprocessorerror=null
        node.port.postMessage({type:'dispose'})
        node.disconnect()
        node=null
      }
    }
  }
  if(!node){
    engine=preparedEngine(options,context.sampleRate)
    capture=new PlateCapture(engine.synth.d,context.sampleRate,observed,1)
    node=context.createScriptProcessor(1024,0,2)
    node.onaudioprocess=({outputBuffer:b,playbackTime})=>{
      const skip=Math.max(0,Math.round((compatibilityStart-(playbackTime||now()))*context.sampleRate))
      if(skip>=b.length)return
      compatibilityStart=0
      if(!compatRunning&&engine.cross>=engine.fade)return
      engine.render(b.getChannelData(0),b.getChannelData(1),skip,b.getChannelData(0).length-skip)
      if(engine.index>=engine.schedule.length&&!engine.live.length&&engine.quiet())compatRunning=false
      if(visible&&inspect){engine.energy(energy);boardChanged?.()}
      if(capture.id)capture.read((playbackTime||now())+b.duration,true)
    }
  }
  node.connect(bus)
  post({type:'inspect',value:visible&&inspect})
  if(visible&&observer)post({type:'watchPlate',plate:serial})
  post({type:'settings',value})
  const events=Object.entries(stops).filter(([,v])=>v).map(([k,v])=>[0,PEDAL,+k,v])
  if(events.length)post({type:'live',events})
  document.body.dataset.lune='physical'
  document.body.dataset.audio=engine?'compatibility':'worklet'
}
export async function unlock(){
  wake()
  if(!context)context=new AudioContext({latencyHint:'interactive',sampleRate:48000})
  if(context.state!=='running')await context.resume()
  if(!ready)ready=setup()
  await ready
  standby()
}
export function adjust(updates){
  forgetCue()
  Object.assign(value,updates)
  probe?.shiftStop(value.concert)
  probe?.voicing(value.voice)
  post({type:'settings',value})
}
let current,seek,liveNotes=false,stops={64:concertPreset.sustain}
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
        // Don't strand the player if a worker never starts or replies.
        // Long user-initiated exports have their own cancel control.
        if(job.prime||job.seek)timer=setTimeout(()=>reject(Error('Acoustic worker timed out')),job.prime?2500:30000)
        if(job.prime){worker.postMessage({...job,module,scale,fit});return}
        const events=packEvents(job.events)
        const inputs=job.part==='piano'?{}:{module,image:calibration(job.rate??48000)}
        if(job.part!=='mechanism')inputs.lune=lune
        worker.postMessage({...job,events,...inputs},events.table?[events.table.buffer]:[])
      }catch(error){reject(error)}
    }
    // Skip intermediate targets during a drag before cloning the score.
    if(job.drag)timer=setTimeout(run,45)
    else run()
  }).finally(()=>{
    clearTimeout(timer)
    worker?.terminate()
    signal.removeEventListener('abort',abort)
  })
}
// Both instruments consume the same events and clock. Only their final
// outputs mix. For a long seek we can recover their states independently.
async function seekState(job,signal){
  if(!job.watching&&!job.value.mechanical)return physicalJob({...job,part:'piano'},signal)
  if(job.start<1||(globalThis.navigator?.hardwareConcurrency||0)<6)return physicalJob(job,signal)
  const [piano,mechanism]=await Promise.all([
    physicalJob({...job,part:'piano',watching:false,value:{...job.value,mechanical:0}},signal),
    physicalJob({...job,part:'mechanism'},signal)
  ])
  if(piano.clock!==mechanism.clock||piano.origin!==mechanism.origin||piano.index!==mechanism.index)
    throw Error('Inconsistent seek clocks')
  return {...piano,active:true,memory:mechanism.memory}
}
// Keep one paused position. A retained score stays in the worklet.
// A moved playhead or live input requires a new score-only state.
// Wait for the pointer to settle and never schedule speculative audio.
let cue
function forgetCue(stopRenderer=true){
  if(!cue)return
  const old=cue
  cue=null
  clearTimeout(old.timer)
  old.controller?.abort()
  if(old.retained&&stopRenderer)post({type:'stop'})
}
function prepare(song,t,held,drag){
  const controller=new AbortController()
  const state=seekState({seek:true,drag,watching:visible&&(inspect||!!observer),rate:context.sampleRate,
    events:song.events,start:t,value:{...value},held:{...held}},controller.signal)
    .catch(()=>{controller.abort();return null})
  return {state,controller}
}
export function cueResume(song,t,held){
  forgetCue()
  if(!visible||playing||!node||t<=0||t>=song.duration-.015||
      (navigator.hardwareConcurrency||0)<6||navigator.deviceMemory<=4)return
  cue={song,t,held:{...held},timer:setTimeout(()=>{
    Object.assign(cue,prepare(song,t,cue.held,false))
    cue.timer=setTimeout(forgetCue,30000)
  },180)}
}
function takeCue(song,t,held){
  if(!(cue?.retained||cue?.state)||cue.controller?.signal.aborted||cue.song!==song||cue.t!==t||
      [64,66,67].some(cc=>(+held[cc]||0)!==(+cue.held[cc]||0)))return
  const job=cue
  clearTimeout(job.timer)
  cue=null
  return job
}
export async function go(song,t,held={},interactive=false,drag=false){
  const ticket=++version
  const prepared=!interactive&&takeCue(song,t,held)
  forgetCue(false)
  silence()
  if(!prepared?.retained)post({type:'stop'})
  current=song;stops={...held}
  pausedAt=t;start=null;playing=true
  loadingScore(true)
  delete document.body.dataset.seekMode
  try{
    liveNotes=false
    if(prepared?.retained){
      post({type:'play',resume:true,id:ticket})
      return
    }
    let state=null
    if(t>0&&!interactive){
      // If dedicated workers are unavailable the instrument can reconstruct
      // held keys and pedals directly at the requested position.
      const job=prepared||prepare(song,t,stops,drag)
      seek=job.controller
      state=await job.state
      if(ticket!==version)return
      seek=null
    }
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
export function stop(tail=false,pause){
  forgetCue(tail)
  // A clean score can stay exactly where the renderer left it, including
  // its room response and held voices. Live gestures and jumps still need
  // a score-only reconstruction. Never retain an unconfirmed start.
  const retain=pause&&start&&playing&&visible&&!seek&&!engine&&!liveNotes&&
    current===pause.song&&pause.t>start.pos+.05&&pause.t<current.duration-.5
  pausedAt=pause?.t??position()
  playing=false;start=null;version++
  loadingScore(false)
  // Dragging the playhead to the end can finish the score before the seek
  // returns. There is no tail to preserve in that case.
  if(!tail||seek){
    silence();energy.fill(0)
    post({type:'stop',retain:!!retain})
    if(retain)cue={...pause,retained:true,timer:setTimeout(forgetCue,30000)}
    else if(pause)cueResume(pause.song,pause.t,pause.held)
  }else standby()
}
export function live(events,source='keys'){
  forgetCue()
  // A key arriving while a seek is pending takes precedence over pre-roll.
  // Install the new score first so the gesture survives the reset.
  if(seek&&events.some(e=>e[1]!==PEDAL))go(current,pausedAt,stops,true)
  for(const [,type,key,v] of events){
    if(type===PEDAL)stops[key]=v
    else liveNotes=true
  }
  post({type:'live',events,source})
}
export async function bounce(song,progress,signal,held={},flac=false){
  forgetCue()
  const options={...value,gain:settings.gain}
  held={...held}
  await primed
  signal.throwIfAborted()
  progress(0)
  return physicalJob({flac,part:options.mechanical?undefined:'piano',events:song.events,duration:song.duration,value:options,held},signal,progress)
}
