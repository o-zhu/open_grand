// Replay each score from its first sample. The film uses the same plate,
// projection and color scale as the player, with short exposures held at
// selected attacks so that the nodal lines survive at video frame rates.
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {scale} from '../../src/audio/scale.mjs'
import {concertPreset,plan} from '../../src/audio/sequence.mjs'
import {laboratory} from '../../src/audio/analysis.mjs'
import {Engine} from '../../src/audio/engine.mjs'
import {frequencies,liveGrid} from '../../src/board/live-grid.mjs'
import {makeBasis,projector} from '../../src/board/projection.mjs'
import {frames,tracks,pivot,fps,filmScore} from './timeline.mjs'

const wasm=p=>new WebAssembly.Module(readFileSync(p))
const module=wasm('src/audio/physical.wasm')
laboratory(module).voicing(concertPreset.voice)
const project=projector(wasm('src/board/project.wasm'),makeBasis(frequencies,liveGrid))
const rate=48000, points=106*72, dt=1/fps
const up=1-Math.exp(-dt/.016),down=1-Math.exp(-dt/.097)
const L=new Float32Array(16384),R=L.slice()
const dir='private/film'
mkdirSync(dir,{recursive:true})

// Seconds on the full performance clock, each at a real plate sample.
const exposures={
  debussy:[23.29625,23.575,24.086,24.499375,24.9045,25.53475,26.168625,26.527,27.053875,28.783375],
  bach:[92.287375,92.68325,93.024375,93.43625,94.593125,95.3625,95.892875,96.47875,97.261125,98.551625,100.621]
}
function ease(x){
  const u=Math.max(0,Math.min(1,x))
  return u*u*(3-2*u)
}

function capture(piece,from,to){
  const sampler=new Engine(module,scale,rate), {d}=sampler.synth
  sampler.apply({...concertPreset,lune:true})
  const song=plan(filmScore(JSON.parse(readFileSync('private/lab/'+piece+'.json'))))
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

for(const {piece,offset} of tracks){
  const begin=piece==='debussy'?0:Math.round(pivot*fps),end=begin?frames:Math.round(pivot*fps)
  const preroll=begin?begin-2*fps:0
  const start=performance.now()
  const at=capture(piece,Math.floor(offset+preroll*dt-.024),Math.ceil(offset+end*dt))
  const keys=exposures[piece].map(time=>{
    const image=at(time,true)
    let peak=0
    for(let p=0;p<points;p++)peak=Math.max(peak,image[p]=Math.abs(image[p]))
    assert(peak>0)
    for(let p=0;p<points;p++)image[p]/=1.025*peak
    return {time,image}
  })
  const out=new Uint16Array((end-begin)*points),field=new Float32Array(points)
  let ceiling=2e-8,largest=0
  for(let frame=preroll;frame<end;frame++){
    const time=offset+(frame+.5)*dt,value=at(time)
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
    // Dissolve the previous exposure through the next one. The ordinary
    // short-time field continues to animate underneath each exposure.
    const i=keys.findLastIndex(k=>k.time<=time),key=keys[i],prior=keys[i-1]
    const attack=key?ease((time-key.time)/.104):0
    const decay=k=>.94*ease((1.09-(time-k.time))/.93)
    const w=key?attack*decay(key):0,last=prior?(1-attack)*decay(prior):0
    for(let p=0;p<points;p++){
      const v=field[p]*gain
      const current=w?key.image[p]*w:0,previous=last?prior.image[p]*last:0
      out[base+p]=Math.round((v*(1-w-last)+current+previous)*65535)
    }
    if(frame%300===0)console.log(piece,frame,peak.toExponential(4),((performance.now()-start)/1000).toFixed(1)+' s')
  }
  assert(largest>1e-10)
  writeFileSync(dir+'/'+piece+'.u16',out)
}
