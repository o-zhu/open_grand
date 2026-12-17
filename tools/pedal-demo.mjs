// Vary only the right pedal. Keep the same microphone gain and touch for
// all three chords. Reset between takes so each starts in a quiet room.
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {wav} from '../src/audio/wave.mjs'
import {offline} from '../src/audio/offline.mjs'
import {settings,plan} from '../src/audio/sequence.mjs'
import {scale} from '../src/audio/scale.mjs'

const module=new WebAssembly.Module(readFileSync('src/audio/physical.wasm'))
const rate=48000,duration=5,n=duration*rate
const left=new Float32Array(3*n),right=new Float32Array(3*n)
const notes=[[43,63],[50,48],[59,49],[66,53],[69,57],[74,72]].map(([midi,velocity])=>({midi,velocity,time:.18,duration:.38}))
const {events}=plan({notes,pedals:[],duration})
const value={...settings,mix:.16}
for(const [j,depth] of [0,.50,1].entries()){
  const take=offline({module,scale,duration,events,value,held:{64:depth}})
  left.set(take.left,j*n)
  right.set(take.right,j*n)
}
mkdirSync('outputs/Recordings',{recursive:true})
writeFileSync('outputs/Recordings/Three pedal depths.wav',Buffer.from(wav(left,right,rate)))
