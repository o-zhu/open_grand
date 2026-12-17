// Lune II. Only piano renders live here. No reference recording is distributed.
export async function asset(name){
  if(globalThis.luneRead)return globalThis.luneRead(name)
  const response=await fetch(new URL('lune/'+name,document.baseURI))
  if(!response.ok)throw new Error('Unable to load Lune II. Reload to retry.')
  return response.arrayBuffer()
}
let bank
export function loadBank(context){
  if(bank)return bank
  bank=(async()=>{
    const compact=matchMedia('(max-width: 760px)').matches
    const decoder=new OfflineAudioContext(2,1,24000)
    const [data,hall]=await Promise.all([asset('layers.json'),asset('hall.wav')])
    const map=JSON.parse(new TextDecoder().decode(data))
    const ir=await context.decodeAudioData(hall)
    const layers=await Promise.all(map.filter((_,i)=>!compact||i%2===0).map(async keys=>{
      const raw=await asset('keys-'+keys[0].velocity+'.mp3')
      const buffer=await decoder.decodeAudioData(raw)
      // Some native decoders retain MP3 encoder delay and trailing padding.
      const last=keys[87],excess=buffer.duration-(last.offset+last.duration+.05)
      if(excess>.022)for(const k of keys)k.offset+=1105/48000
      return {buffer,keys}
    }))
    return {layers,ir}
  })().catch(e=>{bank=null;throw e})
  return bank
}
