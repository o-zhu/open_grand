import {scale} from '../../src/audio/scale.mjs'
import {concertPreset,plan} from '../../src/audio/sequence.mjs'
import {laboratory} from '../../src/audio/analysis.mjs'
import {Engine} from '../../src/audio/engine.mjs'
import {frequencies,liveGrid} from '../../src/board/live-grid.mjs'
import {makeBasis,projector} from '../../src/board/projection.mjs'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const wasm=p=>new WebAssembly.Module(readFileSync(p))
const module=wasm('src/audio/physical.wasm')
laboratory(module).voicing(concertPreset.voice)
const project=projector(wasm('src/board/project.wasm'),makeBasis(frequencies,liveGrid))
const rate=48000
const L=new Float32Array(16384),R=L.slice()

// Read only the scores prepared from this release. Apply any film-only
// changes before scheduling both the mechanism and the plate.
export function performanceAtSource(piece,arrange=sheet=>sheet){
  assert(/^[a-z0-9_-]+$/.test(piece),'Invalid piece ID')
  const sheet=JSON.parse(readFileSync('private/lab/'+piece+'.json'))
  assert.equal(sheet.id,piece,'Unknown performance')
  return {...plan(arrange(sheet)),duration:sheet.duration}
}

export function capture(song,from,to){
  assert(Number.isInteger(from)&&Number.isInteger(to)&&from>=0&&from<to)
  const sampler=new Engine(module,scale,rate), {d}=sampler.synth
  sampler.apply({...concertPreset,lune:true})
  sampler.scheduleFrom(song.events,0,null,{64:concertPreset.sustain})
  const bands=d.plateModes(),rows=d.plateLength(),stride=d.plateStep()
  assert.deepEqual([bands,rows,stride],[176,256,6])
  const ring=new Float32Array(d.memory.buffer,d.plateWatch(1),rows*bands)
  const hz=rate/stride,base=from*hz,buffer=new Float32Array((to-from)*hz*bands)
  let next=base
  // The regular 128-sample kernel boundaries are preserved across the pickup.
  while(sampler.clock<to*rate){
    const block=sampler.clock+L.length<=from*rate?L.length:rows*stride
    sampler.render(L,R,0,block)
    assert.equal(d.plateFrames(),sampler.clock)
    const end=Math.min(to*hz,Math.floor(sampler.clock/stride))
    assert(end-next<=rows)
    while(next<end){
      const pos=next%rows,n=Math.min(rows-pos,end-next)
      buffer.set(ring.subarray(pos*bands,(pos+n)*bands),(next-base)*bands)
      next+=n
    }
  }
  assert.equal(next,to*hz)
  return (time,single=false)=>{
    const end=(single?Math.round(time*hz):Math.floor(time*hz))-base
    const start=end-(single?1:Math.round(.024*hz))
    assert(start>=0&&end*bands<=buffer.length)
    return project(buffer.subarray(start*bands,end*bands),single)
  }
}

// An exposure uses the magnitude of the summed field. Taking the
// magnitude of each mode before summing would lose the nodal lines.
export function magnitude(at,time){
  const values=at(time,true)
  let peak=0
  for(let i=0;i<values.length;i++)peak=Math.max(peak,values[i]=Math.abs(values[i]))
  assert(Number.isFinite(peak))
  return {values,ceiling:peak>0?1.025*peak:1}
}
