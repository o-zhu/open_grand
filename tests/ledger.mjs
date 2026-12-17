// Check the isolated impact independently of the graph and the scene.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {existsSync,readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {forwardPress} from '../src/action/force.mjs'
import {shiftMm,headScale} from '../src/action/shift.mjs'
import {course} from '../src/instrument/piano/scale.mjs'
import {laboratory} from '../src/audio/analysis.mjs'
import {settings} from '../src/audio/sequence.mjs'
import {scale,blows} from '../src/audio/scale.mjs'
import {makeDSP,voicing} from '../src/audio/voicing.mjs'
import model from '../src/audio/model.json' with {type:'json'}
import shank from '../src/audio/shank.json' with {type:'json'}

const root=fileURLToPath(new URL('../',import.meta.url))
const module=new WebAssembly.Module(readFileSync(root+'src/audio/physical.wasm'))
const rate=48000
const abs=Math.abs,max=Math.max,min=Math.min
const results={voicing:settings.voice,presses:0,frames:0,wireErrorN:0,relativeEnergyError:0,relativeImpulseError:0,
  refinedEnergyError:0,refinedFinalError:0,peakBendUm:0,peakTwistMrad:0,peakShaftFraction:0,clearanceMm:Infinity,compressionErrorMm:0}
const near=(a,b,tol)=>assert.ok(abs(a-b)<=tol,JSON.stringify({a,b,tol}))

// The fundamental torsion mode should nearly span the static tip response.
// Integrate 1/(G J) along the tapered circular section independently of FEM.
assert.equal(shank.length,88)
const a=.00272,b=.00248
const compliance=.13*2*(b**-3-a**-3)/(3*Math.PI*1.06e9*(a-b))
for(const modes of shank){
  assert.equal(modes.length,4)
  const [f1,f2,f3,twist]=modes.map(([f])=>f)
  assert.ok(170<f1&&f1<280&&820<f2&&f2<930&&2600<f3&&f3<2750&&40<twist&&twist<80)
  assert.ok(modes.every(([,projection])=>Number.isFinite(projection)&&projection>0))
  near((modes[3][1]/(2*Math.PI*twist))**2/compliance,1,1e-4)
}
// Optional mesh study with the existing scientific Python environment.
// Importing solve avoids the generator's write to the published table.
if(process.argv.includes('--fem')){
  const python=process.env.PYTHON||(existsSync(root+'.venv/bin/python')?root+'.venv/bin/python':'python3')
  results.fem=JSON.parse(execFileSync(python,['-B','-c',`
from tools.acoustics.shank import solve,parameters
import json,numpy as np
with open('src/audio/shank.json') as f:
    saved=np.array(json.load(f))
args=parameters()
def changes(n):
    calculated=np.array([solve(*pair,n=n) for pair in args])
    return np.max(abs(calculated/saved-1),axis=(0,1)).tolist()
print(json.dumps({str(n):changes(n) for n in (18,36,72)}))
`],{cwd:root,env:{...process.env,OPENBLAS_NUM_THREADS:'1',OMP_NUM_THREADS:'1'}}))
  const {18:coarse,36:stored,72:fine}=results.fem
  for(let j=0;j<2;j++){
    assert.ok(stored[j]<2e-6)
    assert.ok(coarse[j]<.002&&fine[j]<.4*coarse[j])
  }
}

const [normal,refined]=[1,4].map(n=>makeDSP(module,scale,rate,model,0,n).d)
const changes={bendUm:[],twistMrad:[],shaftFraction:[],forceRelative:[],durationSamples:[],impulseRelative:[]}
function solve(d,i,v,stop,voice){
  const soft=stop!==0,concert=stop===2
  const {count}=scale[i],skip=soft&&!concert&&count===3
  d.voicing(voice)
  d.pedal(67,+soft)
  d.shiftStop(+concert)
  d.traceOn(1)
  d.probe(i,blows[v])
  const read=k=>d.diagnostic(i,k),initial=read(3)
  const mass=voicing(scale[i],model).mass
  near(initial,.5*mass*blows[v]**2,initial*5e-7)
  assert.equal(read(29),+skip)
  near(read(31)*1000,soft?shiftMm(concert):0,1e-6)
  const n=Math.round(read(0)*rate)
  assert.ok(n>0&&n<1024&&read(17)<.019&&read(1)>0)
  const rows=new Float32Array(d.memory.buffer,d.traceWork(),n*7)
  const samples=new Float32Array(d.memory.buffer,d.traceData(),n*4)
  const lean=new Float32Array(d.memory.buffer,d.traceAngles(),n*2)
  // Four times the number of single-precision rotations accumulate more
  // roundoff in long, low-amplitude bass traces, despite finer integration.
  const energyTolerance=d===normal?.0001:.00025
  let impulse=0,force=0,bend=0,twist=0,shaft=0
  const peaks=[0,0,0]
  for(let k=0;k<n;k++){
    const j=7*k,f=samples[4*k]
    let total=0
    for(let w=0;w<3;w++){
      const value=rows[j+w]
      assert.ok(value>=0&&Number.isFinite(value))
      peaks[w]=max(peaks[w],value)
      total+=value
    }
    assert.ok(f>=0&&samples[4*k+1]>=0)
    const wireError=abs(total-f)
    assert.ok(wireError<=6e-7*f+1e-9)
    const strings=rows[j+3],hammer=rows[j+4],beam=rows[j+5],work=rows[j+6]
    assert.ok(strings>=0&&beam>=0&&work>=-1e-6*initial)
    const error=abs((strings+hammer+beam+work)/initial-1)
    assert.ok(error<energyTolerance)
    if(d===normal){
      results.frames++
      results.wireErrorN=max(results.wireErrorN,wireError)
      results.relativeEnergyError=max(results.relativeEnergyError,error)
    }else results.refinedEnergyError=max(results.refinedEnergyError,error)
    force=max(force,f)
    impulse+=f/rate
    shaft=max(shaft,beam/initial)
    bend=max(bend,abs(lean[2*k+1])*1e6)
    twist=max(twist,abs(lean[2*k])*1e3)
  }
  for(let j=0;j<3;j++){
    if(j>=count||skip&&j===0)assert.equal(peaks[j],0)
    else assert.ok(peaks[j]>0)
  }
  assert.ok(bend>0&&bend<180&&twist<150&&shaft>0&&shaft<.4)
  if(soft)assert.ok(twist>0)
  if(!soft&&count===1)assert.equal(twist,0)
  near(force,read(2),1e-6)
  // End-of-contact momentum includes the downward gravitational impulse.
  const expected=mass*(blows[v]+read(1)-9.80665*n/rate)
  const impulseError=abs(impulse/expected-1)
  assert.ok(impulseError<.0001)
  // Work during the stroke includes recoverable felt energy. Only the net
  // value after separation should agree with the final loss diagnostic.
  near(rows.at(-1),read(4),.0001*initial)
  const finalError=abs((read(14)+read(15)+read(30)+read(4))/initial-1)
  assert.ok(finalError<energyTolerance)
  if(d===refined)results.refinedFinalError=max(results.refinedFinalError,finalError)
  if(d===normal){
    results.presses++
    results.relativeImpulseError=max(results.relativeImpulseError,impulseError)
    results.peakBendUm=max(results.peakBendUm,bend)
    results.peakTwistMrad=max(results.peakTwistMrad,twist)
    results.peakShaftFraction=max(results.peakShaftFraction,shaft)
  }
  return {n,bend,twist,shaft,force,impulse}
}

const measure=laboratory(module)
for(let i=0;i<88;i++){
  const {count,spacing:pitch,radius,wound}=course(i)
  assert.equal(count,scale[i].count)
  assert.equal(pitch,scale[i].spacing)
  const halfWidth=5.355*headScale(i+21),left=(count-1)*.5*pitch*1000
  if(count===3){
    const clearance=left+shiftMm(false)-halfWidth-1000*(wound||radius)
    assert.ok(clearance>0)
    results.clearanceMm=min(results.clearanceMm,clearance)
  }else assert.ok(left+shiftMm(false)<halfWidth)
  assert.ok(left+shiftMm(true)<halfWidth)

  for(const stop of [0,1,2]){
    for(const v of [1,31,64,92,127])for(const voice of [-.55,settings.voice]){
      const x=solve(normal,i,v,stop,voice),y=solve(refined,i,v,stop,voice)
      changes.durationSamples.push(abs(x.n-y.n))
      changes.forceRelative.push(abs(x.force/y.force-1))
      changes.impulseRelative.push(abs(x.impulse/y.impulse-1))
      changes.shaftFraction.push(abs(x.shaft-y.shaft))
      changes.bendUm.push(abs(x.bend-y.bend))
      changes.twistMrad.push(abs(x.twist-y.twist))
    }
    measure.shiftStop(stop===2)
    const t=measure(i+21,127,stop>0,true)
    assert.equal(t.ledger.length,7*t.size)
    assert.equal(t.lean.length,2*t.size)
    assert.equal(t.bypass,stop===1&&count===3)
    // The cache must not reuse the other stop or invalidate an earlier trace.
    measure.shiftStop(stop!==2)
    for(const frame of [-1,t.peak+.375,t.size/2,t.size+1]){
      const k=min(t.size-1,max(0,Math.floor(frame))),s=t.shapeAt(frame)
      assert.equal(s.concert,stop===2)
      assert.equal(s.soft,stop!==0)
      assert.equal(s.roll,t.lean[2*k])
      assert.equal(s.flexMm,t.lean[2*k+1]*1000)
      assert.equal(s.hammerMm,t.samples[4*k+3]*1000)
      assert.equal(s.wires.length,count)
      // Reconstruct the felt overlap at the pressure-weighted strike patch.
      const shift=s.soft?shiftMm(s.concert):0,gap=(9+4*Math.sin(i*9.7))*.001
      let compressed=0
      for(let j=0;j<count;j++){
        if(j===0&&t.bypass){assert.ok(s.wires[j].every(y=>y===0));continue}
        const arm=1000*pitch*(j-(count-1)*.5)-shift
        const h=s.hammerMm+arm*s.roll-s.wires[j][79]-[0,gap,.48*gap][j]
        compressed=max(compressed,h)
      }
      near(s.feltMm,compressed,.002)
      results.compressionErrorMm=max(results.compressionErrorMm,abs(s.feltMm-compressed))
    }
  }
}
const limits={bendUm:[.5,12],twistMrad:[.2,1.5],shaftFraction:[.001,.003],
  forceRelative:[.02,.05],durationSamples:[2,4],impulseRelative:[.002,.008]}
for(const [name,values] of Object.entries(changes)){
  values.sort((x,y)=>x-y)
  const p95=values[Math.floor(.95*values.length)],worst=values.at(-1)
  const [typical,bound]=limits[name]
  assert.ok(p95<=typical&&worst<=bound,JSON.stringify({name,p95,worst}))
  changes[name]={p95,worst}
}
// A reachable force setting whose peak falls below the ordinary detection
// floor. It has a nonempty interaction even though the motion is very small.
measure.shiftStop(false)
measure.voicing(settings.voice)
let weak
const plan=forwardPress(25,.60,voicing(scale[4],model).mass,speed=>{
  weak=measure.bySpeed(25,speed,false,true)
  return weak
},{rise:.010})
assert.ok(plan.hit&&plan.speed>0&&plan.speed<.01)
assert.ok(weak.size>=2&&weak.impacts>0&&weak.force>0&&weak.force<.0005)
assert.ok(weak.shapeAt(weak.peak).feltMm>0)
assert.ok(weak.samples.every(Number.isFinite)&&weak.ledger.every(Number.isFinite))
results.weak={speed:plan.speed,peakN:weak.force,samples:weak.size}

// At a smaller speed the shifted head never closes the gap to either
// available wire. The preceding forte must not leak into this record.
const forte=measure(60,127,true,true)
assert.ok(forte.size>2&&forte.rebound>.1)
const miss=measure.bySpeed(60,.001,true,true)
assert.equal(miss.size,0)
assert.equal(miss.impacts,0)
assert.equal(miss.contact,0)
assert.equal(miss.force,0)
assert.equal(miss.shapeAt(0),null)
near(miss.rebound,.001,1e-9)
console.log(JSON.stringify({...results,quadrupledSubsteps:changes},null,2))
