import {physicalWave} from './offline.mjs'
import {prepareSeek} from './seek.mjs'

self.onmessage=async({data})=>{
  try{
    if(data.seek){
      const state=prepareSeek(data)
      self.postMessage(state,[state.memory,state.luneMemory].filter(Boolean))
      return
    }
    self.postMessage(await physicalWave(data,done=>self.postMessage({done})))
  }catch(error){
    self.postMessage({error:error.message||String(error)})
  }
}
