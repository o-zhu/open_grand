// The loss reflected by resting wires can damp a plate mode but must
// never add energy, detune the plate, or survive a full pedal lift.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {isolated} from './probe.mjs'
import {makeDSP,prepare} from '../src/audio/voicing.mjs'
import {scale,blows} from '../src/audio/scale.mjs'
import profile from '../src/audio/model.json' with {type:'json'}
import modes from '../src/audio/residues.json' with {type:'json'}

const wasm=new WebAssembly.Module(fs.readFileSync('src/audio/physical.wasm'))
const d=isolated('felt-load')
// The fitted stereo field also includes an independent, decaying pressure
// contribution from attack.h. Remove only that term for the control.
const control=structuredClone(profile)
delete control.close.treble.plate
function noLoad(p){
  const copy=structuredClone(p)
  delete copy.close.load
  return copy
}
// Dry stereo regression values (dB) for the shipped fit at 48 kHz.
// These are numerical reference points, not experimental measurements.
const expected=new Map([[23,-18.19],[36,-12.22],[56,-7.09],[68,-.87]])
const report=[]
for(const rate of [44100,48000,96000]){
  let contacts=0
  prepare({...d,feltLoad:(i,k,...g)=>{
    assert(i<71&&g.every(x=>Number.isFinite(x)&&x>=0))
    contacts++
    d.feltLoad(i,k,...g)
  }},scale,rate,profile)
  assert(contacts>300)
  const read=()=>modes.map((_,i)=>{
    const [a,b,c,s]=[0,1,2,3].map(j=>d.coefficient(i,j))
    assert(Math.abs(a*s-b*c)<1e-7,'rotation changed')
    const ratio=Math.hypot(c,s)/Math.hypot(a,b)
    assert(ratio<=1&&ratio>1-18.1/rate)
    return (1-ratio)*rate
  })
  const at=(pedal)=>{
    d.reset()
    d.pedal(64,pedal)
    d.settleTray()
    d.render(128)
    return read()
  }
  const closed=at(0),half=at(.46),open=at(1)
  assert(closed[1]>5&&half[1]>0&&half[1]<closed[1])
  assert(open.every(x=>x===0))
  for(let i=0;i<closed.length;i++)assert(half[i]<=closed[i]+.01)
  // An independently lifted key removes only its own contributions.
  at(0)
  d.down(23-21);d.render(128)
  const lifted=read()
  assert(lifted[1]<closed[1]&&lifted[2]<closed[2])
  d.pedal(66,1);d.up(23-21);d.render(128)
  assert.deepEqual(read(),lifted)
  d.pedal(66,0);d.render(128)
  assert.deepEqual(read(),closed)

  // Cross load on/off with the extra pressure path on/off. Use the same
  // four notes, release times and complete stereo renders in each case.
  const runs=[profile,noLoad(profile),control,noLoad(control)].map(p=>makeDSP(wasm,scale,rate,p))
  const reductions=[]
  for(const [midi,baseline] of expected)for(const pedal of [0,1]){
    const [loaded,free,isolatedLoad,isolatedFree]=runs.map(({d,L,R})=>{
      d.reset();d.controls(0,0,.1);d.pedal(64,pedal);d.settleTray()
      d.hit(midi-21,blows[72])
      const frames=Math.round(.09*rate),n=frames+Math.round(.35*rate)
      const pcm=new Float32Array(2*n),tailStart=Math.round(.34*rate)
      let board=0
      for(let t=0;t<n;){
        if(t===frames)d.up(midi-21)
        const count=Math.min(128,(t<frames?frames:n)-t)
        d.render(count)
        // Integrate the 176 modal norms at block ends over the tail window.
        const overlap=t+count-Math.max(t,tailStart)
        if(overlap>0)for(let k=0;k<modes.length;k++)board+=d.boardEnergy(k)*overlap
        for(let j=0;j<count;j++){
          pcm[2*(t+j)]=L[j]
          pcm[2*(t+j)+1]=R[j]
        }
        t+=count
      }
      return {pcm,board}
    })
    assert.equal(loaded.board,isolatedLoad.board)
    assert.equal(free.board,isolatedFree.board)
    if(pedal){
      assert.deepEqual(loaded,free)
      assert.deepEqual(isolatedLoad,isolatedFree)
      continue
    }
    const db=(a,b)=>10*Math.log10(a/b)
    const power=({pcm},a,b)=>pcm.subarray(2*Math.round(a*rate),2*Math.round(b*rate)).reduce((x,y)=>x+y*y,0)
    const change=(x,y,a,b)=>db(power(x,a,b),power(y,a,b))
    const attack=change(loaded,free,.012,.09),tail=change(loaded,free,.34,.44)
    const controlAttack=change(isolatedLoad,isolatedFree,.012,.09)
    const controlTail=change(isolatedLoad,isolatedFree,.34,.44)
    const modalTail=db(loaded.board,free.board)
    // A common pressure term changes an energy ratio, but it cancels in
    // the signed load difference. Verify cancellation across both channels.
    let delta=0,error=0
    for(let i=0;i<loaded.pcm.length;i++){
      const x=loaded.pcm[i]-free.pcm[i],y=isolatedLoad.pcm[i]-isolatedFree.pcm[i]
      delta+=y*y
      error+=(x-y)**2
    }
    const relative=Math.sqrt(error/delta)
    const row={midi,attack,tail,controlAttack,controlTail,modalTail,relative}
    assert(Math.abs(attack)<.8&&Math.abs(tail-baseline)<.1,JSON.stringify(row))
    assert(Math.abs(controlAttack)<.8&&controlTail< -4&&modalTail< -4,JSON.stringify(row))
    assert(relative<1e-4,JSON.stringify(row))
    reductions.push(row)
  }
  report.push({rate,contacts,peakRate:Math.max(...closed),reductions})
}
console.log(JSON.stringify({feltLoad:report}))
