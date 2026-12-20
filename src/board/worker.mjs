// There is never a queue of old pictures. The page requests a new
// projection only when the previous picture is back on the main thread.
import {makeBasis,projector} from './projection.mjs'
import {decodeGrid} from './unpack.mjs'
import {gpuProjector} from './gpu.mjs'

let project,accelerate
self.onmessage=({data})=>{
  if(data.module){
    const grids=decodeGrid(data.map)
    const basis=makeBasis(data.map.frequencies,i=>grids[i])
    project=projector(data.module,basis)
    self.postMessage({ready:true})
    gpuProjector(basis,project).then(run=>{accelerate=run}).catch(()=>{})
    return
  }
  const start=performance.now()
  function finish(field){
    const values=field??project(data.samples,data.signed)
    self.postMessage({values,elapsed:performance.now()-start},[values.buffer])
  }
  if(accelerate&&!data.signed)accelerate(data.samples).then(finish)
  else finish()
}
