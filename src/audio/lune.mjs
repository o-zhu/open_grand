import {HIT,settings,reflectionLevel} from './sequence.mjs'

// Both the event planner and the force experiment send hammer speed.
// Recover the calibrated touch at the nearest measured speed.
export function velocity(speed,blows){
  let lo=1,hi=127
  while(lo<hi){
    const i=(lo+hi)>>1
    if(speed>(blows[i]+blows[i+1])/2)lo=i+1
    else hi=i
  }
  return lo
}

// One instance per player or render job. No file reads on the audio thread.
export class Lune {
  constructor({code,parameters,blows},rate){
    const w=this.w=new WebAssembly.Instance(code,{env:Math}).exports
    if(parameters.byteLength!==w.parameterBytes())throw Error('Invalid Lune Physical parameters')
    new Uint8Array(w.memory.buffer,w.params(),parameters.byteLength).set(new Uint8Array(parameters))
    w.init(rate)
    this.memory=new Float32Array(w.memory.buffer)
    this.blows=blows
    this.gain=this.target=1
    this.slew=1-Math.exp(-1/(rate*.008))
    this.silence=0
    this.guard=true
  }
  apply({mix,hall=settings.hall,gain,voice=settings.voice,concert=false},live){
    this.w.controls(voice,Math.min(1,mix/settings.mix)*[.52,.76,1][hall],reflectionLevel(mix),+concert)
    this.w.space(+(mix>0))
    this.target=gain/settings.gain
    if(!live)this.gain=this.target
  }
  event(type,key,value,controller=false){
    if(type===HIT){
      value=velocity(value,this.blows)
      if(controller)type=4
    }
    this.w.event(type,key,value)
  }
  // The mechanism supplies only the optional action noise. The fitted
  // string, bridge and room states provide the entire musical signal.
  render(L,R,size,action){
    const ptr=this.w.render(size)>>>2,x=this.memory
    let gain=this.gain
    for(let i=0;i<size;i++){
      gain+=(this.target-gain)*this.slew
      let l=gain*x[ptr+2*i],r=gain*x[ptr+2*i+1]
      if(action){l+=L[i];r+=R[i]}
      const peak=Math.max(Math.abs(l),Math.abs(r))
      if(this.guard&&peak>.90){
        const over=peak-.90,g=(.90+over/Math.hypot(1,over/.085))/peak
        l*=g;r*=g
      }
      this.silence=peak<.000001?this.silence+1:0
      L[i]=l;R[i]=r
    }
    this.gain=Math.abs(gain-this.target)<1e-8?this.target:gain
  }
}
