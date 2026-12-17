// The near-field correction changes the stereo projection alone.
// The sum of the two channels should retain the old common signal.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {makeDSP} from '../src/audio/voicing.mjs'
import {scale,blows} from '../src/audio/scale.mjs'
import {settings} from '../src/audio/sequence.mjs'
import fit from '../src/audio/model.json' with {type:'json'}

const wasm=new WebAssembly.Module(fs.readFileSync(new URL('../src/audio/physical.wasm',import.meta.url)))
const reference=structuredClone(fit)
delete reference.close.image
const rate=48000
const pairs=[fit,reference].map(p=>makeDSP(wasm,scale,rate,p))
for(const {d} of pairs){
  d.controls(0,settings.mechanical,.08)
  d.voicing(settings.voice)
}
function stroke(m,v){
  let power=0,delta=0,difference=[0,0],sum=[0,0]
  for(const {d} of pairs){
    d.reset()
    d.hit(m-21,blows[v])
  }
  for(let j=0;j<13440;j+=128){
    for(const {d} of pairs)d.render(128)
    for(let i=Math.max(0,576-j);i<128;i++){
      const a=pairs[0].L[i]+pairs[0].R[i],b=pairs[1].L[i]+pairs[1].R[i]
      delta+=(a-b)**2
      power+=b**2
      for(let k=0;k<2;k++){
        const {L,R}=pairs[k]
        difference[k]+=(L[i]-R[i])**2;sum[k]+=(L[i]+R[i])**2
      }
    }
  }
  const sides=difference.map((v,k)=>10*Math.log10(v/sum[k]))
  assert(sides.every(Number.isFinite))
  const err=Math.sqrt(delta/power)
  assert(err<1e-5,JSON.stringify({m,v,err}))
  return {m,v,err,sides}
}
const rows=[]
for(let m=21;m<=108;m++)for(const v of [32,72,110])rows.push(stroke(m,v))
function median(a){
  a.sort((a,b)=>a-b)
  return (a[(a.length-1)>>1]+a[a.length>>1])/2
}
const summary={tones:rows.length,maxMonoError:Math.max(...rows.map(r=>r.err)),registers:[]}
for(const [low,high] of [[21,40],[41,60],[61,76],[77,91],[92,108]]){
  const subset=rows.filter(x=>x.m>=low&&x.m<=high)
  const [sideDB,oldDB]=[0,1].map(i=>median(subset.map(x=>x.sides[i])))
  assert(sideDB< -2&&sideDB> -16)
  if(high<=76)assert(sideDB>oldDB+2)
  summary.registers.push({low,high,sideDB,oldDB})
}
// Isolate the extra observation of the three-wire unisons. A softer
// re-strike while the pedal is down must preserve the mono pressure.
const center=structuredClone(fit)
for(const row of center.close.treble.direction)row[0]=row[1]=0
const dry=[pairs[0],makeDSP(wasm,scale,rate,center)]
let monoError=0,sideEnergy=0,total=0
for(const m of [60,68,71,72,75,76,78,79,84,88]){
  for(const {d} of dry){
    d.reset()
    d.controls(0,0,.08)
    d.voicing(0)
    d.pedal(64,1)
    d.settleTray()
  }
  for(let i=0;i<416;i++){
    for(const {d} of dry){
      if(i===0)d.hit(m-21,blows[115])
      if(i===70)d.up(m-21)
      if(i===104)d.hit(m-21,blows[53])
      if(i===220)d.up(m-21)
      if(i===328)d.pedal(64,0)
      d.render(128)
    }
    for(let j=0;j<128;j++){
      const l=dry[0].L[j],r=dry[0].R[j],x=dry[1].L[j],y=dry[1].R[j]
      monoError+=(l+r-x-y)**2
      sideEnergy+=(l-r-x+y)**2
      total+=(l+r)**2
    }
  }
}
summary.wireMonoError=Math.sqrt(monoError/total)
summary.wireSideRms=Math.sqrt(sideEnergy/total)
assert(summary.wireMonoError<1e-5&&summary.wireSideRms>.003&&summary.wireSideRms<.36)
console.log(JSON.stringify(summary))
