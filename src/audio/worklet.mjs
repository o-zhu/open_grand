import {preparedEngine} from './transport.mjs'
import {PlateCapture} from './plate-capture.mjs'
import {displayLink} from './display-link.mjs'
import {settings} from './sequence.mjs'
class ConcertGrand extends AudioWorkletProcessor{
  constructor({processorOptions}){
    super()
    this.engine=preparedEngine(processorOptions,sampleRate)
    this.running=false
    // Undefined while playing, zero while parked, positive during a pause fade.
    this.pauseLeft=undefined
    this.native=this.engine.synth.d
    this.settings=settings
    this.id=0
    this.inspect=false
    this.count=0
    this.energy=new Float32Array(40)
    this.plate=new PlateCapture(this.engine.synth.d,sampleRate,msg=>this.port.postMessage(msg,[msg.samples.buffer]))
    this.port.onmessage=({data})=>{
      const e=this.engine
      if(data.type==='standby')this.standby=data.id
      if(data.type==='dispose'){this.disposed=true;return}
      if(data.type==='display'){
        this.link?.close()
        const link=data.port&&displayLink(data.port,this.native,sampleRate,message=>{
          if(this.engine.synth.d!==link){
            if(message.type==='plate')link.recycle(message.samples)
            return
          }
          if(message.type==='plate'){
            message.remote=true
            this.port.postMessage(message,[message.samples.buffer])
          }else if(this.inspect&&this.pauseLeft===undefined)this.port.postMessage(message)
        })
        this.link=link
        this.route()
        return
      }
      if(data.type==='settings')this.route(false,data.value)
      if(data.type==='inspect'){this.inspect=data.value;this.count=0}
      if(data.type==='watchPlate'||data.type==='inspect'){
        if(data.type==='watchPlate')this.id=data.plate
        this.route(true)
      }
      if(data.type==='recycle'){
        if(data.remote)this.link?.recycle(data.samples)
        else this.plate.recycle(data.samples)
      }
      if(data.type==='play'){
        if(data.resume){
          // Continue at the next undelivered sample. A fast double tap
          // reverses the in-progress ramp at the same level.
          e.fadeIn=e.fade-this.pauseLeft
          this.pauseLeft=undefined
        }else e.scheduleFrom(data.events,data.start,data.state,data.held)
        // A seek can replace the entire WASM memory with a prepared image.
        this.id=data.plate;this.tap().set(this.id)
        if(!data.resume&&e.prepared)e.apply(data.value)
        this.when=data.when||0
        this.running=true
        this.port.postMessage({type:'anchor',id:data.id,prepared:!!data.resume||e.prepared,
          resumed:!!data.resume,context:Math.max(currentTime,this.when),pos:e.clock/sampleRate})
      }
      if(data.type==='stop'){
        if(data.retain){
          this.pauseLeft=this.running?e.fade:0
          this.tap().set(0)
        }else{
          e.clear(true,this.pauseLeft)
          this.pauseLeft=undefined
          this.running=false;this.when=0
          this.id=data.plate;this.route(true)
        }
        if(this.inspect)this.port.postMessage({type:'board',energy:this.energy.fill(0)})
      }
      if(data.type==='live'){
        e.send(data.events,data.source);this.running=true
      }
    }
    this.port.postMessage({type:'ready'})
  }
  tap(){return this.engine.synth.d===this.link?this.link:this.plate}
  route(refresh=false,settings){
    const e=this.engine,on=this.inspect||this.id
    const inProgress=e.active&&this.running
    const available=inProgress?e.synth.d===this.link:!(settings||this.settings).mechanical
    const d=(on&&available&&this.link)||this.native
    if(e.synth.d!==d){
      // Optional action sound is always generated locally. When switching
      // instruments, recover live notes with the ordinary wake-up rule.
      e.watch(false)
      this.plate.set(0)
      const alreadyAudible=e.synth.d.audible
      e.synth.d=d
      if(this.link)this.link.audible=false
      if(!alreadyAudible){
        e.configure(this.settings)
        if(!e.clock)e.wakeMechanics()
      }
      refresh=true
    }
    if(settings){
      // A musician can raise the action volume during an observation.
      // Keep the signed field continuous, and wake sound from the same
      // held keys as a piano-only view. The next stop reunites the jobs.
      const begin=d===this.link&&settings.mechanical&&!d.audible
      if(begin){
        e.configure(this.settings,false,this.native)
        d.audible=true
      }
      e.apply(settings,true)
      if(begin)e.wakeMechanics(this.native)
      if(d===this.link&&!settings.mechanical)d.audible=false
      this.settings=settings
    }
    if(refresh)this.tap().set(this.id)
    e.watch(on)
  }
  process(_inputs,outputs){
    if(this.disposed)return false
    const e=this.engine
    if(this.running||e.cross<e.fade){
      const [left,right]=outputs[0]
      // Align hammer pickup, board motion and the audio clock.
      const skip=Math.max(0,Math.round(((this.when||0)-currentTime)*sampleRate))
      if(skip>=left.length)return true
      this.when=0
      e.render(left,right,skip,left.length-skip)
      // Freeze all state at a normal render boundary. Advancing the
      // envelope on the output alone preserves the full resonant history.
      if(this.pauseLeft!==undefined){
        for(let i=0;i<left.length;i++){
          const t=this.pauseLeft/e.fade,w=t*t*(3-2*t)
          left[i]*=w;right[i]*=w
          if(this.pauseLeft)this.pauseLeft--
        }
        if(!this.pauseLeft)this.running=false
      }
      this.count-=left.length
      const board=this.inspect&&this.pauseLeft===undefined&&this.count<=0
      if(board){
        if(e.synth.d===this.native)this.port.postMessage({type:'board',energy:e.energy(this.energy)})
        this.count=Math.round(sampleRate/36)
      }
      if(e.index>=e.schedule.length&&!e.live.length&&e.cross>=e.fade&&e.quiet())this.running=false
      const end=currentTime+left.length/sampleRate
      if(this.plate.id)this.plate.read(end,!this.running)
      if(e.synth.d===this.link&&!this.link.tick(end,board,!this.running)){
        this.link.close();this.link=null;this.route()
        this.port.postMessage({type:'fallback'})
      }
    }
    if(this.standby&&!this.running&&e.cross>=e.fade){
      this.port.postMessage({type:'idle',id:this.standby})
      this.standby=0
    }
    return true
  }
}
registerProcessor('concert-grand',ConcertGrand)
