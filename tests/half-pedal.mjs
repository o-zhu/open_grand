import assert from 'node:assert/strict'
import {writeMidi} from 'midi-file'
import {readMidi} from '../src/score/midi.mjs'
import {plan,PEDAL,settings} from '../src/audio/sequence.mjs'
import {Engine} from '../src/audio/engine.mjs'
import {prepare} from '../src/audio/voicing.mjs'
import {damperLift} from '../src/action/pedals.mjs'
import {scale,blows} from '../src/audio/scale.mjs'
import fit from '../src/audio/model.json' with {type:'json'}
import {isolated,src} from './probe.mjs'

const cc=(value,channel=0,controllerType=64)=>({type:'controller',deltaTime:96,controllerType,channel,value})
const data=writeMidi({header:{format:0,ticksPerBeat:480},tracks:[[
  {type:'noteOn',channel:0,deltaTime:0,noteNumber:55,velocity:65},
  cc(30),cc(66,1),cc(63),cc(0,1),cc(64),cc(127),cc(0,0,121),
  {type:'noteOff',channel:0,deltaTime:48,noteNumber:55,velocity:0},{type:'endOfTrack',deltaTime:0}
]]})
const m=readMidi(data,'Half pedal')
const ordinary=plan(m),extended=plan(m,1,true)
assert.deepEqual(ordinary.pedals.map(e=>e.down),[true,false,true,false])
assert.deepEqual(extended.pedals.map(e=>Math.round(e.down*127)),[30,66,63,64,127,0])
const rate=48000
const module=new WebAssembly.Module(src('src/audio/physical.wasm'))
const engine=new Engine(module,scale,rate)
const {d}=engine.synth
const accept=frames=>engine.render(new Float32Array(frames),new Float32Array(frames))
engine.scheduleFrom(extended.events,.35)
const read=j=>d.diagnostic(55-21,j)
assert(Math.abs(read(27)-66/127)<1.e-6)
engine.send([[0,PEDAL,64,.76]])
accept(5000)
assert(Math.abs(read(18)-.76)<1.e-6)
engine.send([[0,PEDAL,64,.20]])
accept(128)
assert(Math.abs(read(18)-63/127)<1.e-6)
// An isolated step with several different pad positions. A local kick
// may energize another mode but cannot add energy to the whole wire.
const probe=isolated('half-pedal')
prepare(probe,scale,rate,fit)
let maxBalance=0,largestTransfer=0,cases=0
for(let i=0;i<71;i++){
  for(let j=0;j<scale[i].count;j++)for(const mode of [0,1,5])for(const gap of [-.0002,0,.001]){
    const initial=probe.padExperiment(i,j,mode,gap,0)
    const after=probe.padExperiment(i,j,mode,gap,21)
    const work=probe.diagnostic(i,36)
    const other=probe.transferred(i,mode)
    assert(work>=0&&after<=initial*1.000002)
    maxBalance=Math.max(maxBalance,Math.abs(after+work-initial)/initial)
    largestTransfer=Math.max(largestTransfer,other/initial)
    cases++
  }
}
assert(maxBalance<2e-5&&largestTransfer>1.e-5)
// Real strikes with a fixed pedal and the key released at .2 seconds.
// Measure vertical mechanical energy independently of the room.
engine.clear();engine.apply(settings)
const results=[],step=()=>{for(let j=0;j<4;j++)d.render(120)}
for(const midi of [31,43,55,62,69,84,92]){
  const i=midi-21,val=k=>d.diagnostic(i,k)
  const rows=[]
  for(const depth of [0,.4,.45,.48,.49,.50,.51,.52,.55,.60,.75,1]){
    d.reset();d.pedal(64,depth);d.settleTray()
    d.hit(i,blows[65])
    for(let j=0;j<20;j++)step()
    d.up(i)
    const initial=val(14)
    let samples=[]
    for(let j=1;j<=150;j++){
      step()
      if(j===5||j===30||j===100||j===150)samples.push(val(6)?val(14)/initial:0)
    }
    if(midi<=91&&depth<=.75)assert(Math.abs(val(33)-(.005*damperLift(depth)-(.000511-.00000059*i)))<1e-8)
    rows.push({depth,samples,work:val(36)/initial})
  }
  if(midi<=91){
    assert(rows[0].work===0&&rows.at(-1).work===0)
    assert(rows[5].work>.04&&rows[5].work<1.01)
    assert(rows[0].samples[1]<rows[5].samples[1]&&rows[5].samples[1]<rows.at(-1).samples[1])
  }else for(const row of rows)assert.deepEqual(row.samples,rows[0].samples)
  results.push({midi,work:rows[5].work,energyDB:rows[5].samples.map(e=>+(10*Math.log10(e)).toFixed(2))})
}
console.log(JSON.stringify({cases,maxBalance,largestTransfer,results}))
