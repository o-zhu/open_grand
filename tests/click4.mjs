// Keep the board pulse, front duplex and returning action separate.
// All measurements use the production WebAssembly at 48 kHz.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Engine} from '../src/audio/engine.mjs'
import {scale,blows} from '../src/audio/scale.mjs'
import {HIT,UP,settings} from '../src/audio/sequence.mjs'
import {studyAction} from '../src/audio/listening.mjs'

const wasm=new WebAssembly.Module(readFileSync(new URL('../src/audio/physical.wasm',import.meta.url)))
const rate=48000,engine=new Engine(wasm,scale,rate)
const layers={full:[1,1,1,1,1],board:[0,1,0,0,0],ends:[0,0,0,0,1],strings:[1,0,0,0,0]}
function strike(midi,v,noise,layer='full',release=null){
  engine.apply({...settings,hall:0,voice:0,mix:0,gain:.2,mechanical:noise})
  engine.clear()
  engine.synth.d.layers(...layers[layer])
  const events=[[0,HIT,midi,blows[v]]]
  if(release!==null)events.push([release,UP,midi,0])
  engine.send(events)
  const n=48*(layer==='full'?280:12)
  const l=new Float32Array(n),r=new Float32Array(n)
  engine.render(l,r)
  return [l,r]
}
const db=x=>+(10*Math.log10(x)).toFixed(2)
function energy([l,r],a,b){
  let s=0
  for(let i=a;i<b;i++)s+=l[i]**2+r[i]**2
  return s
}
// Peak one-millisecond energy anywhere within the first twelve.
function peak(x){
  let p=0
  for(let i=0;i<=48*11;i++)p=Math.max(p,energy(x,i,i+48))
  return p
}
const attack=[]
for(const midi of [102,105,108]){
  for(const layer of [2,6,9,14,16]){
    const v=Math.round(5+116*(layer-1)/15)
    const full=strike(midi,v,0),board=strike(midi,v,0,'board')
    const quiet=strike(midi,v,0,'ends'),loud=strike(midi,v,1,'ends')
    const boardDB=db(12*peak(board)/energy(board,0,576))
    const frictionDB=db(energy(quiet,0,48)/energy(loud,0,48))
    const crestDB=db(268*peak(full)/energy(full,576,13440))
    const attenuationDB=db(peak(board)/peak(strike(midi,v,studyAction,'board')))
    assert.deepEqual(strike(midi,v,0,'strings'),strike(midi,v,studyAction,'strings'))
    // Ratios within each path avoid depending on the current mix.
    // The initial front-string response must remain nonzero.
    assert(Number.isFinite(frictionDB)&&frictionDB < -6)
    assert(Number.isFinite(crestDB)&&Number.isFinite(boardDB)&&crestDB<14)
    assert(attenuationDB< -3)
    if(midi===108)assert(boardDB<6.5)
    attack.push({midi,v,boardDB,frictionDB,crestDB,attenuationDB})
  }
}
console.table(attack)
let pairs=0,worstEdge=0
for(let midi=92;midi<=108;midi++)for(const v of [8,32,64,96,127]){
  // 120 ms falls on a worklet boundary. The controls and the held
  // comparison have exactly the same integration step sizes.
  assert.deepEqual(strike(midi,v,0,'full',.12),strike(midi,v,0))
  const held=strike(midi,v,.42),up=strike(midi,v,.42,'full',.12)
  let amplitude=0,edge=0,a=0,b=0
  for(let i=0;i<up[0].length;i++){
    const l=up[0][i]-held[0][i],r=up[1][i]-held[1][i]
    if(i<180*48)assert(l===0&&r===0)
    amplitude=Math.max(amplitude,l*l+r*r)
    edge=Math.max(edge,(l-a)**2+(r-b)**2)
    a=l;b=r
  }
  assert(amplitude>0&&edge/amplitude<.01)
  worstEdge=Math.max(worstEdge,edge/amplitude)
  pairs++
}
console.log({pairs,worstEdgeRelativeToReleasePeakDB:db(worstEdge)})
