// Render through the player engine from the first sample of each score.
// Keep the entire room and pedal history, including Bach's prelude.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {dirname} from 'node:path'
import {performanceAtSource,instrument,rate} from './source.mjs'
import {duration,filmScore,tracks} from './timeline.mjs'

const target=process.argv[2]||'private/film/soundtrack-physical.wav'
const frames=t=>Math.round(t*rate)
const mix=new Float64Array(2*frames(duration))
const ease=x=>.5-.5*Math.cos(Math.PI*Math.min(1,Math.max(0,x)))

// Slow gain changes across phrases. Neither channel controls the other.
function level(t,points){
  let db=points[0][1]
  for(let i=1;i<points.length;i++){
    const [a,before]=points[i-1],[b,after]=points[i]
    db+=(after-before)*ease((t-a)/(b-a))
  }
  return 10**(db/20)
}

for(const {piece,start,end,offset,rise,fall,levels} of tracks){
  const e=instrument(performanceAtSource(piece,filmScore))
  const [first,last,shift,up,down]=[start,end,offset,rise,fall].map(frames)
  const left=new Float32Array(rate),right=new Float32Array(rate)
  let peak=0
  while(e.clock<last+shift){
    const at=e.clock-shift,count=Math.min(rate,last-at)
    e.render(left,right,0,count)
    for(let i=Math.max(0,first-at);i<count;i++){
      const j=at+i
      const gain=level(j/rate,levels)*ease((j-first)/(up-1))*ease((last-1-j)/(down-1))
      const l=left[i]*gain,r=right[i]*gain
      mix[2*j]+=l
      mix[2*j+1]+=r
      peak=Math.max(peak,Math.abs(l),Math.abs(r))
    }
  }
  assert(peak>0&&Number.isFinite(peak),'Invalid audio for '+piece)
  console.log(piece,'peak',peak.toFixed(4))
}

// Stereo PCM with reproducible triangular dither and silent endpoints.
const bytes=mix.length*3,wav=Buffer.alloc(44+bytes)
wav.write('RIFF',0);wav.writeUInt32LE(36+bytes,4);wav.write('WAVEfmt ',8)
wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(2,22)
wav.writeUInt32LE(rate,24);wav.writeUInt32LE(6*rate,28)
wav.writeUInt16LE(6,32);wav.writeUInt16LE(24,34)
wav.write('data',36);wav.writeUInt32LE(bytes,40)
let seed=847
function random(){
  seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5
  return (seed>>>0)/2**32
}
let peak=0
for(let i=2;i<mix.length-2;i++){
  peak=Math.max(peak,Math.abs(mix[i]))
  const sample=Math.round(mix[i]*2**23+random()-random())
  wav.writeIntLE(sample,44+3*i,3)
}
assert(peak<.8,'Check the film mix headroom')
mkdirSync(dirname(target),{recursive:true})
writeFileSync(target,wav)
console.log(target,'·',mix.length/2,'stereo frames at',rate,'Hz')
