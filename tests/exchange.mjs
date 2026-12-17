// Run with node tests/exchange.mjs. Compile the instrumented module in a
// temporary directory and test musical behavior on the shipping binary.
import assert from 'node:assert/strict'
import {isolated,src} from './probe.mjs'
import {createHash} from 'node:crypto'
import {Engine} from '../src/audio/engine.mjs'
import {prepare} from '../src/audio/voicing.mjs'
import {scale} from '../src/audio/scale.mjs'
import {KEY,HIT,UP,PEDAL} from '../src/audio/sequence.mjs'
import {mobility,termination} from '../src/audio/termination.mjs'
import {modes} from '../src/board/board.mjs'
import fit from '../src/audio/model.json' with {type:'json'}
import residues from '../src/audio/residues.json' with {type:'json'}

const hashes=Object.fromEntries(['src/audio/core.c','src/audio/physical.wasm','src/audio/voicing.mjs',
  'src/audio/model.json','src/audio/residues.json','src/audio/termination.mjs'].map(name=>
  [name,createHash('sha256').update(src(name)).digest('hex')]))

const d=isolated('exchange'), rate=48000, N=residues.length, wires=8*88, active=N+wires
assert.equal(N,176)
assert.equal(modes.length,40)
for (const [j,mode] of modes.entries()){
  assert(Math.abs(mode.hz-residues[j].hz)<.000051)
  assert.deepEqual(mode.weights,residues[j].weights)
}
const state=new Float32Array(d.memory.buffer,d.fixture(),active*2)
const norm=(a,count=a.length)=>{
  let sum=0
  for(let i=0;i<count;i++)sum+=a[i]**2
  return sum
}
const drift=(a,b)=>Math.abs(norm(a,active)/norm(b,active)-1)
const delta=(a,b)=>{
  let diff=0
  for(let i=0;i<a.length;i++)diff+=(a[i]-b[i])**2
  return Math.sqrt(diff/norm(b))
}
let seed=0x3d29f
function arbitrary(){
  seed=(Math.imul(1664525,seed)+1013904223)>>>0
  return seed/2147483648-1
}
// Recover the exact contact list used by the current voicing, bypassing
// nothing in the production registration or link-selection path.
const registered=[],receivers=[]
prepare({...d,
  sympathetic:(i,m,hz)=>{receivers.push({i,m,hz});d.sympathetic(i,m,hz)},
  link:(...args)=>{registered.push(args);d.link(...args)}
},scale,rate,fit)
assert.equal(d.prepareExchange(1),registered.length)
// The upper bound moves when the soundboard is re-solved. Require
// each in-band registered receiver to be paired exactly once.
const expected=receivers.filter(r=>r.hz<=residues.at(-1).hz).map(({i,m})=>i*8+m)
assert.equal(expected.length,408)
assert.deepEqual(registered.map(([i,m])=>i*8+m),expected)
const groups=new Set(registered.map(row=>row[2]))
assert(groups.size>30)
const stride=d.stride(0)
assert.equal(stride,4)
const normReport=[]
for(const bank of ['registered','stress']){
  // Every lane populated, broad signed couplings and intentionally shared
  // plate groups including repeated projections onto a single quartet.
  const contacts=bank==='registered'?registered:Array.from({length:wires},(_,j)=>[
    Math.floor(j/8),j%8,j%3===0?2:(j*13)%(N/4),...Array.from({length:4},()=>800*arbitrary())])
  d.init(rate)
  for(const e of contacts)d.link(...e)
  const tolerance=bank==='registered'?2e-4:2e-5
  for(const opening of [.17,.5,1]){
    assert.equal(d.prepareExchange(opening),contacts.length)
    let worstSingle=0,worstRepeated=0,worstReference=0
    for(const magnitude of [1.e-7,1,1.e4]){
      for(let j=0;j<state.length;j++)state[j]=arbitrary()*magnitude
      const before=state.slice(), reference=Float64Array.from(before)
      // Analytic double-precision reference for the normalized projection
      // and the Cayley angle. Also detects no-op, sign and lane swaps.
      for(const [i,m,g,...k] of contacts){
        const r=Math.hypot(...k), u=k.map(x=>x/r)
        const theta=2*Math.atan(.5*(i>=71?1:opening)*r*stride/rate)
        const cos=Math.cos(theta),sin=Math.sin(theta)
        const slot=N+8*i+m, q=reference[slot]
        const v=u.reduce((v,x,j)=>v+x*reference[g*4+j],0)
        reference[slot]=q*cos-v*sin
        for(let j=0;j<4;j++) reference[g*4+j]+=u[j]*((cos-1)*v+sin*q)
      }
      d.exchangeOnly(1)
      worstReference=Math.max(worstReference,delta(state,reference))
      worstSingle=Math.max(worstSingle,drift(state,before))
      assert(delta(state,before)>1e-5,'exchange left all coordinates unchanged')
      d.exchangeOnly(11999)
      worstRepeated=Math.max(worstRepeated,drift(state,before))
      // Only board.p and harp.q participate. Including passive coordinates
      // in the denominator would make the conservation test less stringent.
      assert.deepEqual(state.subarray(active),before.subarray(active))
    }
    assert(worstReference<2e-7 && worstSingle<2e-7 && worstRepeated<tolerance,
      JSON.stringify({bank,opening,worstSingle,worstRepeated,worstReference}))
    normReport.push({bank,opening,worstSingle,worstRepeated,worstReference})
  }
}

// Separate exchange-only time-discretization error from energy drift.
// One collinear contact has an exact constant-rate solution. Both signs
// of transfer must agree. The stiff test rate makes truncation resolvable.
const convergence=[]
for(const spacing of [8,4,2,1]){
  d.init(rate);d.stride(spacing)
  d.link(42,3,7,0,0,-800,0)
  assert.equal(d.prepareExchange(1),1)
  const lane=7*4+2, wire=N+42*8+3, phase=800*.020
  let error=0
  for(const start of [lane,wire]){
    state.fill(0);state[start]=1
    d.exchangeOnly(960/spacing)
    const c=Math.cos(phase),s=Math.sin(phase)
    error=Math.max(error,Math.hypot(state[lane]-(start===lane?c:-s),state[wire]-(start===lane?s:c)))
    assert(Math.abs(norm(state)-1)<1e-4)
  }
  if(convergence.length) assert(error<.28*convergence.at(-1).error)
  convergence.push({spacing,error})
}

// The registered rotations need not commute. Compare their product against
// the simultaneous skew generator at full aperture. Exponentiate the sparse
// operator in float64 by a local Taylor series, then double its subdivisions
// as an independent convergence check. Keep free vibration and damping off.
const frames=768
const start=Float32Array.from({length:state.length},arbitrary)
function simultaneous(subdivisions) {
  const pos=Float64Array.from(start),a=pos.slice(),b=new Float64Array(active)
  for(let block=0;block<subdivisions;block++){
    a.set(pos)
    for(let n=1;n<=16;n++){
      b.fill(0)
      for(const row of registered){
        const slot=N+8*row[0]+row[1], base=4*row[2]
        for(let j=0;j<4;j++) {
          b[slot]-=row[3+j]*a[base+j]
          b[base+j]+=row[3+j]*a[slot]
        }
      }
      const h=frames/(subdivisions*rate*n)
      for(let j=0;j<active;j++) {
        a[j]=h*b[j]
        pos[j]+=a[j]
      }
    }
  }
  return pos
}
const ideal=simultaneous(32)
const referenceChange=delta(ideal,simultaneous(16))
assert(referenceChange<1e-11 && drift(ideal,start)<1e-11)
const splitError=[]
for(const spacing of [8,4,2,1]) {
  d.init(rate);d.stride(spacing)
  for(const m of registered)d.link(...m)
  assert.equal(d.prepareExchange(1),registered.length)
  state.set(start)
  d.exchangeOnly(frames/spacing)
  const error=delta(state.subarray(0,active),ideal.subarray(0,active))
  if(splitError.length)assert(error<.54*splitError.at(-1).error)
  splitError.push({spacing,error})
}

// Driving point passivity under the 176-mode complex termination.
let minReal=Infinity,maxReal=0
for(let i=0;i<88;i++){
  const {hz,mu,tension,count}=scale[i]
  for(const f of [30,49.919,110,440,645,1210,1498,1650,1750]){
    const {real,imag}=mobility(i,f)
    assert(Number.isFinite(imag)&&Number.isFinite(real)&&real>0)
    const t=termination(i,f,hz,count*Math.sqrt(mu*tension))
    assert(Number.isFinite(t.loss)&&t.loss>=0&&Number.isFinite(t.phase))
    minReal=Math.min(minReal,real);maxReal=Math.max(maxReal,real)
  }
  assert.deepEqual(termination(i,1751,hz,10),{loss:0,phase:0})
}

// Exercise actual sample scheduling and state telemetry through physical.wasm.
// KEY lifts a damper without a hammer blow. HIT on C3 is the sole energy source.
const module=new WebAssembly.Module(src('src/audio/physical.wasm'))
const engine=new Engine(module,scale,rate)
const readout=engine.synth.d
const L=new Float32Array(128), R=L.slice(), chart=new Float32Array(40)
function trial(target,control){
  engine.clear()
  engine.apply({mix:0,mechanical:0,gain:.125,hall:0,voice:0})
  if(control!=='closed')engine.send([[0,KEY,target,0]])
  if(control==='captured')engine.send([[.006,PEDAL,66,1],[.012,UP,target,0]])
  if(control!=='quiet')engine.send([[.016,HIT,48,2]])
  const i=target-21
  const ticks=[]
  for(let block=1;block<=246;block++){
    engine.render(L,R)
    if(block<=6)assert.equal(readout.ringEnergy(i,0),0)
    if(block===6 || block===66 || block===156 || block===246){
      assert.equal(readout.diagnostic(i,6),0,'receiver was struck')
      assert.equal(readout.diagnostic(i,13),+(control!=='closed'&&!(control==='released'&&block>156)))
      const ring=readout.ringEnergy(i,0)
      assert(Number.isFinite(ring)&&ring>=0)
      assert.equal(readout.ringEnergy(48-21,0),0,'active course connected twice')
      engine.energy(chart)
      let first40=0,all=0
      for(let j=0;j<N;j++){
        const e=readout.boardEnergy(j)
        assert(Number.isFinite(e)&&e>=0)
        all+=e
        if(j<40){assert.equal(e,chart[j]);first40+=e}
      }
      ticks.push({secondsAfterStrike:(block-6)*128/rate,ring,
        eighth:readout.ringEnergy(i,7),paired:readout.paired(),first40,all})
    }
    if(block===156&&control==='released')engine.send([[0,UP,target,0]])
  }
  return ticks
}
const quiet=trial(60,'quiet'), closed=trial(60,'closed'), held=trial(60,'held')
const captured=trial(60,'captured'),adjacent=trial(61,'held')
assert(quiet.every(v=>v.ring===0&&v.all===0))
assert(closed.every(v=>v.ring===0))
assert(held.slice(1).every(v=>v.ring>0&&v.first40>0&&v.all>v.first40))
assert(held[2].ring>10*adjacent[2].ring)
// C4's first seven resonators exchange with the plate. The eighth sits
// above the cutoff and responds only to the diffuse one-way drive.
assert.equal(registered.filter(([i])=>i===60-21).length,7)
assert(!registered.some(([i,m])=>i===60-21&&m===7))
assert(held[2].eighth>0 && closed[2].eighth===0)
assert.equal(held[2].paired-closed[2].paired,registered.filter(([i])=>i===60-21).length)
assert.equal(captured[2].paired,held[2].paired)
assert(Math.abs(captured[2].ring/held[2].ring-1)<1e-6)
assert(Math.abs(held[2].first40-closed[2].first40)>1e-6*held[2].first40)
const released=trial(60,'released')
assert.equal(released[2].ring,held[2].ring)
assert(released[3].ring<held[3].ring*1e-6)
console.log(JSON.stringify({hashes,rate,stride,registered:registered.length,groups:groups.size,
  isolated:{iterations:12000,normReport,convergence,frames,referenceChange,splitError},mobility:{minReal,maxReal},
  sympathetic:{quiet,closed,held,adjacent,captured,released}},null,2))
