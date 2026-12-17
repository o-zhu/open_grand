import {asset} from './lune-assets.mjs'
import {concertPreset,settings,reflectionDelay,reflectionLevel} from './sequence.mjs'
import {waveHeader,pcm16} from './wave.mjs'
import concerts from './concerts.json' with {type:'json'}

// The original zero-pedal renders of the first two studies remain available
// at their calibrated settings. The preset editions include lighter damper
// contact. In both cases the last reflected return stays under live control.
const original={pires:5,cho:2}
export function masterID(song,value,held={}){
  const id=song.performanceID
  if(!value.studio||!id||song.tempo!==1||song.continuous||value.hall!==2||value.mix<settings.mix||
     value.voice||held[66]||held[67])return null
  const pedal=Number(held[64]||0)
  if(concerts[id]&&pedal===concertPreset.sustain)return id
  return original[id]&&!pedal&&value.mix===settings.mix?id+'-original':null
}

const cache=new Map()
function read(context,id,index){
  const key=id+'/'+index
  if(cache.has(key)){
    const promise=cache.get(key)
    cache.delete(key);cache.set(key,promise)
    return promise
  }
  const data=(async()=>{
    const score=concerts[id]
    if(!score){
      const name=id.replace(/-original$/,'')
      const parts=await Promise.all(Array.from({length:original[name]},(_,i)=>asset(name+'-'+i+'.bin')))
      return context.decodeAudioData(await new Blob(parts).arrayBuffer())
    }
    const bytes=await asset('recital-'+id+'-'+index+'.bin')
    const buffer=await context.decodeAudioData(bytes)
    const expected=Math.min(score.chunk,score.frames-index*score.chunk)
    if(buffer.numberOfChannels!==2||buffer.sampleRate!==score.rate||buffer.length!==expected)
      throw Error('A concert segment could not be decoded accurately.')
    return buffer
  })().catch(e=>{if(cache.get(key)===data)cache.delete(key);throw e})
  cache.set(key,data)
  // A 25-minute sonata needs only the current and following sections in RAM.
  while(cache.size>(concerts[id]?3:1))cache.delete(cache.keys().next().value)
  return data
}

function volume(id,gain){
  const dial=gain/settings.gain
  if(dial<=1||!concerts[id])return dial
  // One constant gain for the entire performance. Reserve 0.8 dB of peak
  // headroom even at full volume without compressing crescendos.
  const ceiling=10**((-.8-concerts[id].peak)/20)
  return 1+(dial-1)*Math.min(1,(ceiling-1)/(.78/settings.gain-1))
}

export async function prepareConcert(context,id,at){
  const score=concerts[id],step=score?score.chunk/score.rate:Infinity
  const count=score?Math.ceil(score.frames/score.chunk):1
  const index=score?Math.floor(at/step):0
  if(index>=count)throw Error('Outside the concert timeline.')
  const first=read(context,id,index)
  // For seeks immediately before a join, prepare both sides before starting.
  if(index+1<count&&(index+1)*step-at<3)
    await Promise.all([first,read(context,id,index+1)])
  const initial=await first
  return {start(when,value,onError){
    const input=context.createGain(),output=context.createGain()
    const delay=context.createDelay(.1),returnGain=context.createGain()
    const sources=new Set()
    let active=true
    delay.delayTime.value=reflectionDelay
    input.connect(output)
    input.connect(delay).connect(returnGain).connect(output)
    output.connect(context.destination)
    const level=volume(id,value.gain)
    output.gain.setValueAtTime(at>0?0:level,when)
    output.gain.linearRampToValueAtTime(level,when+.006)
    returnGain.gain.value=reflectionLevel(value.mix)
    function disconnect(){
      input.disconnect();delay.disconnect();returnGain.disconnect();output.disconnect()
    }
    async function schedule(i){
      if(!active||i>=count)return
      try{
        const buffer=i===index?initial:await read(context,id,i)
        if(!active)return
        const source=context.createBufferSource()
        source.buffer=buffer
        source.connect(input)
        sources.add(source)
        source.onended=()=>{
          sources.delete(source);source.disconnect()
          if(!active)return
          if(i===count-1){active=false;setTimeout(disconnect,110)}
          else schedule(i+2)
        }
        // Schedule on absolute sample boundaries. FLAC packets have no
        // encoder priming, so consecutive sources neither overlap nor fade.
        const offset=i===index?(score?at-index*step:at):0
        const stamp=i===index?when:when+i*step-at
        if(stamp<context.currentTime-.025)throw Error('Concert playback fell behind.')
        source.start(stamp,offset)
      }catch(error){
        if(active)onError(error)
      }
    }
    schedule(index);schedule(index+1)
    return {
      adjust(v){
        if(!active)return
        output.gain.setTargetAtTime(volume(id,v.gain),context.currentTime,.012)
        returnGain.gain.setTargetAtTime(reflectionLevel(v.mix),context.currentTime,.018)
      },
      stop(){
        if(!active)return
        active=false
        const t=context.currentTime
        output.gain.cancelScheduledValues(t)
        output.gain.setValueAtTime(output.gain.value,t)
        output.gain.linearRampToValueAtTime(0,t+.012)
        for(const s of sources)s.stop(t+.015)
        setTimeout(disconnect,70)
      }
    }
  }}
}

// Export without a 25-minute OfflineAudioContext. Carry the wet delay line
// through each file boundary exactly as in the Web Audio graph.
export async function exportConcert(id,value,progress,signal,stream){
  const score=concerts[id]
  const context=new OfflineAudioContext(2,1,48000)
  const count=score?Math.ceil(score.frames/score.chunk):1
  const frames=score?.frames??(await read(context,id,0)).length
  const parts=stream?[]:[waveHeader(frames,48000)]
  await stream?.start(frames)
  const amount=reflectionLevel(value.mix)
  const length=Math.round(reflectionDelay*48000)
  let tail=[new Float32Array(length),new Float32Array(length)]
  for(let i=0;i<count;i++){
    signal.throwIfAborted()
    const buffer=await read(context,id,i)
    const channels=[0,1].map(c=>{
      const input=buffer.getChannelData(c)
      if(!amount)return input
      const output=input.slice()
      for(let j=0;j<output.length;j++)output[j]+=amount*(j<length?tail[c][j]:input[j-length])
      tail[c]=input.slice(-length)
      return output
    })
    if(stream)await stream.write(...channels)
    else parts.push(pcm16(...channels))
    progress((i+1)/count)
  }
  signal.throwIfAborted()
  if(!stream)return new Blob(parts,{type:'audio/wav'})
}
