import {KEY,HIT,UP,PEDAL,settings,concertPreset,reflectionDelay,reflectionLevel} from './sequence.mjs'
import {lastDamped,strike} from '../action/action.mjs'

// The action uses the same free flight for repeated and first strokes.
// Tabulate once, so even an imported score needs no contact solves here.
const speeds=Array.from({length:127},(_,i)=>strike(60,i+1).speed)
function velocity(speed){
  let lo=0,hi=126
  while(lo<hi){
    const i=(lo+hi)>>1
    if(speed>(speeds[i]+speeds[i+1])/2)lo=i+1
    else hi=i
  }
  return lo+1
}

// Separate the score's future pedal changes from the live keyboard.
function keyboard(pedals={}){
  return {pedals:{...pedals},down:new Set(),caught:new Set(),voices:new Map()}
}
function dispatch(state,events,origin,attack,release,held={}){
  const {pedals,down,caught,voices}=state
  for(const [at,type,key,value] of events){
    const time=origin+at
    if(type===KEY)down.add(key)
    if(type===HIT){
      down.add(key)
      const prior=voices.get(key)
      if(prior)release(prior,time,.042)
      const v=velocity(value)
      voices.set(key,attack(key,Math.max(1,Math.round(v*(1-.17*(pedals[67]||0)))),time))
    }
    if(type===UP)down.delete(key)
    if(type===PEDAL){
      const before=pedals[key]
      pedals[key]=Math.max(+value,held[key]||0)
      if(key===66){
        if(!before&&pedals[key])for(const m of down)caught.add(m)
        if(!pedals[key])caught.clear()
      }
    }
    if((type===UP||type===PEDAL)&&!(pedals[64]>=.5)){
      for(const [m,note] of voices){
        if(m>lastDamped||down.has(m)||caught.has(m))continue
        const decay=(.022+.062*((92-m)/71)**2)*(1+5*(pedals[64]||0))
        release(note,time,decay)
        voices.delete(m)
      }
    }
  }
}

// Resolve releases and pedal history once, before scheduling the first
// source. Also shared across blocks of a long offline render.
export function scoreNotes(song,held){
  const notes=[]
  dispatch(keyboard(held),song.events,0,(m,v,time)=>{
    const note={m,v,time}
    notes.push(note)
    return note
  },(note,end,decay)=>Object.assign(note,{end,decay}),held)
  return notes
}

export class LuneSampler {
  constructor(context,destination,bank){
    this.context=context
    this.destination=destination
    this.bank=bank
    this.value={...concertPreset}
    this.sources=new Map()
    this.keys=keyboard()
  }
  connect(){
    if(this.output)return
    const c=this.context
    const input=this.input=c.createGain(),output=this.output=c.createGain()
    const room=c.createConvolver()
    room.normalize=false
    room.buffer=this.bank.ir
    const delay=c.createDelay(.1)
    delay.delayTime.value=reflectionDelay
    this.direct=c.createGain()
    this.reflection=c.createGain()
    this.wet=c.createGain()
    input.connect(this.direct).connect(output)
    input.connect(room).connect(this.wet).connect(output)
    room.connect(delay).connect(this.reflection).connect(output)
    output.connect(this.destination)
    this.adjust({},true)
  }
  adjust(value,initial=false){
    Object.assign(this.value,value)
    if(!this.output)return
    const {gain,mix}=this.value
    const wet=Math.min(1,mix/settings.mix)*[.52,.76,1][this.value.hall]
    const set=(node,level)=>{
      if(initial)node.gain.value=level
      else node.gain.setTargetAtTime(level,this.context.currentTime,.012)
    }
    set(this.output,gain/settings.gain)
    set(this.direct,.8*(1-wet))
    set(this.wet,wet)
    set(this.reflection,reflectionLevel(mix))
  }
  play(midi,v,time,from,release=Infinity,decay=.04){
    const i=midi-21,colour=v+this.value.voice*22
    let best,dist=Infinity
    for(const layer of this.bank.layers){
      const d=Math.abs(layer.keys[i].velocity-colour)
      if(d<dist){best=layer;dist=d}
    }
    const key=best.keys[i]
    const start=Math.max(time,from),skip=start-time
    if(skip>=key.duration||release+8*decay<=start)return
    const c=this.context,source=c.createBufferSource(),amp=c.createGain()
    source.buffer=best.buffer
    const level=key.gain*10**(key.levels[v-1]/20)
    amp.gain.value=level
    if(skip>0){
      amp.gain.setValueAtTime(0,start)
      amp.gain.linearRampToValueAtTime(level*Math.exp(-Math.max(0,start-release)/decay),start+.006)
    }
    source.connect(amp).connect(this.input)
    this.sources.set(source,time+key.duration)
    source.onended=()=>{this.sources.delete(source);source.disconnect();amp.disconnect()}
    source.start(start,key.offset+skip,key.duration-skip)
    const note={source,amp,start,end:time+key.duration}
    if(Number.isFinite(release))this.release(note,release,decay)
    return note
  }
  release(note,time,decay){
    if(!note||time>=note.end)return
    const at=Math.max(note.start+.006,time)
    note.amp.gain.setTargetAtTime(0,at,decay)
    note.end=Math.min(note.end,at+8*decay)
    note.source.stop(note.end)
  }
  go(song,t,when,held={},notes=scoreNotes(song,held)){
    this.stop()
    this.connect()
    this.keys=keyboard(held)
    // Choose the audio epoch *after* building the convolver and the note
    // list. On a slow machine these can take longer than the first pickup.
    if(typeof when==='function')when=when()
    const origin=when-t
    const offline=typeof this.context.startRendering==='function'
    let next=0
    const queue=()=>{
      const now=this.context.currentTime
      const limit=offline?this.context.length/this.context.sampleRate:now+18
      while(next<notes.length&&notes[next].time+origin<limit){
        const {m,v,time,end=Infinity,decay}=notes[next++]
        if(time+origin+this.bank.longest<=now)continue
        this.play(m,v,time+origin,Math.max(when,now),end+origin,decay)
      }
      if(!offline&&next<notes.length)this.timer=setTimeout(queue,4000)
    }
    queue()
    return when
  }
  live(events){
    this.connect()
    const now=this.context.currentTime
    dispatch(this.keys,events,now,(m,v,time)=>this.play(m,v,time,now),
      (note,time,decay)=>this.release(note,time,decay))
  }
  stop(tail=false){
    if(tail||!this.output)return
    clearTimeout(this.timer)
    const now=this.context.currentTime,output=this.output
    output.gain.cancelScheduledValues(now)
    output.gain.setValueAtTime(output.gain.value,now)
    output.gain.linearRampToValueAtTime(0,now+.015)
    for(const [source,end] of this.sources)source.stop(Math.min(end,now+.016))
    this.sources.clear()
    this.output=this.input=null
    this.keys=keyboard(this.keys.pedals)
    setTimeout(()=>output.disconnect(),65)
  }
}
