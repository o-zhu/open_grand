// Retain just enough signed state for device latency and a short replay.
// A seek, rest or dropped packet must never splice two events together.
const count=176,rows=8192
export class PlateHistory{
  constructor(){
    this.storage=new Float32Array(rows*count)
    this.reset()
  }
  reset(){
    this.seq=this.head=this.size=0
    this.dt=this.time=0
    this.id=null
  }
  push({id,dt,first,time,count:n,modes,samples}){
    if(modes!==count||n>rows||samples.length<n*count)throw Error('Incomplete vibration data')
    const gap=id!==this.id||first!==this.seq||dt!==this.dt||Math.abs(time-this.time-n*dt)>dt*1.5
    if(gap)this.reset()
    this.time=time;this.dt=dt;this.seq=first+n;this.id=id
    const a=Math.min(n,rows-this.head)
    this.storage.set(samples.subarray(0,a*count),this.head*count)
    if(n>a)this.storage.set(samples.subarray(a*count,n*count))
    this.head=(this.head+n)%rows
    this.size=Math.min(this.size+n,rows)
    return gap
  }
  // Sample a window ending at the speaker clock, even on a high-latency
  // output device. All coordinates within a row refer to the same instant.
  window(time,seconds){
    if(!this.size)return null
    const ahead=Math.max(0,Math.ceil((this.time-time)/this.dt-1e-4))
    const n=Math.min(this.size-ahead,Math.round(seconds/this.dt))
    if(n<1)return null
    const begin=(this.head+rows-ahead-n)%rows
    const a=Math.min(n,rows-begin)
    const samples=new Float32Array(n*count)
    samples.set(this.storage.subarray(begin*count,(begin+a)*count))
    if(n>a)samples.set(this.storage.subarray(0,(n-a)*count),a*count)
    return {time:this.time-ahead*this.dt,dt:this.dt,samples,n}
  }
}

// A lighter device can thin the time axis. Keep all 176 modes and
// distribute samples over the whole interval, avoiding a regular
// decimator which would lock some notes to a single carrier phase.
export function selectFrames({samples,n},budget,seed){
  if(budget>=n)return samples
  const out=new Float32Array(budget*count)
  for(let i=0;i<budget;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    const k=Math.floor((i+seed/4294967296)*n/budget)*count
    out.set(samples.subarray(k,k+count),i*count)
  }
  return out
}

// Interpolate the actual trajectory rather than slowing each frequency
// separately. The replay has one time axis for all the partials of a chord.
export function snapshot({samples,n},offset){
  const out=new Float32Array(count)
  const p=Math.max(0,Math.min(n-1,offset)),j=Math.floor(p),s=p-j
  const a=Math.max(0,j-1)*count,b=j*count,c=Math.min(n-1,j+1)*count,d=Math.min(n-1,j+2)*count
  for(let i=0;i<count;i++){
    const f=samples[b+i],g=samples[c+i],e=samples[a+i],h=samples[d+i]
    out[i]=f+.5*s*(g-e+s*(2*e-5*f+4*g-h+s*(3*(f-g)+h-e)))
  }
  return out
}
