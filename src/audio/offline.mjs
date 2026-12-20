import {Engine} from './engine.mjs'
import {preparedEngine} from './transport.mjs'
import {wav,waveHeader,pcm16,stereoPeak,normalGain} from './wave.mjs'

const rate=48000
function frames(duration){
  const n=Math.ceil(duration*rate)
  if(!(n>0&&Number.isFinite(n)))throw Error('An audible duration is required.')
  return n
}

// Keep one instrument and one clock across the whole score. The same
// rendering loop feeds the local tools and the browser's WAV worker.
function render(engine,{lune,events,value,offset=0,held={}},n,write){
  engine.apply(value)
  // Keep floating-point headroom until we know the peak of both channels.
  engine.synth.d?.unbounded(1)
  if(lune)engine.lune.guard=false
  // Sostenuto catches notes already held, so it follows only the score
  // during a fresh export. Manual soft and sustain settings carry over.
  engine.scheduleFrom(events,offset,null,{64:held[64],67:held[67]})
  const fade=Math.min(Math.floor(.5*n),rate*(lune?.012:1.5))
  const left=new Float32Array(rate),right=new Float32Array(rate)
  for(let first=0;first<n;first+=rate){
    const count=Math.min(rate,n-first)
    engine.render(left,right,0,count)
    for(let i=Math.max(0,n-first-fade);i<count;i++){
      const amount=(n-first-i-1)/fade
      left[i]*=amount;right[i]*=amount
    }
    write(left.subarray(0,count),right.subarray(0,count),first)
  }
}

export function offline(data,progress=()=>{}){
  const n=frames(data.duration)
  const left=new Float32Array(n),right=new Float32Array(n)
  const engine=new Engine(data.module,data.scale,rate,data.profile,data.lune)
  render(engine,data,n,(l,r,first)=>{
    left.set(l,first);right.set(r,first)
    if(!(first%(5*rate)))progress(first/n)
  })
  return {left,right,rate,buffer:wav(left,right,rate)}
}

// Browser-managed Blob storage avoids allocating continuous float and PCM
// arrays for an entire sonata. Convert one second at a time, with one gain
// for the whole performance so soft passages keep their relative dynamics.
export async function physicalWave(data,progress=()=>{},encoder){
  const n=frames(data.duration+(data.lune?5:2)),blocks=[]
  // In WebKit a file-origin blob worker can create and return a Blob,
  // but reading it back fails with NotReadableError. Keep one-second
  // float blocks for that worker and release each as we encode it.
  const agent=globalThis.navigator?.userAgent||''
  const keepFloats=globalThis.location?.href.startsWith('blob:null/')&&
    agent.includes('AppleWebKit/')&&!/Chrom(e|ium)\//.test(agent)
  let peak=0
  render(preparedEngine(data,rate),data,n,(left,right,first)=>{
    peak=Math.max(peak,stereoPeak(left,right))
    if(keepFloats){
      const pair=new Float32Array(left.length+right.length)
      pair.set(left)
      pair.set(right,left.length)
      blocks.push(pair)
    }else blocks.push(new Blob([left,right]))
    progress(.95*(first+left.length)/n)
  })
  const gain=normalGain(peak),stream=encoder?.(n),parts=stream?[]:[waveHeader(n,rate)]
  for(let i=0;i<blocks.length;i++){
    const pair=keepFloats?blocks[i]:new Float32Array(await blocks[i].arrayBuffer())
    blocks[i]=null
    const middle=pair.length/2
    if(stream)stream.write(pair.subarray(0,middle),pair.subarray(middle),gain)
    else parts.push(new Blob([pcm16(pair.subarray(0,middle),pair.subarray(middle),gain)]))
    if(!(i%10))progress(.95+.05*i/blocks.length)
  }
  progress(1)
  return stream?stream.finish():new Blob(parts,{type:'audio/wav'})
}
