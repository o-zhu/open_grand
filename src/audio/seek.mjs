import {Engine} from './engine.mjs'

// Solve the preceding music away from the audio thread. Transfer only
// the in-memory state of this module, never a recording or a score file.
// A worklet boundary on or just before the target keeps the integrator
// aligned and includes a strike exactly at the requested score time.
export function prepareSeek(data){
  return preroll(new Engine(data.module,data.scale,data.rate,undefined,data.lune),data)
}

export function preroll(engine,{lune,part,rate,events,start,value,held={},watching=false}){
  engine.apply(value)
  engine.watch(watching)
  for(const cc of [64,66,67])engine.pedals[cc]=+held[cc]||0
  const end=Math.floor(start*rate/128)*128
  const begin=Math.max(0,end-128*Math.ceil(rate*(lune||part==='mechanism'?8:3.5)/128))
  engine.scheduleFrom(events,begin/rate)
  const L=new Float32Array(4096),R=new Float32Array(4096)
  while(engine.clock<end)engine.render(L,R,0,Math.min(L.length,end-engine.clock))
  const {clock,origin,index,scorePedals,pedals,keys,synth}=engine
  // A sleeping mechanism has no state to restore. If the display was
  // enabled meanwhile, the receiving engine can wake it from the keys.
  return {active:engine.active,rate,clock,origin,index,scorePedals,pedals,keys,
    memory:engine.active?synth.d.memory.buffer.slice(0):null,luneMemory:engine.lune?.snapshot()}
}
