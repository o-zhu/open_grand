// Feed the encoder one bounded stereo block at a time. A long performance
// should never queue another complete uncompressed copy on the main thread.
export async function withFlac(signal,render){
  signal.throwIfAborted()
  const worker=new Worker('./flac.js',{type:'module'})
  let rejectPending
  const abort=()=>rejectPending?.(signal.reason)
  signal.addEventListener('abort',abort,{once:true})
  function send(data,transfer=[]){
    signal.throwIfAborted()
    return new Promise((resolve,reject)=>{
      rejectPending=reject
      worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data)
      worker.onerror=e=>reject(Error(e.message||'Unable to start the FLAC encoder.'))
      worker.postMessage(data,transfer)
    })
  }
  try{
    await render({
      start:frames=>send({frames}),
      async write(l,r,gain=1){
        for(let i=0;i<l.length;i+=192000){
          const left=l.slice(i,i+192000),right=r.slice(i,i+192000)
          await send({left,right,gain},[left.buffer,right.buffer])
        }
      }
    })
    return await send({finish:true})
  }finally{
    signal.removeEventListener('abort',abort)
    worker.terminate()
  }
}
