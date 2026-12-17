// Dampers, repedalling and a hammer returning to a moving unison.
// Use the production solver and isolate the speaking course from the room.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Engine} from '../src/audio/engine.mjs'
import {scale,blows} from '../src/audio/scale.mjs'
import {settings} from '../src/audio/sequence.mjs'

const module=new WebAssembly.Module(readFileSync(new URL('../src/audio/physical.wasm',import.meta.url)))
const rate=48000
const engine=new Engine(module,scale,rate),{d,L,R}=engine.synth
engine.apply({...settings,mix:0,mechanical:0})
d.layers(1,0,0,0,0)
function play(n){
  let p=0
  for(let t=0;t<n;t+=128){
    const count=Math.min(128,n-t)
    d.render(count)
    for(let j=0;j<count;j++)p+=L[j]**2+R[j]**2
  }
  return p/(2*n)
}
const db=x=>+(10*Math.log10(Math.max(1e-20,x))).toFixed(2)
const report=[]
for(const midi of [32,44,56,68,80,91,92,104]){
  const i=midi-21
  // Same note, same elapsed time. Shift only the instant a descending
  // tray reverses, so natural unison beats can't mimic a pedal effect.
  function release(gap){
    d.reset()
    if(gap!==null){d.pedal(64,1);d.settleTray()}
    d.hit(i,blows[75])
    play(48*40)
    const held=play(48*110)
    d.up(i)
    for(let ms=0;ms<150;ms+=5){
      if(ms===0)d.pedal(64,0)
      if(ms===gap)d.pedal(64,1)
      play(48*5)
    }
    const level=play(48*100)
    return {db:db(level/held),energy:d.diagnostic(i,11)}
  }
  const [dry,open,quick,late]=[null,0,30,100].map(release)
  if(midi<=91){
    assert(dry.db<(midi<45?-32:-45),JSON.stringify({midi,dry}))
    assert(open.energy>quick.energy&&quick.energy>late.energy&&late.energy>dry.energy)
  }else{
    assert.deepEqual(dry,open)
    assert.deepEqual(dry,quick)
    assert.deepEqual(dry,late)
  }
  // Alternate between rendering one more unforced sample and replacing
  // it with the first sample of a new strike at the identical wire phase.
  let jump=0,firstN=0,depth=0
  for(let k=0;k<8;k++){
    let left,right
    for(const repeat of [false,true]){
      d.reset();d.pedal(64,1);d.settleTray()
      d.hit(i,blows[104])
      play(3000);d.up(i)
      play(Math.floor(1560+Math.sin(k*9.3499)*640))
      d.down(i);play(390)
      if(repeat){
        d.hit(i,blows[24])
        depth=Math.max(depth,-d.diagnostic(i,9))
        assert(Math.abs(d.diagnostic(i,15)/d.diagnostic(i,3)-1)<2e-6)
      }
      d.render(1)
      if(!repeat){left=L[0];right=R[0];continue}
      jump=Math.max(jump,(L[0]-left)**2+(R[0]-right)**2)
      firstN=Math.max(firstN,d.diagnostic(i,8))
    }
  }
  assert(jump<1e-5&&firstN<5,JSON.stringify({midi,jump,firstN}))
  if(midi===56||midi===68)assert(depth>1e-5)
  // Repeated even touches under full pedal, with phase varied by timing.
  d.reset();d.pedal(64,1);d.settleTray()
  let onsetN=0
  for(let k=0;k<=30;k++){
    d.hit(i,blows[75]);d.render(1)
    onsetN=Math.max(onsetN,d.diagnostic(i,8))
    play(2999);d.up(i)
    play(Math.floor(1560+Math.sin(k*9.3499)*640))
    d.down(i);play(390)
  }
  assert(onsetN<5,JSON.stringify({midi,onsetN}))
  report.push({midi,dryDB:dry.db,quickDB:quick.db,lateDB:late.db,jumpDB:db(jump),onsetN:+onsetN.toFixed(3)})
}
console.table(report)
