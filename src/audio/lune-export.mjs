import {LuneSampler,scoreNotes} from './lune-sampler.mjs'
import {reflectionDelay} from './sequence.mjs'
import {normalGain,stereoPeak,waveHeader,pcm16} from './wave.mjs'

// Render the same local instrument as playback. Leave room for a complete
// sample and the full room response before each join, then discard the
// overlap. Two passes keep the peak gain constant without retaining a whole
// sonata in floating point. A short piece only needs one render.
export async function renderPiano(song,held,options,bank,progress,signal,stream){
  signal.throwIfAborted()
  const rate=48000,frames=Math.ceil((song.duration+5)*rate)
  const block=60*rate
  const history=Math.ceil(bank.longest+bank.ir.duration+reflectionDelay+.01)*rate
  const notes=scoreNotes(song,held)
  async function section(at){
    signal.throwIfAborted()
    const first=Math.max(0,at-history)
    const end=Math.min(frames,at+block)
    const ctx=new OfflineAudioContext(2,end-first,rate)
    const piano=new LuneSampler(ctx,ctx.destination,bank)
    piano.adjust(options)
    piano.go(song,first/rate,0,held,notes)
    const audio=await ctx.startRendering()
    signal.throwIfAborted()
    return [0,1].map(c=>audio.getChannelData(c).subarray(at-first))
  }
  let peak=0,only
  progress(.05)
  for(let at=0;at<frames;at+=block){
    const pair=await section(at)
    if(frames<=block)only=pair
    peak=Math.max(peak,stereoPeak(...pair))
    progress(.05+.45*Math.min(1,(at+block)/frames))
  }
  const gain=normalGain(peak),parts=stream?null:[waveHeader(frames,rate)]
  await stream?.start(frames)
  for(let at=0;at<frames;at+=block){
    const [left,right]=only||await section(at)
    if(stream)await stream.write(left,right,gain)
    else parts.push(pcm16(left,right,gain))
    progress(.5+.5*Math.min(1,(at+block)/frames))
  }
  if(parts)return new Blob(parts,{type:'audio/wav'})
}
