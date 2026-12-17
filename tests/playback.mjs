import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {writeMidi} from 'midi-file'
import {readMidi} from '../src/score/midi.mjs'
import {plan,HIT,KEY,UP,PEDAL,settings} from '../src/audio/sequence.mjs'
import {scale,blows} from '../src/audio/scale.mjs'
import {laboratory} from '../src/audio/analysis.mjs'
import {Engine} from '../src/audio/engine.mjs'
import {strike} from '../src/action/action.mjs'
const wasm=new WebAssembly.Module(readFileSync(new URL('../src/audio/physical.wasm',import.meta.url)))
const probe=laboratory(wasm)
probe.voicing(settings.voice)
const e=new Engine(wasm,scale,48000)
const d=e.synth.d
const diag=(m,k)=>d.diagnostic(m-21,k)
const rms=x=>Math.sqrt(x.reduce((s,v)=>s+v*v,0)/x.length)
const peak=x=>x.reduce((p,v)=>Math.max(p,Math.abs(v)),0)
const play=t=>{
  const n=Math.round(48000*t),l=new Float32Array(n),r=new Float32Array(n)
  e.render(l,r)
  assert.ok(Number.isFinite(rms(l)+rms(r))&&peak(l)<1&&peak(r)<1)
  return l
}
const tone=(m,v=60,at=0,duration=.48)=>[[at,KEY,m,0],[at,HIT,m,blows[v]],[at+duration,UP,m,0]]
const control=(n,x,t=0)=>[t,PEDAL,n,+x]
const count=88*127
for(let m=21;m<=108;m++)for(let v=1;v<=127;v++){
  const p=strike(m,v)
  d.hit(m-21,p.speed)
  assert.ok(p.pickup>0&&p.pickup<p.delay)
  // stateAt and the impact engine share key-bottom timing up to a frame.
  assert.ok(Math.abs(diag(m,21)-p.bottom+p.delay)<.51/48000)
}
e.clear()
assert.equal(peak(play(.12)),0)
e.send([[0,KEY,60,0]])
assert.equal(peak(play(.05)),0)
e.send([[0,UP,60,0]])
assert.equal(peak(play(.01)),0)
const energies=new Float32Array(40)
e.clear()
const medium=probe(60,64)
e.send(tone(60,64))
const dry=play(.41)
assert.ok(rms(dry)>.006)
assert.equal(diag(60,0),medium.contact)
assert.equal(diag(60,2),medium.force)
assert.ok(peak(e.energy(energies))>0)
e.clear()
e.send(tone(60,64))
assert.deepEqual(dry,play(.41))
e.send([control(66,1),...tone(63,64,.05,.1)])
play(.21)
assert.equal(diag(60,13),1)
assert.equal(diag(63,13),0)
e.send([control(66,0)])
play(.01)
assert.equal(diag(60,13),0)
const heldTest=ped=>{
  e.clear()
  e.send([control(64,ped),...tone(52,67,0,.18)])
  play(.84)
  return rms(play(.12))
}
const unpedalled=heldTest(0),sustained=heldTest(1)
assert.ok(sustained>2*unpedalled)
e.clear()
e.send([control(67,1),...tone(63,63)])
play(.01)
assert.equal(diag(63,2),probe(63,63,true).force)
e.clear();e.send(tone(87,80,0,.05))
play(.09)
assert.equal(diag(87,13),0)
e.clear();e.send(tone(96,80,0,.05))
play(.09)
assert.equal(diag(96,13),1)
// The final key-up of a prior gesture cannot steal a newly held key.
e.clear()
e.send(tone(60,88,0,.10))
play(.06)
e.send(tone(60,72,0,.23))
play(.09)
assert.equal(diag(60,16),1)
play(.15)
assert.equal(diag(60,16),0)
// Both owners can keep a key or a pedal down. The score cannot cancel
// physical pedal input, including after a seek.
e.clear()
e.scheduleFrom([control(64,1),...tone(62,58,0,.18),control(64,0,.2)])
e.send([control(64,1),...tone(62,42,0,.07)])
play(.13)
assert.equal(diag(62,16),1)
play(.11)
assert.equal(diag(62,18),1)
e.scheduleFrom([],0)
assert.equal(diag(62,18),1)
e.send([control(64,0)])
play(.01)
assert.equal(diag(62,18),0)
const event=(type,deltaTime=0,extra={})=>({type,deltaTime,channel:0,...extra})
const cc=(controllerType,value,t)=>event('controller',t,{controllerType,value})
const m=writeMidi({header:{format:0,ticksPerBeat:480},tracks:[[
  cc(67,127,0),event('noteOn',0,{noteNumber:60,velocity:64}),cc(66,127,96),
  event('noteOff',48,{noteNumber:60,velocity:0}),cc(67,0,48),cc(66,0,300),event('endOfTrack')
]]})
const midi=readMidi(m,'Pedals')
const score=plan(midi)
assert.deepEqual(score.tracks[66][0].captured,new Set([60]))
for(const seek of [0,.225]){
  e.clear();e.scheduleFrom(score.events,seek)
  play(.31-seek);assert.equal(diag(60,13),1);assert.equal(diag(60,19),0)
  play(.22);assert.equal(diag(60,13),0)
}
// Close repeated strikes on already vibrating strings and a dense chord.
const run=rate=>{
  const engine=new Engine(wasm,scale,rate)
  const notes=[]
  for(let n=0;n<72;n++)notes.push({time:n*.036,midi:45,velocity:127,duration:.028})
  for(let i=0;i<88;i++)notes.push({time:2.8,midi:i+21,velocity:88,duration:.55})
  const song=plan({notes,duration:4,pedals:[{time:0,down:true},{time:3.6,down:false}]})
  const L=new Float32Array(6*rate),R=new Float32Array(L.length)
  const before=performance.now()
  engine.scheduleFrom(song.events)
  engine.render(L,R)
  const elapsed=performance.now()-before
  assert.ok(peak(L)<1&&peak(R)<1&&rms(L)>.003&&rms(R)>.003)
  assert.ok(engine.energy(new Float32Array(40)).every(v=>isFinite(v)&&v>=0))
  return {rate,peak:peak(L),rms:rms(L),elapsedMs:Math.round(elapsed)}
}
console.log(JSON.stringify({keyTimes:count,pedalRatio:sustained/unpedalled,stress:[44100,48000,96000].map(run)},null,2))
