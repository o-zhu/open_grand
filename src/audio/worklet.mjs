import {Engine} from './engine.mjs'
import {PlateCapture} from './plate-capture.mjs'
class ConcertGrand extends AudioWorkletProcessor{
  constructor({processorOptions:{module,scale,lune}}){
    super()
    this.engine=new Engine(module,scale,sampleRate,undefined,lune)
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
      if(data.type==='inspect'||data.type==='watchPlate')e.watch(this.inspect||this.plate.id)
      if(data.type==='recycle')this.plate.recycle(data.samples)
      if(data.type==='play'){
        e.scheduleFrom(data.events,data.start,data.state,data.held)
        // A seek can replace the entire WASM memory with a prepared image.
        this.plate.set(data.plate)
        if(data.state)e.apply(data.value)
        this.when=data.when||0
        this.running=true
        this.port.postMessage({type:'anchor',id:data.id,context:Math.max(currentTime,this.when),pos:e.clock/sampleRate})
      }
      if(data.type==='stop'){
        e.clear(true);this.running=false;this.when=0
        this.plate.set(data.plate)
        if(this.inspect)this.port.postMessage({type:'board',energy:this.energy.fill(0)})
      }
      if(data.type==='live'){
        e.send(data.events,data.source);this.running=true
      }
    }
    this.port.postMessage({type:'ready'})
  }
  process(_inputs,outputs){
    const e=this.engine
    if(this.running||e.cross<e.fade){
      const [left,right]=outputs[0]
      // Align hammer pickup, board motion and the audio clock.
      const skip=Math.max(0,Math.round(((this.when||0)-currentTime)*sampleRate))
      if(skip>=left.length)return true
      this.when=0
      e.render(left,right,skip,left.length-skip)
      this.count-=left.length
      if(this.inspect&&this.count<=0){
        this.port.postMessage({type:'board',energy:e.energy(this.energy)})
        this.count=Math.round(sampleRate/36)
      }
      if(e.index>=e.schedule.length&&!e.live.length&&e.cross>=e.fade&&e.quiet())this.running=false
      if(this.plate.id)this.plate.read(currentTime+left.length/sampleRate,!this.running)
    }
    return true
  }
}
registerProcessor('concert-grand',ConcertGrand)
