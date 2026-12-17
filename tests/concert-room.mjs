// Test the four measured paths, then the complete room with real gestures.
import {strict as assert} from 'node:assert'
import {createHash} from 'node:crypto'
import {isolated,src} from './probe.mjs'
import {Engine} from '../src/audio/engine.mjs'
import {settings} from '../src/audio/sequence.mjs'
import {scale,blows} from '../src/audio/scale.mjs'

const d=isolated('hall')
const input=src('src/audio/concert.f32')
const response=new Float32Array(input.buffer,input.byteOffset,input.length/4)
const matrix=Array.from({length:4},(_,ch)=>response.filter((x,j)=>j%4===ch))
assert.equal(response.length,4*36000)
assert(matrix.every(path=>path.every(Number.isFinite)&&path.findIndex(y=>y!==0)>=240))
const buffer=[0,1].map(i=>new Float32Array(d.memory.buffer,d.output(i),1024))
const db=(a,b)=>10*Math.log10(a/b)
function energy(pcm,start=0,end=pcm[0].length){
  let x=0
  for(const channel of pcm)for(let i=start;i<end;i++)x+=channel[i]**2
  return x
}
function power(x,hz,rate){
  let re=0,im=0
  const w=2*Math.PI*hz/rate
  for(let i=0;i<x.length;i++){
    re+=Math.cos(w*i)*x[i]
    im-=Math.sin(w*i)*x[i]
  }
  return re*re+im*im
}
function responseAt(rate,channel,size){
  const xy=[new Float32Array(2*rate),new Float32Array(2*rate)]
  for(let offset=0;offset<2*rate;offset+=size){
    const n=Math.min(size,2*rate-offset)
    d.concertImpulse(n,offset?-1:channel)
    for(let j=0;j<2;j++)xy[j].set(buffer[j].subarray(0,n),offset)
  }
  return xy
}
const sha256=createHash('sha256').update(input).digest('hex')
const rates=[]
for(const rate of [24000,32000,44100,48000,88200,96000,192000]){
  d.init(rate)
  let peakErrorDb=0,maxLate=0
  for(let ch=0;ch<2;ch++){
    d.reset()
    const pcm=responseAt(rate,ch,127)
    const full=energy(pcm)
    assert(full>1e-4)
    assert(energy(pcm,0,Math.floor(.009*rate))<full*1e-10)
    const late=energy(pcm,Math.ceil(rate*1.52))
    assert(late<full*1e-11)
    maxLate=Math.max(maxLate,late/full)
    const other=energy([pcm[1-ch]])/full
    assert(other>.12&&other<.88,'wrong stereo routing')
    for(let c=0;c<2;c++){
      const ref=matrix[2*ch+c]
      if(rate===24000){
        let residue=0
        for(let j=0;j<ref.length;j++)residue+=(pcm[c][j]-ref[j])**2
        assert(residue<1e-11*full,'native-rate impulse changed')
      }
      for(const hz of [72,135,327,521,821,1250,2028,4400,8339]){
        const p=power(ref,hz,24000)
        if(p<.00001)continue
        const error=Math.abs(db(power(pcm[c],hz,rate),p))
        peakErrorDb=Math.max(peakErrorDb,error)
        assert(error<.003,[rate,ch,c,hz,error].join(' / '))
      }
    }
    // Reset while there is still a full tail, then render silence.
    d.concertImpulse(957,ch)
    d.reset()
    assert.equal(energy(responseAt(rate,-1,609)),0)
    d.reset()
    assert.deepEqual(responseAt(rate,ch,512),pcm)
  }
  rates.push({rate,peakErrorDb,maxLate})
}
const module=new WebAssembly.Module(src('src/audio/physical.wasm'))
const gestures=[]
for(const rate of [44100,48000,96000]){
  const e=new Engine(module,scale,rate)
  const count=t=>Math.round(rate*t)
  const render=n=>{
    const x=[new Float32Array(n),new Float32Array(n)]
    e.render(...x)
    return x
  }
  const synth=e.synth.d
  function stroke(keys,hall,mix){
    e.clear()
    e.apply({...settings,hall,mix})
    for(const k of keys)synth.hit(k-21,blows[75])
    const first=render(count(.28))
    for(const k of keys)synth.up(k-21)
    const tail=render(count(1.9))
    return {first,tail}
  }
  for(const keys of [[56],[68],[36,48,55,60,64,72],[53,59,62,69,76,84]]){
    const dry=stroke(keys,0,0)
    for(const hall of [1,2])assert.deepEqual(stroke(keys,hall,0),dry)
    const natural=stroke(keys,2,settings.mix)
    const body=energy(natural.first)/natural.first[0].length
    const level=(a,b)=>db(energy(natural.tail,count(a),count(b))/(count(b)-count(a)),body)
    const drop=level(.13,.16),fade=level(.5,.65),floor=level(1.65,1.9)
    const attack=db(energy(natural.first,0,count(.028)),energy(dry.first,0,count(.028)))
    assert(Math.abs(attack)<6)
    assert(drop<0&&drop> -45&&fade<drop&&floor< -56,[rate,keys,drop,fade,floor].join(' '))
    gestures.push({rate,keys,attack,drop,fade,floor})
  }
  // Change gain, action level and perspective mid-wave. The first sample
  // must continue smoothly. A completed volume fade must be exactly silent.
  e.clear()
  e.apply(settings)
  for(const k of [33,45,60,63,67,74])synth.hit(k-21,blows[83])
  render(count(.147))
  const memory=new Uint8Array(synth.memory.buffer)
  function change(options){
    const clock=e.clock,original=memory.slice()
    const a=render(1)
    e.clock=clock
    memory.set(original)
    e.apply({...settings,...options},true)
    const b=render(1)
    for(let c=0;c<2;c++)assert(Math.abs(a[c][0]-b[c][0])<.0002,'abrupt control change')
  }
  change({mix:0,mechanical:0})
  render(count(.007))
  change({mix:.78,mechanical:1})
  render(count(.019))
  change({hall:0})
  render(count(.053))
  change({hall:2})
  render(count(.027))
  change({gain:0})
  render(count(.022))
  assert.equal(energy(render(1771)),0)
  change({gain:settings.gain})
  assert(energy(render(count(.08)))>0)
  e.clear()
  assert.equal(energy(render(count(.22))),0)
}
console.log(JSON.stringify({concertRoom:{sha256,rates,gestures}},
  (_,x)=>typeof x==='number'?+x.toPrecision(6):x))
