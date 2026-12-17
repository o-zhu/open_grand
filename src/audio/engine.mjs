import {makeDSP} from './voicing.mjs'
import {HIT,KEY,UP,PEDAL,settings} from './sequence.mjs'
import fit from './model.json' with {type:'json'}

// One sample clock for the AudioWorklet, local fallback, WAV and tests.
export class Engine {
  constructor(module,scale,rate,params=fit){
    this.rate=rate
    this.synth=makeDSP(module,scale,rate,params)
    this.keys=new Uint8Array(128)
    this.scorePedals=new Float32Array(128)
    this.pedals=new Float32Array(128)
    this.fade=Math.min(512,Math.round(rate*.007))
    this.tailL=new Float32Array(this.fade)
    this.tailR=new Float32Array(this.fade)
    this.apply(settings)
    this.clear()
  }
  apply({mix,mechanical,gain,lune=false,hall=settings.hall,concert=settings.concert,voice=settings.voice},live=false){
    const {d}=this.synth
    // The same running model drives both displays. Lune II adds only the
    // mechanical tap to its own audio. Switching back restores all five.
    const sound=lune?0:1
    d.layers(sound,sound,1,sound,sound)
    d.spaceType(+hall)
    d.shiftStop(+concert)
    d.voicing(voice)
    if(live)d.liveControls(mix,mechanical,gain)
    else d.controls(mix,mechanical,gain)
  }
  clear(transition=false){
    const {d,L,R}=this.synth
    this.cross=this.fade
    this.fadeIn=0
    // Decay the old state for seven milliseconds under a seek/pause.
    if(transition&&this.clock){
      d.render(this.fade)
      this.cross=0
      for(let i=0;i<this.fade;i++){
        const a=i/this.fade,w=1-a*a*(3-2*a)
        this.tailL[i]=L[i]*w;this.tailR[i]=R[i]*w
      }
    }
    d.reset()
    this.origin=this.clock=this.index=0
    this.scorePedals.fill(0)
    this.keys.fill(0)
    this.schedule=[]
    this.live=[]
    if(!transition)this.pedals.fill(0)
    else{
      for(const k of [64,66,67])d.pedal(k,this.pedals[k])
      d.settleTray()
    }
  }
  scheduleFrom(events,at=0,state=null,manual){
    // A pedal can be set before the first audio callback, or change while
    // a seek worker is reconstructing the preceding music.
    if(manual)for(const cc of [64,66,67])this.pedals[cc]=+manual[cc]||0
    this.clear(true)
    this.origin=this.clock=Math.round(at*this.rate)
    this.schedule=events
    if(state&&state.rate===this.rate&&state.memory.byteLength===this.synth.d.memory.buffer.byteLength){
      // A transient, same-module snapshot from our dedicated worker.
      // The C engine uses a fixed-size memory and no external allocations.
      // Keep the host-side playhead, pedal ownership and event cursor in sync.
      new Uint8Array(this.synth.d.memory.buffer).set(new Uint8Array(state.memory))
      this.clock=state.clock;this.origin=state.origin;this.index=state.index
      this.keys.set(state.keys);this.scorePedals.set(state.scorePedals)
      this.pedals.set(state.pedals)
      if(manual)for(const cc of [64,66,67])this.accept([0,PEDAL,cc,+manual[cc]||0],true)
      this.fadeIn=this.fade
      return
    }
    // Initial conditions at the start of a bounded pre-roll, or a
    // fallback if dedicated workers are unavailable.
    const held=new Map(),tails=new Map(),latched=new Map()
    while(this.index<events.length && events[this.index][0]<at){
      const [t,type,n,v]=events[this.index++]
      if(type===PEDAL){
        this.scorePedals[n]=v
        if(n===64&&!v)tails.clear()
        if(n===66){
          latched.clear()
          if(v)for(const [key,note] of held)latched.set(key,note)
        }
      }
      if(type===HIT){held.set(n,[t,v]);tails.delete(n)}
      if(type===UP){
        if(this.scorePedals[64]&&held.has(n))tails.set(n,held.get(n))
        held.delete(n)
      }
    }
    const d=this.synth.d
    for(const k of [64,67])d.pedal(k,Math.max(this.pedals[k],this.scorePedals[k]))
    d.settleTray()
    if(this.scorePedals[66]){
      for(const [m,[t,v]] of latched){
        d.hit(m-21,v*Math.max(.16,.62*Math.exp(-(at-t)*.44)))
        tails.delete(m)
      }
      d.pedal(66,1)
      for(const m of latched.keys())if(!held.has(m))d.up(m-21)
    }
    for(const [n,[t,v]] of tails)if(at-t<2.4){
      d.hit(n-21,v*.34*Math.exp(-(at-t)*.92));d.up(n-21)
    }
    for(const [n,[t,v]] of held) {
      this.keys[n]=1
      if(!latched.has(n))d.hit(n-21,v*Math.max(.23,.76*Math.exp(-(at-t)*.38)))
    }
  }
  send(events){
    const t=this.clock/this.rate
    for(const [offset,type,n,v,bottom,caught,checkSpeed] of events){
      // A new gesture supersedes future releases of an older live gesture.
      if(type===KEY)this.live=this.live.filter(e=>e[2]!==n||e[1]===PEDAL)
      this.live.push([offset+t,type,n,v,bottom,caught,checkSpeed])
    }
    this.live.sort((a,b)=>a[0]-b[0])
  }
  accept([,type,n,v,bottom,caught,checkSpeed],live){
    const {d}=this.synth
    if(type===PEDAL){
      if(live)this.pedals[n]=v
      else this.scorePedals[n]=v
      d.pedal(n,Math.max(this.scorePedals[n],this.pedals[n]))
      return
    }
    const bit=live?2:1
    if(type===KEY||type===HIT){
      this.keys[n]|=bit
      if(type===KEY)d.down(n-21)
      else {
        d.hit(n-21,v)
        if(Number.isFinite(bottom))d.keybed(n-21,bottom)
        if(Number.isFinite(caught))d.backcheck(n-21,caught,checkSpeed||0)
      }
    }else if(type===UP){
      this.keys[n]&=~bit
      if(!this.keys[n])d.up(n-21)
    }
  }
  energy(array){
    for(let i=0;i<40;i++)array[i]=this.synth.d.boardEnergy(i)
    return array
  }
  render(left,right,offset=0,n=left.length){
    const {d,L,R}=this.synth
    const last=offset+n
    while(offset<last){
      const s=this.schedule[this.index],q=this.live[0]
      const live=q&&(!s||q[0]<s[0]),next=live?q:s
      // Split at the same 128-frame boundaries even when a worker is
      // handed a second of audio at once. The sub-block after a pedal
      // or key change ends at the next worklet boundary on both paths.
      const untilBoundary=128-((this.clock-this.origin)&127)
      const size=Math.min(untilBoundary,last-offset,next?Math.round(next[0]*this.rate)-this.clock:128)
      if(size<=0){
        this.accept(next,live)
        if(live)this.live.shift();else this.index++
        continue
      }
      d.render(size)
      for(let i=0;i<size;i++){
        let weight=1
        if(this.fadeIn){
          const t=1-this.fadeIn--/this.fade
          weight=t*t*(3-2*t)
        }
        if(this.cross<this.fade){
          left[offset+i]=weight*L[i]+this.tailL[this.cross]
          right[offset+i]=weight*R[i]+this.tailR[this.cross++]
        }else{left[offset+i]=weight*L[i];right[offset+i]=weight*R[i]}
      }
      this.clock+=size;offset+=size
    }
  }
}
