import assert from 'node:assert/strict'
import {prepare} from '../src/audio/voicing.mjs'
import {scale} from '../src/audio/scale.mjs'
import fit from '../src/audio/model.json' with {type:'json'}
import {isolated} from './probe.mjs'

const probe=isolated('polarization')
const report={cases:0,oneStep:0,longTerm:0,minTransfer:1,worstDampedGain:0}
for(const rate of [44100,48000,96000])for(const lossy of [1,0]){
  prepare(probe,scale,rate,fit)
  for(let i=0;i<88;i++)for(const rich of [0,1]){
    probe.seedPol(i,lossy,rich)
    const a=probe.polEnergy(i,0)
    const b=probe.evolve(i,16,1)
    const transfer=probe.polEnergy(i,2)/b
    const c=probe.evolve(i,16,11999)
    assert(a>0&&b>0&&c>0)
    if(lossy){
      report.worstDampedGain=Math.max(report.worstDampedGain,b/a,c/b)
      assert(b/a<1.000001&&c<b)
    }else{
      report.oneStep=Math.max(report.oneStep,Math.abs(b/a-1))
      report.longTerm=Math.max(report.longTerm,Math.abs(c/a-1))
      if(!rich)report.minTransfer=Math.min(report.minTransfer,transfer)
    }
    report.cases++
  }
}
console.log(report)
assert(report.minTransfer>0)
assert(report.oneStep<1e-6)
assert(report.longTerm<.003)
