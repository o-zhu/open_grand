import {physicalWave} from './offline.mjs'
import {preparedEngine} from './transport.mjs'
import {preroll} from './seek.mjs'
import {makeDSP} from './voicing.mjs'
import {mechanismImage} from './image.mjs'

self.onmessage=async({data})=>{
  try{
    if(data.prime){
      const {module,scale,fit,rate}=data
      const image=mechanismImage(module,makeDSP(module,scale,rate,fit).d,rate)
      self.postMessage(image,[image.data.buffer,image.spans.buffer])
      return
    }
    if(data.seek){
      const state=preroll(preparedEngine(data,data.rate),data)
      self.postMessage(state,[state.memory,state.luneMemory].filter(Boolean))
      return
    }
    self.postMessage(await physicalWave(data,done=>self.postMessage({done})))
  }catch(error){
    self.postMessage({error:error.message||String(error)})
  }
}
