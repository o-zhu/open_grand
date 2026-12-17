// Verify the catch against a separate resting-string contact solve at the
// audible impact speed, then check overrides, cancellation and momentum.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {strike} from '../src/action/action.mjs'
import {forwardPress} from '../src/action/force.mjs'
import {check} from '../src/action/linkage.mjs'
import {scale,blows} from '../src/audio/scale.mjs'
import {Engine} from '../src/audio/engine.mjs'
import {HIT,KEY,UP,settings} from '../src/audio/sequence.mjs'
import {voicing} from '../src/audio/voicing.mjs'
import {laboratory} from '../src/audio/analysis.mjs'
import {studyAction} from '../src/audio/listening.mjs'
const wasm=new WebAssembly.Module(readFileSync(new URL('../src/audio/physical.wasm',import.meta.url)))
const rate=48000
const probe=laboratory(wasm)
const engine=new Engine(wasm,scale,rate)
const {d}=engine.synth
const results={n:0,frameError:0,relativeMomentum:0,minMs:100,maxMs:0}
const mass=m=>voicing(scale[m-21]).mass
const near=(a,b,tol)=>assert.ok(Math.abs(a-b)<=tol,JSON.stringify({a,b,tol}))
for(const voice of [-.55,0,1]){
  probe.voicing(voice)
  engine.apply({...settings,voice})
  for(let m=21;m<=108;m++)for(const v of [1,23,53,81,107,127]){
    const p=strike(m,v),i=m-21
    d.reset();d.hit(i,p.speed)
    // The action inspector follows the requested gesture. At forte the
    // sound engine limits the collision speed (tested in forte.mjs).
    const speed=d.diagnostic(i,40)
    assert(speed>0&&speed<=Math.fround(p.speed))
    const {contact,rebound}=probe.bySpeed(m,speed)
    const expected=Math.sqrt(rebound**2+2*9.80665*check*.001)
    const at=contact+2*check*.001/(expected+rebound)
    if(speed===Math.fround(p.speed))near(at,p.caught-p.delay,1e-9)
    const samples=Math.ceil((at+.035)*rate)
    for(let j=0;j<samples;j+=128)d.render(128)
    const t=d.diagnostic(i,37)
    const impulse=d.diagnostic(i,39)
    near(t,at,.51/rate)
    near(d.diagnostic(i,38),expected,1.e-6)
    const dev=Math.abs(impulse/(mass(m)*expected)-1)
    results.n++
    results.frameError=Math.max(results.frameError,Math.abs(t-at)*rate)
    results.relativeMomentum=Math.max(results.relativeMomentum,dev)
    results.minMs=Math.min(results.minMs,1000*t)
    results.maxMs=Math.max(results.maxMs,1000*t)
    assert(dev<.00002)
  }
}
engine.apply(settings);probe.voicing(settings.voice)
const play=(events,m)=>{
  engine.clear()
  engine.send(events)
  const l=new Float32Array(rate*.15),r=new Float32Array(l.length)
  engine.render(l,r)
  return {l,r,impulse:d.diagnostic(m-21,39),at:d.diagnostic(m-21,37)}
}
for(const [m,newtons] of [[108,.476],[60,.6],[60,2.2],[40,7],[90,3]]){
  const p=forwardPress(m,newtons,mass(m),speed=>probe.bySpeed(m,speed))
  assert(p.hit)
  const event=[0,HIT,m,p.speed,p.bottom===null?-1:p.bottom-p.delay,
               p.caught===null?-1:p.caught-p.delay,p.checkSpeed]
  const x=play([[0,KEY,m,0],event],m)
  if(p.caught===null){
    assert.equal(x.impulse,0);assert.equal(x.at,-1);continue
  }
  near(x.at,p.caught-p.delay,.51/rate)
  near(x.impulse,mass(m)*p.checkSpeed,2.e-6)
}
const m=96,i=m-21
// The listening study exposes the catch. The piano starts with it muted.
engine.apply({...settings,mechanical:studyAction})
const hit=[[0,KEY,m,0],[0,HIT,m,blows[60]]]
assert.equal(play([...hit,[.002,UP,m,0]],m).impulse,0)
const a=play(hit,m)
for(let k=0;k<8;k++)d.checkLoad(i,k,0)
const b=play(hit,m)
assert.equal(a.impulse,b.impulse)
const diff=a.l.findIndex((x,j)=>x!==b.l[j]||a.r[j]!==b.r[j])
near(diff,Math.round(rate*a.at)+Math.round(.00225*rate),1)
console.log({...results,firstAcousticDifference:diff,force:5})
