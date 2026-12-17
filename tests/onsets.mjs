// Distinguish finite acoustic attack time from the sample clock in chords.mjs.
// Compare each chord member from rest to remove masking and interference.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {Engine} from '../src/audio/engine.mjs'
import {scale,blows} from '../src/audio/scale.mjs'
import {settings} from '../src/audio/sequence.mjs'
import {chords} from '../src/audio/examples.mjs'
import {repertoire} from '../src/score/score.mjs'
import '../tools/read-scores.mjs'

const wasm=new WebAssembly.Module(fs.readFileSync('src/audio/physical.wasm'))
const rate=48000,engine=new Engine(wasm,scale,rate)
engine.apply({...settings,gain:.2})
const {d,L,R}=engine.synth
const levels=[-20,-10,-6]
const memo=new Map()
function onset({midi,velocity}){
  const v=Math.round(velocity),key=midi*128+v
  if(memo.has(key))return memo.get(key)
  d.reset()
  d.hit(midi-21,blows[v])
  const sum=new Float64Array(6145)
  for(let i=0;i<sum.length-1;i+=128){
    d.render(128)
    for(let j=0;j<128;j++)sum[i+j+1]=sum[i+j]+L[j]**2+R[j]**2
  }
  // First 1 ms window exceeding the indicated fraction of the mean
  // 12–120 ms pressure energy. Times are window midpoints in ms.
  const target=(sum[5760]-sum[576])/(5760-576)
  const times=levels.map(db=>{
    const t=48*target*10**(db/10)
    let j=0
    while(j<sum.length-48&&sum[j+48]-sum[j]<t)j++
    assert(j<sum.length-48&&t>0)
    return (j+24)/48
  })
  memo.set(key,times)
  return times
}
const spreads=[],opening=[]
let roll
for(const {id} of repertoire){
  const {notes}=JSON.parse(fs.readFileSync('private/lab/'+id+'.json'))
  // A roll includes an intentional performance offset. Add each measured
  // attack delay to its own timestamp, outside the simultaneous statistics.
  if(id==='debussy'){
    const start=chords.debussy.time
    const group=notes.filter(n=>n.time>=start&&n.time<=start+.170)
    assert.equal(group.length,7)
    const attacks=group.map(n=>1000*(n.time-start)+onset(n)[0])
    roll={performed:1000*(group.at(-1).time-start),acoustic:Math.max(...attacks)-Math.min(...attacks)}
    assert.equal(Math.round(roll.performed),169)
    assert(Math.abs(roll.acoustic-roll.performed)<6)
  }
  const groups=Object.values(Object.groupBy(notes,n=>n.time)).filter(g=>g.length>1)
  for(const group of groups){
    const times=group.map(onset)
    const spread=levels.map((_,j)=>{
      const a=times.map(t=>t[j])
      return Math.max(...a)-Math.min(...a)
    })
    if(id==='bells'&&!opening.length)opening.push(...times)
    spreads.push(spread)
  }
}
const summary=levels.map((db,i)=>{
  const sorted=spreads.map(s=>s[i]).sort((a,b)=>a-b)
  const q=p=>sorted[Math.round((sorted.length-1)*p)]
  return {db,median:q(.5),p95:q(.95),max:q(1)}
})
console.log(JSON.stringify({chords:spreads.length,gestures:memo.size,units:'ms',opening,roll,summary}))
assert.equal(spreads.length,190)
assert.equal(opening.length,5)
assert(summary[0].p95<6)
assert(summary[0].max<12)
