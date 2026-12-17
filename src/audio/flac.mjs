// Dedicated worker. The build embeds libFLAC and its WASM in this script,
// so even file:// exports need no downloads or external encoder service.
import {physicalWave} from './offline.mjs'

const codec=self.Flac
const ready=new Promise(resolve=>codec.isReady()?resolve():codec.on('ready',resolve))
function encoder(frames){
  const id=codec.create_libflac_encoder(48000,2,24,5,frames,true)
  const parts=[]
  let metadata,written=0
  const check=ok=>{if(!ok)throw Error('Could not encode this performance as FLAC.')}
  check(id&&codec.init_encoder_stream(id,bytes=>parts.push(bytes),info=>{metadata=info})===0)
  return {
    write(left,right,gain=1){
      // Keep the full float render until the single conversion to 24 bits.
      const scale=gain*8388607
      const pcm=new Int32Array(left.length*2)
      for(let i=0;i<left.length;i++){
        pcm[i*2]=Math.max(-8388608,Math.min(8388607,Math.round(left[i]*scale)))
        pcm[i*2+1]=Math.max(-8388608,Math.min(8388607,Math.round(right[i]*scale)))
      }
      check(codec.FLAC__stream_encoder_process_interleaved(id,pcm,left.length))
      written+=left.length
    },
    finish(){
      const ok=codec.FLAC__stream_encoder_finish(id)
      codec.FLAC__stream_encoder_delete(id)
      check(ok&&metadata&&written===frames&&metadata.total_samples===frames)
      // A streaming sink cannot seek back to STREAMINFO. The length is
      // supplied up front. Fill in the measured frame sizes and PCM MD5.
      const info=parts[0].length===4?parts[1]:parts[0].subarray(4)
      check(info.length>=38&&(info[0]&127)===0&&metadata.md5sum.length===32)
      const size=(i,n)=>info.set([n>>>16,n>>>8,n],i)
      size(8,metadata.min_framesize)
      size(11,metadata.max_framesize)
      info.set(metadata.md5sum.match(/../g).map(byte=>parseInt(byte,16)),22)
      return new Blob(parts,{type:'audio/flac'})
    }
  }
}
let stream
self.onmessage=async({data})=>{
  try{
    await ready
    if(data.events){
      const blob=await physicalWave(data,done=>self.postMessage({done}),encoder)
      self.postMessage(blob)
    }else if(data.finish)self.postMessage(stream.finish())
    else{
      if(data.frames)stream=encoder(data.frames)
      else stream.write(data.left,data.right,data.gain)
      self.postMessage({accepted:true})
    }
  }catch(error){self.postMessage({error:error.message||String(error)})}
}
