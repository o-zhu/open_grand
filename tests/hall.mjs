// An isolated room impulse measures the implemented decay rather than
// inferring it from feedback coefficients or the sustained piano tone.
import assert from 'node:assert/strict'
import {isolated} from './probe.mjs'
import {galleryPaths,spatialWeights,hall} from '../src/audio/hall.mjs'
import {scale} from '../src/audio/scale.mjs'
const d=isolated('hall')
const paths=galleryPaths()
assert.equal(paths.length,264)
const delay=paths.map(p=>p.time)
for(const p of scale){
  const weights=spatialWeights(p.bridge)
  assert.ok(Math.abs(weights.reduce((sum,w)=>sum+w*w,0)-1)<1.e-12)
  assert.ok(weights.every(w=>w>=0&&w<=1))
}
const setup=rate=>{
  d.init(rate)
  hall(d,scale)
  d.controls(1,0,1)
  assert.equal(d.reflectionPathCount(),264)
}
function impulse(rate,room){
  setup(rate)
  d.spaceType(room)
  const left=new Float32Array(d.memory.buffer,d.output(0),1024)
  const right=new Float32Array(d.memory.buffer,d.output(1),1024)
  const size=Math.ceil(4*rate/1024)*1024
  const x=new Float64Array(size),y=new Float64Array(size)
  for(let offset=0;offset<size;offset+=1024){
    d.responseBlock(1024,+!offset)
    x.set(left,offset);y.set(right,offset)
  }
  assert(x[0]===1&&y[0]===1)
  assert(x.every(Number.isFinite)&&y.every(Number.isFinite))
  return [x,y]
}
function estimate(room,rate,hz){
  // Single octave-band biquad. Backward integrated squared pressure in
  // both channels. Fit the -10 to -35 dB part of the diffuse decay.
  const w=2*Math.PI*hz/rate,a=Math.sin(w)/(2*Math.SQRT2)
  const b=a/(1+a),c=2*Math.cos(w)/(1+a),e=(a-1)/(1+a)
  const y=new Float64Array(room[0].length)
  for(const x of room){
    let u=0,v=0
    for(let j=0;j<y.length;j++){
      const q=b*(x[j]-(x[j-2]||0))+c*u+e*v
      y[j]+=q*q;v=u;u=q
    }
  }
  for(let j=y.length-2;j>=0;j--)y[j]+=y[j+1]
  let n=0,sx=0,sy=0,xx=0,xy=0
  for(let j=0;j<y.length;j++){
    const db=10*Math.log10(y[j]/y[0])
    if(db> -10||db< -35)continue
    const t=j/rate
    n++;sx+=t;sy+=db;xx+=t*t;xy+=t*db
  }
  return -60*(n*xx-sx*sx)/(n*xy-sx*sy)
}
let rows=[]
for(const rate of [44100,48000,96000,192000]){
  for(const room of [0,1]){
    const xy=impulse(rate,room)
    const [low,mid,high]=[250,1000,6000].map(f=>+estimate(xy,rate,f).toFixed(3))
    rows.push({rate,room,low,mid,high})
    assert(low>2&&low<3&&mid>1.1&&mid<low&&high>.6&&high<mid)
    if(room===1)for(const k of ['low','mid','high'])assert(rows.at(-1)[k]>rows.at(-2)[k])
  }
  // Do not mistake ring wraps for startup, or resurrect stale sound.
  d.reset();d.spaceType(1);d.responseBlock(1024,1)
  for(let k=1;k<16;k++)d.responseBlock(1024,0)
  d.spaceType(0)
  assert.equal(d.fieldMix(),1)
  for(let k=0;k<Math.ceil(.5*rate/1024)+16;k++)d.responseBlock(1024,0)
  assert.equal(d.fieldMix(),0)
  assert.equal(d.stored(),0)
}
console.log(JSON.stringify({first:Math.min(...delay),last:Math.max(...delay),paths:paths.length,decays:rows}))
