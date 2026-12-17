import {listening} from './listening.mjs'
import {sampleRate} from './examples.mjs'
import {spectrogram} from './spectrogram.mjs'

const ready=fetch('./physical.wasm').then(r=>r.arrayBuffer())
  .then(b=>WebAssembly.compile(b)).then(listening)
const bank=new Map()
let serial=0
self.onmessage=async({data})=>{
  const ticket=++serial
  const {version,selection,velocity,track,request,depth}=data
  try {
    const render=await ready
    if(ticket!==serial)return
    const get=i=>{
      const key=[version,selection,velocity,i,depth].join('/')
      if(bank.has(key))return bank.get(key)
      const note=render(selection,velocity,version,i,depth)
      if(bank.size===8)bank.delete(bank.keys().next().value)
      bank.set(key,note)
      return note
    }
    const full=get(-1),note=get(track)
    if(data.spectrum&&!note.image)note.image=spectrogram(note.left,note.right,sampleRate)
    // Keep the working cache in the worker for immediate comparisons.
    postMessage({note,fullRms:full.rms,request})
  } catch(e) {
    postMessage({error:String(e),request})
  }
}
