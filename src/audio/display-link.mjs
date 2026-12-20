import {packetRows} from './plate-capture.mjs'

// An ordered stream of block lengths and controls. The renderer never
// waits for the optional plate solve, even if a worker is suspended.
// A positive word renders that many frames. Negative words identify
// fixed-arity WASM calls with the original arguments immediately following.
export const calls=['layers','spaceType','shiftStop','voicing','liveControls','controls',
  'reset','pedal','settleTray','down','up','hit','keybed','backcheck']

export function displayLink(port,native,rate,send){
  let pending=0,silent=false,failed=false,clock=0,read=0,plate=0,frames=0
  const stride=native.plateStep()
  const commands=[]
  const link={
    // Prepared images are transferred as a whole, with the original
    // mechanism's size check but no second copy on the audio thread.
    memory:native.memory,
    quiet:()=>silent&&(!link.audible||native.quiet()),
    render(size){
      commands.push(size);clock+=size;frames+=size
      if(link.audible)native.render(size)
    },
    restore(memory){
      flush()
      port.postMessage({memory},[memory])
    },
    set(id){flush();clock=read=0;plate=id;port.postMessage({id})},
    close(){port.close()},
    recycle(samples){port.postMessage({samples},[samples.buffer])},
    tick(end,inspect,final){
      // Favour a fresh local observation over a growing backlog.
      const overdue=pending>rate*.18||failed
      const rows=Math.floor(clock/stride)
      const capture=plate&&rows-read>=packetRows
      if(!overdue&&(inspect||final||capture)){
        flush(end,inspect,final)
        if(capture||final)read=rows
      }
      return !overdue
    }
  }
  for(const [i,key] of calls.entries()){
    link[key]=(...args)=>{
      commands.push(-i-1,...args)
      if(link.audible)native[key](...args)
    }
  }
  function flush(end,inspect,final){
    if(!commands.length&&end===undefined)return
    pending+=frames
    port.postMessage({commands,frames,end,inspect,final})
    frames=0
    commands.length=0
  }
  port.onmessage=({data})=>{
    if(data.type==='ack'){pending-=data.frames;silent=data.silent}
    else send(data)
  }
  port.onmessageerror=()=>{failed=true}
  return link
}
