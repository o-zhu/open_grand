import {mechanismFromImage} from './image.mjs'
import {PlateCapture} from './plate-capture.mjs'
import {calls} from './display-link.mjs'

// Every command comes from the musical renderer, including the exact
// sub-block boundaries at key and pedal transitions. Never pace by timer.
self.onmessage=({data:{port,module,image,rate}})=>{
  const {d}=mechanismFromImage(module,image,rate)
  const energy=new Float32Array(40)
  const tap=new PlateCapture(d,rate,msg=>port.postMessage(msg,[msg.samples.buffer]))
  const methods=calls.map(key=>d[key])
  port.onmessage=({data})=>{
    if(data.samples){tap.recycle(data.samples);return}
    if(data.memory){
      new Uint8Array(d.memory.buffer).set(new Uint8Array(data.memory))
      return
    }
    if(data.id!==undefined){tap.set(data.id);return}
    const {commands,end,final,inspect,frames}=data
    for(let i=0;i<commands.length;){
      const size=commands[i++]
      if(size>0)d.render(size)
      else{
        const fn=methods[-size-1]
        fn(...commands.slice(i,i+fn.length));i+=fn.length
      }
    }
    if(inspect){
      for(let i=0;i<40;i++)energy[i]=d.boardEnergy(i)
      port.postMessage({type:'board',energy})
    }
    if(tap.id&&end!==undefined)tap.read(end,final)
    port.postMessage({type:'ack',frames,silent:!!d.quiet()})
  }
}
