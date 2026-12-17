// Run the piano, including every note before each excerpt. Read the same
// output ring and 176 signed bending shapes as the Live soundboard view.
// A frame uses 24 ms of the field before the centre of its exposure.
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {scale} from '../../src/audio/scale.mjs'
import {concertPreset,plan} from '../../src/audio/sequence.mjs'
import {laboratory} from '../../src/audio/analysis.mjs'
import {Engine} from '../../src/audio/engine.mjs'
import {frequencies,liveGrid} from '../../src/board/live-grid.mjs'
import {makeBasis,projector} from '../../src/board/projection.mjs'
import {frames,tracks,pivot,fps} from './timeline.mjs'
import assert from 'node:assert/strict'

const wasm=p=>new WebAssembly.Module(readFileSync(p))
const module=wasm('src/audio/physical.wasm')
laboratory(module).voicing(concertPreset.voice)
const project=projector(wasm('src/board/project.wasm'),makeBasis(frequencies,liveGrid))
const rate=48000, points=106*72, dt=1/fps
const up=1-Math.exp(-dt/.016),down=1-Math.exp(-dt/.097)
const L=new Float32Array(16384),R=L.slice()
const dir='private/film'
mkdirSync(dir,{recursive:true})
for(const {piece,offset} of tracks){
  const sampler=new Engine(module,scale,rate), {d}=sampler.synth
  sampler.apply({...concertPreset,lune:true})
  const song=plan(JSON.parse(readFileSync('private/lab/'+piece+'.json')))
  sampler.scheduleFrom(song.events,0,null,{64:concertPreset.sustain})
  const begin=piece==='debussy'?0:Math.round(pivot*fps),end=begin?frames:Math.round(pivot*fps)
  const bands=d.plateModes(),rows=d.plateLength(),stride=d.plateStep()
  const valid=Math.round(.024*rate/stride)
  assert.equal(bands,176)
  assert(valid<=rows)
  const samples=new Float32Array(valid*bands),field=new Float32Array(points)
  const out=new Uint16Array((end-begin)*points)
  function advance(frame){
    const target=Math.round((offset+(frame+.5)*dt)*rate)
    while(sampler.clock<target)sampler.render(L,R,0,Math.min(L.length,target-sampler.clock))
  }
  // Warm up the peak follower and color scale for two seconds off screen.
  const preroll=begin-2*fps
  advance(preroll-3)
  const ring=new Float32Array(d.memory.buffer,d.plateWatch(1),rows*bands)
  let ceiling=2e-8,largest=0
  const start=performance.now()
  for(let frame=preroll;frame<end;frame++){
    advance(frame)
    const n=Math.floor(d.plateFrames()/stride)
    assert(n>=valid)
    const index=((n-valid)%rows)*bands
    const count=Math.min(samples.length,ring.length-index)
    samples.set(ring.subarray(index,index+count))
    if(count<samples.length)samples.set(ring.subarray(0,samples.length-count),count)
    const value=project(samples)
    let peak=0
    for(let p=0;p<points;p++){
      field[p]+=(value[p]-field[p])*(value[p]>field[p]?up:down)
      peak=Math.max(peak,field[p])
    }
    assert(Number.isFinite(peak))
    largest=Math.max(largest,peak)
    ceiling=Math.max(2e-8,peak*1.025,ceiling*Math.exp(-dt/.285))
    if(frame<begin)continue
    const gain=(.5+.5*Math.min(1,(peak/1.1e-6)**.30))/ceiling
    const base=(frame-begin)*points
    for(let p=0;p<points;p++)out[base+p]=Math.round(field[p]*gain*65535)
    if(frame%300===0)console.log(piece,frame,peak.toExponential(4),((performance.now()-start)/1000).toFixed(1)+' s')
  }
  assert(largest>1e-10)
  writeFileSync(dir+'/'+piece+'.u16',out)
}
