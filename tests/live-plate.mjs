// Numerical checks on the shipped synthesizer, packet path and SIMD projector.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Engine} from '../src/audio/engine.mjs'
import {PlateCapture} from '../src/audio/plate-capture.mjs'
import {scale} from '../src/audio/scale.mjs'
import {HIT,KEY,UP,PEDAL,settings} from '../src/audio/sequence.mjs'
import {prepareSeek} from '../src/audio/seek.mjs'
import modes from '../src/audio/residues.json' with {type:'json'}
import {frequencies,liveGrid} from '../src/board/live-grid.mjs'
import {PlateHistory,selectFrames,snapshot} from '../src/board/history.mjs'
import {makeBasis,projector} from '../src/board/projection.mjs'

const wasm=file=>new WebAssembly.Module(readFileSync(new URL('../src/'+file,import.meta.url)))
const module=wasm('audio/physical.wasm'), rate=48000, N=176
const project=projector(wasm('board/project.wasm'),makeBasis(frequencies,liveGrid))
const engine=new Engine(module,scale,rate), control=new Engine(module,scale,rate)
const d=engine.synth.d, step=d.plateStep(), dt=step/rate
assert.equal(d.plateModes(),N)
assert.equal(dt,1/8000)
const keys=[48,60,64,67,108]
const events=[[0,PEDAL,64,1],...keys.map(m=>[0,HIT,m,2]),[.013,KEY,72],
  ...keys.map(m=>[.052,UP,m]),[.134,PEDAL,64,0],[.19,UP,72]]
for(const e of [engine,control])e.scheduleFrom(events)

// Independent read-only view of core.c's Resonators {c,s,gainL,gainR,q,p}.
// Identify the bank by all 176 pole pairs, without assuming a linker address
// or using the tap as its own reference. Verify q and p against boardEnergy.
const floats=new Float32Array(d.memory.buffer)
const offset=i=>24*Math.floor(i/4)+i%4
const poles=modes.map(({hz,loss})=>{
  const r=Math.exp(-loss/rate), a=2*Math.PI*hz/rate
  return [r*Math.cos(a),r*Math.sin(a)]
})
const banks=[]
for(let j=0;j<=floats.length-6*N;j+=4){
  if(Math.abs(floats[j]-poles[0][0])>1e-6)continue
  if(poles.every(([c,s],i)=>Math.abs(floats[j+offset(i)]-c)<1e-6&&
    Math.abs(floats[j+offset(i)+4]-s)<1e-6))banks.push(j)
}
assert.equal(banks.length,1,'Expected one bank of loaded plate resonators')
function directQ(){
  const values=new Float32Array(N)
  for(let i=0;i<N;i++){
    const k=banks[0]+offset(i), q=floats[k+16], p=floats[k+20]
    const norm=q*q+p*p
    assert(Math.abs(norm-d.boardEnergy(i))<=2e-7*norm+1e-36)
    values[i]=q
  }
  return values
}

const packets=[], history=new PlateHistory()
const tap=new PlateCapture(d,rate,message=>{
  packets.push(structuredClone(message,{transfer:[message.samples.buffer]}))
},1)
let frames=0, audible=false
function render(n,flush=false,clockLag=0){
  const out=()=>[new Float32Array(n),new Float32Array(n)]
  const pcm=out(),ref=out()
  engine.render(...pcm)
  control.render(...ref)
  frames+=n
  tap.read((frames-clockLag)/rate,flush)
  for(let ch=0;ch<2;ch++){
    assert(Buffer.from(pcm[ch].buffer).equals(Buffer.from(ref[ch].buffer)),'PCM changed')
    audible||=pcm[ch].some(v=>Math.abs(v)>.00001)
  }
}
function accept(gap){
  assert.equal(packets.length,1)
  const packet=packets.shift()
  assert.equal(history.push(packet),gap)
  tap.recycle(packet.samples)
  return packet
}

// Observe every sampled instant directly for several hundred rows. A second
// trial below uses normal worklet and compatibility sizes, without splitting.
tap.set(1)
const raw=new Float32Array(384*N)
for(let j=0;j<384;j++){
  render(step)
  raw.set(directQ(),j*N)
  if(packets.length)accept(!history.size)
}
assert(audible)
const clip=history.window(frames/rate,.024)
assert.equal(clip.n,192)
assert.deepEqual(clip.samples,raw.subarray(192*N))
assert.deepEqual(history.window(frames/rate,1).samples,raw)
assert(clip.samples.some((v,i)=>i%N===175&&v>0))
assert(clip.samples.some((v,i)=>i%N===175&&v<0))

// Scalar double-precision reference using the original signed shapes and
// audio frequencies. Do not use makeBasis, the transposed tiles or field RMS.
const shapes=modes.map((_,i)=>liveGrid(i))
const points=[0,21*106+22,36*106+39,48*106+66,53*106+25]
for(const i of [0,39,40,107,108,174,175]){
  const g=shapes[i]
  points.push(g.reduce((best,v,p)=>Math.abs(v)>Math.abs(g[best])?p:best,0))
}
let worst=0
function check(samples,signed=false){
  const out=project(samples,signed), rows=samples.length/N
  assert.equal(out.length,106*72)
  assert(out.every(v=>Number.isFinite(v)&&(signed||v>=0)))
  let peak=0,error=0
  for(const p of points){
    let total=0
    for(let j=0;j<rows;j++){
      let u=0
      for(let i=0;i<N;i++)u+=shapes[i][p]*samples[j*N+i]/(2*Math.PI*modes[i].hz)
      total+=signed?u:u*u
    }
    const ref=signed?total:Math.sqrt(total/rows)
    peak=Math.max(peak,Math.abs(ref))
    error=Math.max(error,Math.abs(ref-out[p]))
  }
  assert(peak>0&&error<peak*3e-6,'Field discrepancy '+error/peak)
  worst=Math.max(worst,error/peak)
  return out
}
for(const n of [192,191,33,17,1])check(clip.samples.subarray(0,n*N))
assert.deepEqual(snapshot(clip,-1),clip.samples.subarray(0,N))
assert.deepEqual(snapshot(clip,clip.n),clip.samples.subarray(-N))
for(const j of [1,73,189]){
  const row=k=>clip.samples.subarray(k*N,(k+1)*N)
  assert.deepEqual(snapshot(clip,j),row(j))
  const half=snapshot(clip,j+.5)
  const [a,b,c,e]=[j-1,j,j+1,j+2].map(row)
  for(let i=0;i<N;i++)assert.equal(half[i],Math.fround((9*(b[i]+c[i])-a[i]-e[i])/16))
  check(half,true)
}
const sparse=selectFrames(clip,32,73)
for(let j=0;j<32;j++){
  const row=sparse.subarray(j*N,(j+1)*N)
  assert(Array.from({length:6},(_,k)=>6*j+k).some(k=>
    row.every((q,i)=>q===clip.samples[k*N+i])))
}
check(sparse)

// Modes 175 and 176 must cancel at a chosen point in one phase and
// reinforce in the other. Summing squared modal contributions fails here.
const a=shapes[174],b=shapes[175]
const p=a.reduce((j,v,k)=>Math.abs(v*b[k])>Math.abs(a[j]*b[j])?k:j,0)
const q=new Float32Array(N)
q[174]=1
q[175]=-a[p]*modes[175].hz/(b[p]*modes[174].hz)
const cancelled=check(q)[p]
q[175]*=-1
const reinforced=check(q)[p]
assert(reinforced>0&&cancelled<1e-6*reinforced)
const alternating=new Float32Array(33*N)
for(let j=0;j<33;j++)alternating.set(q.map(x=>j%2?-x:x),j*N)
assert(Math.abs(check(alternating)[p]/reinforced-1)<1e-6)
assert(project(new Float32Array(N)).every(v=>v===0))

// Hold the only packet across an overrun. Compare the recovered tail with
// direct observations on both sides of the synthesizer's ring boundary.
tap.set(2)
for(let i=0;i<3;i++)render(128)
assert.equal(packets.length,1)
assert.deepEqual(packets[0].samples.subarray(63*N,64*N),directQ())
const tail=new Float32Array(d.plateLength()*N)
for(let i=-17;i<d.plateLength();i++){
  render(step)
  if(i>=0)tail.set(directQ(),i*N)
}
assert.equal(accept(true).count,64)
tap.read(frames/rate,true)
const fresh=accept(true)
assert.equal(fresh.first,81)
assert.deepEqual(fresh.samples,tail)
assert.equal(history.size,d.plateLength())
assert(Math.abs(fresh.time-frames/rate)<1e-12)

// A prepared seek replaces the entire engine memory. Re-arm as the audio
// worklet does, then compare all stereo samples through sustained releases.
const start=.041, state=prepareSeek({module,rate,scale,events,start,value:settings})
for(const e of [engine,control])e.scheduleFrom(events,start,state)
tap.set(3)
for(let i=0;i<12;i++){
  render(1024,true)
  const packet=accept(!i)
  assert.equal(packet.id,3)
  assert(Math.abs(packet.time-(frames-d.plateFrames()%step)/rate)<1e-12)
  if(!((i+1)%3))assert.deepEqual(packet.samples.subarray((packet.count-1)*N,packet.count*N),directQ())
}
tap.set(0)
render(1024,true)
assert.equal(packets.length,0)
assert.equal(d.plateFrames(),0)

// Re-enable during playback. Live gestures share the same tap as the score.
// At 48 kHz every third render quantum ends exactly on a sampled instant.
tap.set(4)
for(const e of [engine,control])e.send([[0,KEY,58],[.003,HIT,58,1.7],
  [.003,HIT,71,2.1],[.085,UP,58],[.118,UP,71]])
for(let i=0;i<96;i++){
  // Repeat a timestamp on an outgoing packet, as observed in a long
  // Chrome performance. Neither that packet nor its successor may reset.
  render(128,false,i===17?128:0)
  if((i+1)%3)continue
  const packet=accept(i===2)
  assert(Math.abs(packet.time-frames/rate)<1e-12)
  assert.equal(packet.first,(i-2)*128/step)
  assert.equal(packet.count,64)
  assert.deepEqual(packet.samples.subarray(63*N,64*N),directQ())
}
assert.equal(history.size,2048)

// Wrap the longer speaker-latency ring with non-dividing packets, then
// query both sides of its wrap and between sample boundaries.
history.reset()
const size=233, total=size*37
const ramp=Float32Array.from({length:total*N},(_,i)=>i%2?-i:i)
for(let first=0;first<total;first+=size){
  const end=first+size
  assert.equal(history.push({id:4,dt,first,time:end*dt,count:size,modes:N,
    samples:ramp.subarray(first*N,end*N)}),!first)
}
assert.equal(history.size,8192)
assert.equal(history.window((total-8192)*dt,.024),null)
for(const end of [total,8250,8192,8189,total-8192+103]){
  const w=history.window((end+.4)*dt,.024)
  assert(Math.abs(w.time-end*dt)<1e-12)
  assert.deepEqual(w.samples,ramp.subarray(Math.max(end-192,total-8192)*N,end*N))
}
for(const [first,time,id] of [[total,3,4],[total+1,3+dt,5],[0,3+2*dt,5]]){
  assert(history.push({id,dt,first,time,count:1,modes:N,samples:q}))
  assert.deepEqual(history.window(time,1).samples,q)
}
console.log('All 176 signed states, projection and history passed. Worst error / spatial peak',
  worst,'cancellation / reinforcement',cancelled/reinforced,'bit-identical stereo frames',frames)
