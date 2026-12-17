// Lune II. Only piano renders live here. No reference recording is distributed.
export async function asset(name){
  if(globalThis.luneRead)return globalThis.luneRead(name)
  const url=new URL('lune/'+name,document.baseURI)
  // Only the versioned instrument is reusable across performances.
  // Leave the optional Studio streams to the normal HTTP cache.
  const bankFile=!name.endsWith('.bin')
  if(bankFile)url.searchParams.set('bank','lune-ii-1')
  const response=await fetch(url,bankFile?{cache:'force-cache'}:{})
  if(!response.ok)throw new Error('Unable to load Lune II. Reload to retry.')
  return response.arrayBuffer()
}
let bank
export function loadBank(){
  if(bank)return bank
  bank=(async()=>{
    const compact=matchMedia('(max-width: 760px)').matches
    const decoder=new OfflineAudioContext(2,1,24000)
    const room=new OfflineAudioContext(2,1,48000)
    const hall=asset('hall.wav').then(bytes=>room.decodeAudioData(bytes))
    const keysReady=asset('layers.json').then(async data=>{
      const map=JSON.parse(new TextDecoder().decode(data))
      return Promise.all(map.filter((_,i)=>!compact||i%2===0).map(async keys=>{
        const raw=await asset('keys-'+keys[0].velocity+'.mp3')
        const buffer=await decoder.decodeAudioData(raw)
        // Some native decoders retain MP3 encoder delay and trailing padding.
        const last=keys[87],excess=buffer.duration-(last.offset+last.duration+.05)
        if(excess>.022)for(const k of keys)k.offset+=1105/48000
        return {buffer,keys}
      }))
    })
    const [layers,ir]=await Promise.all([keysReady,hall])
    const longest=Math.max(...layers.flatMap(layer=>layer.keys.map(key=>key.duration)))
    return {layers,ir,longest}
  })().catch(e=>{bank=null;throw e})
  return bank
}
