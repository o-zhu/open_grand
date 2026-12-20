// A one-way copy of the plate's signed state. The renderer never waits
// for a free packet. If the page falls behind, send only fresh history.
export const packetRows=48
export class PlateCapture {
  constructor(dsp,rate,send,slots=5){
    this.d=dsp
    this.rate=rate
    this.send=send
    this.length=dsp.plateLength()
    this.modes=dsp.plateModes()
    this.step=dsp.plateStep()
    this.pool=[]
    this.slots=slots
    this.id=0
  }
  set(id){
    this.id=id
    this.cursor=0
    this.lastClock=0
    this.lastEnd=-Infinity
    const start=this.d.plateWatch(+!!id)
    if(!id)return
    if(!this.ring){
      this.ring=new Float32Array(this.d.memory.buffer,start,this.length*this.modes)
      for(let i=0;i<this.slots;i++)this.pool.push(new Float32Array(this.ring.length))
    }
  }
  recycle(buf){
    if(buf.length===this.ring?.length&&this.pool.length<this.slots)this.pool.push(buf)
  }
  read(end,flush=false){
    if(!this.id)return
    const clock=this.d.plateFrames()>>>0
    // Chrome occasionally reports the previous quantum's timestamp twice.
    // If samples advanced, stamp that block by its actual duration. Leave
    // forward jumps (including idle time between notes) for history.reset.
    if(end===this.lastEnd&&clock>this.lastClock)end+=(clock-this.lastClock)/this.rate
    this.lastClock=clock
    this.lastEnd=end
    const rows=Math.floor(clock/this.step)
    if(rows<this.cursor)this.cursor=0
    if(!this.pool.length||rows===this.cursor||(!flush&&rows-this.cursor<packetRows))return
    const count=Math.min(this.length,rows-this.cursor)
    const off=(rows-count)%this.length*this.modes
    const samples=this.pool.pop(),size=count*this.modes
    const n=Math.min(size,this.ring.length-off)
    samples.set(this.ring.subarray(off,off+n))
    if(n<size)samples.set(this.ring.subarray(0,size-n),n)
    this.cursor=rows
    this.send({type:'plate',id:this.id,modes:this.modes,dt:this.step/this.rate,
      time:end-clock%this.step/this.rate,first:rows-count,count,samples})
  }
}
