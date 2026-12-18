import {LuneSampler} from './lune-sampler.mjs'
import {settings} from './sequence.mjs'

// Measure the two channels together. Some notes in the recorded stereo
// pair nearly cancel in mono. Use the same 12–280 ms window as response.mjs.
function attackLevel(key,buffer){
  const start=Math.round((key.offset+.012)*buffer.sampleRate)
  const end=Math.round((key.offset+.280)*buffer.sampleRate)
  let energy=0
  for(let c=0;c<buffer.numberOfChannels;c++){
    const samples=buffer.getChannelData(c)
    for(let i=start;i<end;i++)energy+=samples[i]*samples[i]
  }
  if(!(energy>0))throw Error('Missing Lune II attack. Reload the piano to retry.')
  return 10*Math.log10(energy/((end-start)*buffer.numberOfChannels)*key.gain**2)
}

// Keep the recorded dynamics at each layer's own velocity. Between them,
// interpolate pressure in dB independently of the sample chosen for tone
// colour. A single recording sounds per strike, even at layer boundaries.
function voiceLayers(layers){
  for(let i=0;i<88;i++){
    const keys=layers.map(l=>l.keys[i])
    const db=layers.map(l=>attackLevel(l.keys[i],l.buffer))
    const points=keys.map((key,j)=>[key.velocity,db[j]])
    points.unshift([1,db[0]+keys[0].levels[0]])
    points.push([127,db.at(-1)+keys.at(-1).levels[126]])
    let j=1
    for(let v=1;v<=127;v++){
      if(v>points[j][0])j++
      const [lo,a]=points[j-1],[hi,b]=points[j]
      const target=a+(b-a)*(v-lo)/(hi-lo)
      for(let k=0;k<keys.length;k++)keys[k].levels[v-1]=target-db[k]
    }
  }
}

// The four-channel hall matrix includes a strong direct arrival at 2.5 ms.
// Feed the direct sound once, at the key, and keep only the room here.
function reflections(ir){
  const start=Math.round(.004*ir.sampleRate),end=Math.round(.008*ir.sampleRate)
  for(let c=0;c<ir.numberOfChannels;c++){
    const x=ir.getChannelData(c)
    x.fill(0,0,start)
    for(let i=start;i<end;i++)x[i]*=(i-start)/(end-start)
  }
  return ir
}

// The score, exports and on-screen piano must always see the original
// bank. Share only the read-only recordings with the live MIDI sampler.
export function midiBank(context,bank){
  const layers=bank.layers.map(({keys,buffer})=>({
    buffer,keys:keys.map(k=>({...k,levels:k.levels.slice()}))
  }))
  voiceLayers(layers)
  const room=bank.ir
  const ir=context.createBuffer(room.numberOfChannels,room.length,room.sampleRate)
  for(let i=0;i<room.numberOfChannels;i++)ir.copyToChannel(room.getChannelData(i),i)
  return {layers,ir:reflections(ir),longest:bank.longest}
}

export class MidiSampler extends LuneSampler {
  // Building the long convolver on the first Note On can block the attack.
  prepareRoom(){
    if(this.room||this.output)return
    const room=this.context.createConvolver()
    room.normalize=false
    room.buffer=this.bank.ir
    this.room=room
  }
  connect(){
    if(this.output)return
    const c=this.context
    this.prepareRoom()
    const input=this.input=c.createGain(),output=this.output=c.createGain()
    this.wet=c.createGain()
    input.connect(output)
    input.connect(this.room).connect(this.wet).connect(output)
    this.room=null
    output.connect(this.destination)
    this.adjust({},true)
  }
  adjust(value,initial=false){
    Object.assign(this.value,value)
    if(!this.output)return
    const {gain,mix}=this.value
    const wet=mix*[.26,.38,.50][this.value.hall]
    const set=(node,level)=>{
      if(initial)node.gain.value=level
      else node.gain.setTargetAtTime(level,this.context.currentTime,.012)
    }
    // Reserve headroom for overlapping fortissimo attacks before the output guard.
    set(this.output,.56*gain/settings.gain)
    set(this.wet,wet)
  }
}
