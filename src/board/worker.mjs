// There is never a queue of old pictures. The page requests a new
// projection only when the previous picture is back on the main thread.
import {projector} from './projection.mjs'

let project
self.onmessage=({data})=>{
  if(data.module){
    project=projector(data.module,data.basis)
    self.postMessage({ready:true})
    return
  }
  const start=performance.now(),values=project(data.samples,data.signed)
  self.postMessage({values,elapsed:performance.now()-start},[values.buffer])
}
