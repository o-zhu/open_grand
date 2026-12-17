import assert from 'node:assert/strict'
import { geometry } from '../tools/board/extract.mjs'
import { modes, boardDB, bridgeAdmittance } from '../src/board/board.mjs'
import { field, modeGrid, sampleMode } from '../src/board/field.mjs'

import {modeTracker} from '../src/board/follow.mjs'
import packed from '../src/board/admittance.json' with {type:'json'}

const live=geometry()
const agree=(map,raw)=>{
  assert.equal(map.length,raw.length)
  for(let i=0;i<raw.length;i++)for(let j=0;j<2;j++)assert(Math.abs(map[i][j]-raw[i][j])<6e-7)
}
agree(field.points,live.points)
agree(field.outline,live.outline)
for(const name of ['ribs','bridges']){
  assert.equal(field[name].length,live[name].length)
  for (const [i,r] of live[name].entries())agree(field[name][i],r.path)
}
assert.equal(modes.length,40)
const rms=a=>Math.sqrt(a.reduce((y,x)=>y+x*x,0)/a.length)
for(const data of [modes.flatMap(m=>m.weights),modes.flatMap(m=>[m.left,m.right])]){
  assert(Math.abs(rms(data)-1)<1e-4)
  assert(data.every(n=>Math.abs(n)<5))
}
const correlations=[]
for(const [i,m] of modes.entries()){
  assert(m.hz>0 && (i===0||m.hz>modes[i-1].hz))
  assert(m.loss>0 && m.loss<.03*2*Math.PI*m.hz)
  assert.equal(m.weights.length,88)
  const grid=modeGrid(i)
  assert.equal(grid.length,field.nx*field.nz)
  assert(Math.abs(Math.max(...grid.map(Math.abs))-127)<1e-6)
  const observations=live.points.map(p=>sampleMode(i,...p))
  const similarity=observations.reduce((a,f,j)=>a+f*m.weights[j],0)/(88*rms(observations)*rms(m.weights))
  assert(similarity>.94,'check bridge registration in mode '+(i+1))
  correlations.push(similarity)
}
assert.equal(boardDB(109,440),0)
assert.equal(boardDB(20,440),0)
for(let key=21;key<=108;key++){
  // Examine both sides of every interpolated knot and support fade.
  for(const hz of [30,50,950,1200,...Array.from({length:130},(_,j)=>30*2**(j/24))])
    assert(Math.abs(boardDB(key,hz-1e-7)-boardDB(key,hz+1e-7))<1e-5)
  let peak=0
  for(let hz=0;hz<=1250;hz+=.25){
    const result=boardDB(key,hz)
    assert(Math.abs(result)<=4)
    if(hz<=30||hz>=1200) assert.equal(result,0)
    peak=Math.max(Math.abs(result),peak)
  }
  assert(peak>.25)
}
console.log('All 88 contacts and 40 modes checked. Minimum map-to-force cosine similarity',Math.min(...correlations))

// Verify the worklet's bit unpacking independently of its implementation.
for(const [m,f] of [[20,100],[109,300],[NaN,31],[65.2,300],[55,NaN],[60,Infinity],[62,-1],[60,30],[71,1200]])
  assert.equal(bridgeAdmittance(m,f),1)
let mean=0, n=0, low=Infinity, high=0
for(let k=21;k<=108;k++){
  const row=Buffer.from(packed[k-21],'base64')
  assert.equal(row.length,130)
  for(let i=0;i<row.length;i++){
    const hz=30*2**(i/24), expected=(row[i]-196)/14
    if(hz>=50 && hz<=950) assert(Math.abs(Math.log2(bridgeAdmittance(k,hz))-expected)<1e-9)
    assert(Math.abs(bridgeAdmittance(k,hz-1e-7)-bridgeAdmittance(k,hz+1e-7))<1e-5)
  }
  for(let hz=30;hz<=1200;hz+=.5){
    const ratio=bridgeAdmittance(k,hz)
    assert(Number.isFinite(ratio)&&ratio>0)
    if(hz>=100 && hz<=1000){mean+=ratio;n++}
    low=Math.min(ratio,low);high=Math.max(ratio,high)
  }
}
assert(Math.abs(mean/n-1)<.04)
assert(bridgeAdmittance(21,67)!==bridgeAdmittance(41,67))
console.log('Mean-normalized bridge conductance in 100–1000 Hz',mean/n,'overall range',low,high)

// Follow mode. A fresh telemetry source has priority over prior estimates.
// Subsequent frames respect a 90 ms time constant, hysteresis and minimum hold.
const tracker=modeTracker(40), data=new Float32Array(40)
let index=9
const step=(t,live=true)=>{
  const result=tracker.measure(data,t,index,live)
  index=result.index
  return result.total
}
data[7]=1
assert.equal(step(0,false),1)
assert.equal(index,7)
data.fill(0)
assert.equal(step(.02),0)
assert.equal(index,7)
data[3]=1e-16
assert(step(.02)>0)
assert.equal(index,3)
data[3]=0
data[22]=1e-16
step(.11)
assert(Math.abs(tracker.averaged[22]/data[22]-(1-Math.exp(-1)))<1e-10)
assert.equal(index,3)
step(.32)
assert.equal(index,22)
data[3]=1.15e-16
step(.95)
assert.equal(index,22)
data[3]=1.5e-16
step(1.2)
assert.equal(index,3)
data.fill(0)
assert.equal(step(1.3),0)
assert.equal(index,3)
assert(tracker.averaged.every(y=>y===0))
data[39]=1
step(1.35,false)
assert.equal(index,39)
data[0]=2
step(.9)
assert.equal(index,0)
console.log('Mode telemetry, source selection, smoothing, silence, hysteresis and time rewind passed')
