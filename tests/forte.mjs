// Regress the high, late unison beat against the same piano with its
// strong-strike voicing removed. Observe the wires without room, plate,
// duplex, action or sympathetic return, then check the complete piano.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {prepare} from '../src/audio/voicing.mjs'
import {scale,blows} from '../src/audio/scale.mjs'
import {settings} from '../src/audio/sequence.mjs'
import fit from '../src/audio/model.json' with {type:'json'}

const wasm=new WebAssembly.Module(readFileSync(new URL('../src/audio/physical.wasm',import.meta.url)))
const original=structuredClone(fit)
delete original.close.forte
// Hold the pressure weights at their attack values. This keeps the
// calibrated hammer speed, wire damping and initial projection intact.
const fixed=structuredClone(fit)
for(const curve of Object.values(fixed.close.forte.carry)){
  curve.early=curve.first
  curve.late=curve.first
}
function piano(rate,profile){
  const d=new WebAssembly.Instance(wasm,{env:Math}).exports
  const hz=Array.from({length:88},()=>[])
  prepare({...d,mode(...p){
    const [i,j,k,f]=p
    if(k===6)hz[i][j]=f
    d.mode(...p)
  }},scale,rate,profile)
  const data=[0,1].map(c=>new Float32Array(d.memory.buffer,d.output(c),1024))
  function render(n){
    const out=data.map(()=>new Float32Array(n))
    for(let a=0;a<n;a+=128){
      const frames=Math.min(n-a,128)
      d.render(frames)
      for(const c of [0,1])out[c].set(data[c].subarray(0,frames),a)
    }
    return out
  }
  function strike(m,v,mix=0,wires=true,hall=2){
    d.controls(mix,0,.2)
    d.spaceType(hall)
    d.reset()
    const k=+!wires
    d.layers(1,k,k,k,k)
    d.hit(m-21,blows[v])
    return render(Math.round(rate*.4))
  }
  return {d,hz,render,strike}
}
function maxPower([l,r]){
  let max=0
  for(let i=0;i<l.length;i++)max=Math.max(max,l[i]**2+r[i]**2)
  return max
}
function seventh(p,m,v,rate){
  const [l,r]=p.strike(m,v)
  const f=p.hz[m-21].toSorted((a,b)=>a-b)[1]
  assert(f>4000&&f<6000)
  const n=Math.round(rate*.018)
  const cs=new Float64Array(n),sn=new Float64Array(n)
  for(let i=0;i<n;i++){
    const w=.5-.5*Math.cos(2*Math.PI*i/(n-1))
    cs[i]=w*Math.cos(2*Math.PI*i*f/rate)
    sn[i]=w*Math.sin(2*Math.PI*i*f/rate)
  }
  function peak(a,b){
    let best=0,ms=a
    for(let t=a;t<=b;t++){
      let x=0,y=0,u=0,w=0
      const offset=Math.round(rate*(t-9)/1000)
      for(let j=0;j<n;j++){
        x+=l[offset+j]*cs[j];y+=l[offset+j]*sn[j]
        u+=r[offset+j]*cs[j];w+=r[offset+j]*sn[j]
      }
      const power=x*x+y*y+u*u+w*w
      if(power>best){best=power;ms=t}
    }
    return {best,ms}
  }
  const first=peak(9,71),late=peak(100,330)
  return {firstMs:first.ms,lateMs:late.ms,lateDb:+(10*Math.log10(late.best/first.best)).toFixed(2)}
}
function driveCheck(now,prior){
  // Hammer momentum is bounded. Gain stays independent of the number of
  // sounding strings and the physical diagnostic still sees the full blow.
  const {speed,span,db}=fit.close.forte.drive
  assert.equal(speed.length,56)
  const {d}=now
  for(let i=0;i<88;i++){
    d.reset()
    prior.d.reset()
    let last=0,makeup=0
    for(let v=1;v<=127;v++){
      d.hit(i,blows[v])
      prior.d.hit(i,blows[v])
      const actual=d.diagnostic(i,40)
      const ratio=d.diagnostic(i,32)/prior.d.diagnostic(i,32)
      const x=Math.max(0,blows[v]-speed[0])
      const expected=blows[v]-x+x/Math.hypot(1,x/span[i])
      assert(actual>last&&actual<speed[0]+span[i]&&Math.abs(actual-expected)<2e-6)
      assert(ratio>=makeup-2e-6&&Math.abs(20*Math.log10(ratio)-db[i][Math.max(0,v-72)])<2e-5)
      if(v<=72)assert.equal(ratio,1)
      last=actual;makeup=ratio
    }
    assert(makeup>1&&last<blows[127])
    d.probe(i,blows[127])
    assert.equal(d.diagnostic(i,40),Math.fround(blows[127]))
  }
  d.reset()
  prior.d.reset()
}

function activity(now,rate){
  const {d,render}=now
  function shade(chord,delay,v=71){
    d.reset()
    for(const m of chord)d.hit(m-21,blows[107])
    render(Math.round(rate*delay))
    d.hit(60-21,blows[v])
    return d.diagnostic(60-21,41)
  }
  const chord=[37,49,53,56,68,77]
  const quiet=shade([],0),one=shade([49],.12),many=shade(chord,.12)
  assert.equal(quiet,0)
  assert.equal(shade(chord,0),quiet)
  assert.equal(shade(chord,.12,25),quiet)
  assert(one>0&&many>one&&many<1)
  assert(Math.abs(many-shade(chord.toReversed(),.12))<1e-6)
  assert(shade(chord,1.6)<one)
  assert.equal(shade([],0),quiet)
  return {one,many}
}

function repeats(now,rate){
  // With the pedal held, compare the first frame of a repeated note
  // with the uninterrupted, already ringing string at the same sample.
  const {d,render}=now
  const offsets=[]
  d.layers(1,1,1,1,1)
  d.spaceType(2)
  d.controls(settings.mix,0,settings.gain)
  for(const m of [26,35,47,52,56,60,68,70,71,75,76,78,86,92,101,108]){
    for(const ms of [77,119,163]){
      const i=m-21
      function onset(repeat){
        d.reset()
        d.pedal(64,1);d.settleTray()
        d.hit(i,blows[112])
        render(Math.round(rate*(ms-31)/1000))
        d.up(i)
        render(Math.round(rate*.016))
        d.down(i)
        render(Math.round(rate*.015))
        if(repeat)d.hit(i,blows[80])
        return render(1).map(c=>c[0])
      }
      const a=onset(false),b=onset(true)
      offsets.push(20*Math.log10(Math.max(1e-12,Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]))))
    }
  }
  offsets.sort((a,b)=>a-b)
  const p95=offsets[Math.floor(.95*offsets.length)]
  assert(p95< -46)
  return {n:offsets.length,p95DbFS:+p95.toFixed(2),worstDbFS:+offsets.at(-1).toFixed(2)}
}
const beats=[],checks=[]
for(const rate of [44100,48000,96000]){
  const prior=piano(rate,original),now=piano(rate,fit),steady=piano(rate,fixed)
  for(const [m,v] of [[75,108],[76,112],[78,109],[79,99]]){
    const without=seventh(prior,m,v,rate),withForte=seventh(now,m,v,rate)
    const fixedPressure=seventh(steady,m,v,rate)
    const energy=now.d.diagnostic(m-21,14)
    assert(energy>0)
    assert.equal(steady.d.diagnostic(m-21,14),energy,'pressure envelope changed wire energy')
    // A secondary maximum should stay well behind the leading wave.
    // F sharp was nearly as strong 120 ms in as at first contact.
    const row={rate,m,v,without,withForte,fixedPressure}
    for(const {lateDb} of [withForte,fixedPressure]){
      assert(Number.isFinite(lateDb)&&lateDb< -9&&lateDb<without.lateDb-5,JSON.stringify(row))
    }
    if(m===78){
      // Isolate the decay from the slower rise of the radiated pressure.
      // Retain the dry stereo result as a separate regression check for
      // the shipped profile (-15.71 dB at 48 kHz, see docs/validation.md).
      assert(fixedPressure.lateDb< -16,JSON.stringify(row))
      assert(Math.abs(withForte.lateDb+15.71)<.1,JSON.stringify(row))
      assert(withForte.lateDb<without.lateDb-12,JSON.stringify(row))
    }
    beats.push(row)
  }
  for(const m of [35,48,68,78,98]){
    const soft=now.strike(m,72,.38,false)
    assert.deepEqual(soft,prior.strike(m,72,.38,false))
  }
  // Identical dry sound across all three rooms, even with the strong
  // strike field active. The test at zero action includes the board.
  const x=now.strike(78,113,0,false)
  for(const venue of [0,1])assert.deepEqual(now.strike(78,113,0,false,venue),x)
  // Shift from a hard chord to a quiet re-strike. Both attack fields,
  // the hall, and the strings must clear on stop and on a fresh attack.
  now.d.reset()
  now.d.spaceType(2);now.d.controls(.38,0,.2)
  now.d.pedal(64,1)
  for(const m of [35,47,52,57,76,78])now.d.hit(m-21,blows[112])
  const peak=maxPower(now.render(Math.round(rate*.1)))
  assert(peak>0&&peak<1)
  now.d.hit(78-21,blows[58])
  assert(maxPower(now.render(Math.round(rate*.09)))>0)
  now.d.reset()
  assert.equal(maxPower(now.render(Math.round(rate*.45))),0)
  assert.deepEqual(now.strike(78,113,0,false),x)
  if(rate===48000)driveCheck(now,prior)
  checks.push({rate,peak:+Math.sqrt(peak).toFixed(5),activity:activity(now,rate),repeats:repeats(now,rate)})
}
console.log(JSON.stringify({forte:{beats,checks}}))
