// Check the room in isolation and with a short unpedalled gesture.
// The hall probe compiles the same C signal path as the performance.
import assert from 'node:assert/strict'
import {isolated} from './probe.mjs'
import {hall} from '../src/audio/hall.mjs'
import {prepare} from '../src/audio/voicing.mjs'
import {scale,blows} from '../src/audio/scale.mjs'
import {settings} from '../src/audio/sequence.mjs'
import fit from '../src/audio/model.json' with {type:'json'}

const d=isolated('hall'),rate=48000
const stereo=[0,1].map(ch=>new Float32Array(d.memory.buffer,d.output(ch),1024))
const db=(a,b)=>10*Math.log10(a/b)
const energy=(xy,from=0,to=xy[0].length)=>xy.reduce((sum,x)=>{
  for(let j=from;j<to;j++)sum+=x[j]*x[j]
  return sum
},0)
function capture(frames,block,step){
  const xy=stereo.map(()=>new Float32Array(frames))
  for(let first=0;first<frames;first+=block){
    const n=Math.min(frames-first,block)
    step(n,first)
    for(let ch=0;ch<2;ch++)xy[ch].set(stereo[ch].subarray(0,n),first)
  }
  return xy
}
function impulse(room,mix,frames){
  d.spaceType(room);d.reset();d.controls(mix,0,1)
  return capture(frames,1024,(n,t)=>d.responseBlock(n,+!t))
}
// Catch the short cross-feed as well as a leaking diffuse tail. Check a
// live mute with history in the lines, then a new attack after reset.
for(const hz of [44100,48000,96000,192000]){
  d.init(hz);hall(d,scale)
  for(const room of [0,1]){
    const loud=impulse(room,1,hz/4)
    assert(energy(loud,Math.floor(hz/8))>0)
    d.controls(0,0,1)
    assert.equal(energy(capture(Math.floor(hz/8),1024,n=>d.responseBlock(n,0))),0)
    const dry=impulse(room,0,hz/2)
    for(const x of dry)assert.equal(x[0],1)
    assert.equal(energy(dry,1),0)
  }
}
// Three cascaded bandpass sections give an approximately octave-wide
// analysis window. Compare the isolated return with the direct impulse
// through the same filter, including its startup transient.
function band(xy,hz){
  const w=2*Math.PI*hz/rate,a=Math.sin(w)*.7
  const b=a/(1+a),c=2*Math.cos(w)/(1+a),e=(a-1)/(1+a)
  return xy.map(x=>{
    let y=Float64Array.from(x)
    for(let k=0;k<3;k++){
      for(let j=y.length-1;j>=2;j--)y[j]-=y[j-2]
      let u=0,v=0
      for(let j=0;j<y.length;j++){
        y[j]=b*y[j]+c*u+e*v
        v=u;u=y[j]
      }
    }
    return y
  })
}
d.init(rate);hall(d,scale)
const mix=settings.mix,frames=rate*2
const wet=amount=>impulse(1,amount,frames).map(x=>{x[0]=0;return x})
const direct=impulse(1,0,frames),room=wet(mix),full=wet(1)
const ratio=hz=>db(energy(band(room,hz)),energy(band(direct,hz)))
const returns=Object.fromEntries([125,250,500,1000,4000].map(hz=>[hz,ratio(hz)]))
assert(returns[125]>-17&&returns[125]<returns[250]&&returns[250]<returns[500])
assert(returns[500]<-9&&returns[1000]>returns[500]&&returns[4000]>-14)
assert(db(energy(full),energy(room))>8)

prepare(d,scale,rate,fit)
d.voicing(settings.voice)
function chord(keys,amount){
  d.spaceType(1);d.reset();d.controls(amount,settings.mechanical,settings.gain)
  for(const m of keys)d.hit(m-21,blows[75])
  return capture(rate,128,(n,t)=>{
    if(t===13440)for(const m of keys)d.up(m-21) // 280 ms
    d.render(n)
  })
}
const strikes=[]
for(const keys of [[56],[68],[36,48,55,60,64,72],[53,59,62,69,76,84]]){
  const a=chord(keys,0),b=chord(keys,mix)
  const attack=db(energy(b,0,1344),energy(a,0,1344))
  const after=db(energy(b,19680,21120),energy(b,0,13440)*30/280)
  assert(Math.abs(attack)<1)
  assert(after> -45&&after< -8)
  strikes.push({keys,attack,after})
}
console.log(JSON.stringify({mix,returns,strikes},(_,x)=>typeof x==='number'?+x.toFixed(2):x))
