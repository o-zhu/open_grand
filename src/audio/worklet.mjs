import {Engine} from './engine.mjs'
import {PlateCapture} from './plate-capture.mjs'
class ConcertGrand extends AudioWorkletProcessor{
  constructor({processorOptions:{module,scale}}){
    super()
    this.engine=new Engine(module,scale,sampleRate)
    this.running=false
    this.inspect=false
    this.count=0
    this.energy=new Float32Array(40)
    this.plate=new PlateCapture(this.engine.synth.d,sampleRate,msg=>this.port.postMessage(msg,[msg.samples.buffer]))
    this.port.onmessage=({data})=>{
      const e=this.engine
      if(data.type==='settings')e.apply(data.value,true)
      if(data.type==='inspect'){this.inspect=data.value;this.count=0}
      if(data.type==='watchPlate')this.plate.set(data.plate)
      if(data.type==='recycle')this.plate.recycle(data.samples)
      if(data.type==='play'){
        e.scheduleFrom(data.events,data.start,data.state,data.held)
        // A seek can replace the entire WASM memory with a prepared image.
        this.plate.set(data.plate)
        if(data.state)e.apply(data.value)
        this.when=data.when||0
        this.running=true
        this.port.postMessage({type:'anchor',id:data.id,context:currentTime,pos:e.clock/sampleRate})
      }
      if(data.type==='stop'){
        e.clear(true);this.running=false;this.when=0
        this.plate.set(data.plate)
        if(this.inspect)this.port.postMessage({type:'board',energy:this.energy.fill(0)})
      }
      if(data.type==='live'){
        e.send(data.events);this.running=true
      }
    }
    this.port.postMessage({type:'ready'})
  }
  process(_inputs,outputs){
    const e=this.engine
    if(this.running||e.cross<e.fade){
      const [left,right]=outputs[0]
      // Lune II schedules its samples slightly in the future. Start the
      // parallel board and action on that same sample, not at message arrival.
      const skip=Math.max(0,Math.round(((this.when||0)-currentTime)*sampleRate))
      if(skip>=left.length)return true
      this.when=0
      e.render(left,right,skip,left.length-skip)
      this.count-=left.length
      if(this.inspect&&this.count<=0){
        this.port.postMessage({type:'board',energy:e.energy(this.energy)})
        this.count=Math.round(sampleRate/36)
      }
      if(e.index>=e.schedule.length&&!e.live.length&&e.cross>=e.fade&&e.synth.d.quiet())this.running=false
      if(this.plate.id)this.plate.read(currentTime+left.length/sampleRate,!this.running)
    }
    return true
  }
}
registerProcessor('concert-grand',ConcertGrand)

// Guard only the live MIDI sampler. Follow the louder channel so an
// overload cannot pull the stereo image sideways.
// No look-ahead buffer, and unity gain until an actual peak needs it.
class MidiOutput extends AudioWorkletProcessor{
  constructor(){
    super()
    this.gain=1
    this.release=1-Math.exp(-1/(.055*sampleRate))
  }
  process(inputs,outputs){
    const input=inputs[0]
    if(!input.length){this.gain=1;return true}
    const l=input[0],r=input[1]||l,left=outputs[0][0],right=outputs[0][1]
    let g=this.gain
    for(let i=0;i<left.length;i++){
      const peak=Math.max(Math.abs(l[i]),Math.abs(r[i]))
      g+=(1-g)*this.release
      if(peak*g>.985)g=.985/peak
      left[i]=l[i]*g
      right[i]=r[i]*g
    }
    this.gain=g
    return true
  }
}
registerProcessor('midi-output',MidiOutput)
