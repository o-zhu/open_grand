// Check the score readers, finger timing, and the render clock as one path.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {Engine} from '../src/audio/engine.mjs'
import {concertPreset,plan,HIT} from '../src/audio/sequence.mjs'
import {scale} from '../src/audio/scale.mjs'
import {laboratory} from '../src/audio/analysis.mjs'
import {chords} from '../src/audio/examples.mjs'
import {repertoire} from '../src/score/score.mjs'
import '../tools/read-scores.mjs'

const wasm=new WebAssembly.Module(fs.readFileSync(new URL('../src/audio/physical.wasm',import.meta.url)))
laboratory(wasm).voicing(concertPreset.voice)
// [exactly simultaneous groups, adjacent nonzero offsets under 32 ms].
// Count the latter separately. Some are rolls, others are rapid passages.
const counts={debussy:[5,560],chopin:[2,358],zimerman:[117,8650],
  bach:[9,798],mendelssohn:[6,611],nutcracker:[24,3264],smile:[15,826],bells:[51,0]}
assert.deepEqual(repertoire.map(s=>s.id),Object.keys(counts))
for(const id of Object.keys(chords))assert.ok(Object.hasOwn(counts,id))
const tempi=[.4,1,1.5],rates=[44100,48000,96000]
const stats={chords:0,offsets:0,notes:0,total:0,rates,tempi,dispatches:0,maxSpreadSamples:0}
const renders=[]
const fingerprint=()=>{
  const h=createHash('sha256')
  for(const file of ['model.json','physical.wasm','voicing.mjs','sequence.mjs','hall.mjs','scale.mjs']){
    h.update(fs.readFileSync('src/audio/'+file))
  }
  return h.digest('hex')
}
const sha256=fingerprint()
for(const [id,expected] of Object.entries(counts)){
  const score=JSON.parse(fs.readFileSync('private/lab/'+id+'.json'))
  // Check each listening example against the freshly interpreted score.
  const ex=chords[id]
  if(ex){
    // The study brings the performed G♭ roll together in one frame.
    const span=id==='debussy' ? .170 : 0
    const notes=score.notes.filter(n=>n.time>=ex.time&&n.time<=ex.time+span)
    assert.equal(notes[0].time,ex.time)
    if(span)assert.equal(Math.round(1000*(notes.at(-1).time-ex.time)),169)
    notes.sort((a,b)=>a.midi-b.midi)
    assert.deepEqual(notes.map(n=>[n.midi,n.velocity]),ex.notes,id+' listening example')
  }
  const groups=Object.values(Object.groupBy(score.notes,n=>n.time)).filter(g=>g.length>1)
  const offsets=score.notes.filter((n,i,a)=>i&&n.time>a[i-1].time&&n.time-a[i-1].time<.032)
  assert.deepEqual([groups.length,offsets.length],expected,id+' timing')
  stats.offsets+=offsets.length
  stats.chords+=groups.length
  stats.notes+=groups.flat().length
  stats.total+=score.notes.length
  for(const tempo of tempi){
    const song=plan(score,tempo)
    for(const rate of rates){
      const engine=new Engine(wasm,scale,rate)
      const samples=[]
      const original=engine.accept.bind(engine)
      engine.accept=(evt,live)=>{
        if(evt[1]===HIT)samples.push([evt[2],engine.clock])
        original(evt,live)
      }
      // Exercise the actual render scheduler and hit dispatch across every
      // work without integrating the entire concert in the timing test.
      // Set FULL_AUDIO=1 to additionally solve all the strings and the room.
      if(!process.env.FULL_AUDIO)engine.synth.d={...engine.synth.d,render(){}}
      engine.apply(concertPreset)
      engine.scheduleFrom(song.events,0,null,{64:concertPreset.sustain})
      const L=new Float32Array(2053),R=new Float32Array(L.length)
      let peak=0
      while(engine.index<song.events.length){
        engine.render(L,R)
        if(process.env.FULL_AUDIO){
          for(let j=0;j<L.length;j++)peak=Math.max(peak,Math.abs(L[j]),Math.abs(R[j]))
        }
      }
      if(process.env.FULL_AUDIO){
        assert(peak>0&&peak<1,`${id} at ${rate} Hz / ${tempo}× peak ${peak}`)
        renders.push({id,rate,tempo,peak})
        console.log(JSON.stringify(renders.at(-1)))
      }
      assert.equal(samples.length,score.notes.length)
      let last=-1,frame
      for(const [i,n] of score.notes.entries()){
        const [midi,clock]=samples[i]
        assert.equal(midi,n.midi)
        assert.equal(clock,Math.round(rate*(n.time/tempo)))
        if(n.time===last)stats.maxSpreadSamples=Math.max(stats.maxSpreadSamples,Math.abs(frame-clock))
        else frame=clock
        last=n.time
      }
      stats.dispatches+=samples.length
    }
  }
}
// Check the real oscillator states across a block boundary. A scheduled
// impact excites every hammer in the same frame even with unequal velocities.
for(const rate of rates){
  const engine=new Engine(wasm,scale,rate),when=2048.43/rate
  const notes=[28,40,54,65,77,86,93,104].map((midi,i)=>({midi,velocity:8+16*i,time:when,duration:.32}))
  const song=plan({notes,duration:1,pedals:[]})
  assert.ok(new Set(song.strokes.map(e=>e.start)).size>1)
  engine.scheduleFrom(song.events)
  const render=n=>engine.render(new Float32Array(n),new Float32Array(n))
  render(2048)
  for(const {midi} of notes)assert.equal(engine.synth.d.diagnostic(midi-21,6),0)
  render(1)
  for(const {midi} of notes){
    const i=midi-21
    assert.equal(engine.synth.d.diagnostic(i,6),1)
    assert.equal(Math.round(rate*engine.synth.d.diagnostic(i,17)),1)
    assert.ok(engine.synth.d.diagnostic(i,8)>0)
  }
}
assert.equal(stats.maxSpreadSamples,0)
if(process.env.FULL_AUDIO){
  assert.equal(sha256,fingerprint(),'Audio files changed during the concert')
  assert.equal(renders.length,repertoire.length*tempi.length*rates.length)
  fs.mkdirSync('private/qa',{recursive:true})
  fs.writeFileSync('private/qa/concert.json',JSON.stringify({sha256,...stats,renders},null,2)+'\n')
}
console.log(JSON.stringify(stats))
