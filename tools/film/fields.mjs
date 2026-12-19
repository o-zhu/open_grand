// Replay each score from its first sample. The film uses the same plate,
// projection and color scale as the player, with short exposures held at
// selected attacks so that the nodal lines survive at video frame rates.
import {mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {capture,magnitude} from './plate-samples.mjs'
import {performanceAtSource} from './source.mjs'
import {frames,tracks,pivot,fps,filmScore} from './timeline.mjs'

const points=106*72, dt=1/fps
const up=1-Math.exp(-dt/.016),down=1-Math.exp(-dt/.097)
const persistence=Math.exp(-dt/.026)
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

for(const {piece,offset} of tracks){
  const begin=piece==='debussy'?0:Math.round(pivot*fps),end=begin?frames:Math.round(pivot*fps)
  const preroll=begin?begin-2*fps:0
  const start=performance.now()
  const song=performanceAtSource(piece,filmScore)
  const at=capture(song,Math.floor(offset+preroll*dt-.024),Math.ceil(offset+end*dt))
  const keys=exposures[piece].map(time=>{
    const {values:image,ceiling}=magnitude(at,time)
    for(let p=0;p<points;p++)image[p]/=ceiling
    return {time,image}
  })
  const out=new Uint16Array((end-begin)*points),field=new Float32Array(points)
  let ceiling=2e-8,largest=0,light=0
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
    let brightest=0
    for(let p=0;p<points;p++){
      const v=field[p]*gain
      const current=w?key.image[p]*w:0,previous=last?prior.image[p]*last:0
      out[base+p]=Math.round((v*(1-w-last)+current+previous)*65535)
      brightest=Math.max(brightest,out[base+p])
    }
    // After a long rest the adaptive scale can illuminate the whole board
    // in one video frame. Ease the rise in brightness with a single 26 ms
    // exposure curve, preserving every point's relative displacement.
    light=brightest-(brightest-light)*persistence
    if(light<brightest){
      const exposure=light/brightest
      for(let p=base;p<base+points;p++)out[p]=Math.round(out[p]*exposure)
    }
    if(frame%300===0)console.log(piece,frame,peak.toExponential(4),((performance.now()-start)/1000).toFixed(1)+' s')
  }
  assert(largest>1e-10)
  writeFileSync(dir+'/'+piece+'.u16',out)
}
