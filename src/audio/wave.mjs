export function waveHeader(n,rate){
  const buf=new ArrayBuffer(44),dv=new DataView(buf)
  const text=(o,s)=>{for(let i=0;i<s.length;i++)dv.setUint8(o+i,s.charCodeAt(i))}
  const word=(o,v)=>dv.setUint16(o,v,true)
  const big=(o,v)=>dv.setUint32(o,v,true)
  text(0,'RIFF');big(4,36+n*4);text(8,'WAVEfmt ');big(16,16)
  word(20,1);word(22,2);big(24,rate);big(28,rate*4)
  word(32,4);word(34,16);text(36,'data');big(40,n*4)
  return buf
}
export function pcm16(left,right,gain=1){
  const storage=new ArrayBuffer(left.length*4),v=new DataView(storage)
  const toInt=x=>Math.max(-32768,Math.min(32767,Math.round(x*gain*32767)))
  for(let i=0;i<left.length;i++){
    v.setInt16(i*4,toInt(left[i]),true)
    v.setInt16(i*4+2,toInt(right[i]),true)
  }
  return storage
}
export function stereoPeak(left,right){
  let peak=0
  for(let i=0;i<left.length;i++)peak=Math.max(peak,Math.abs(left[i]),Math.abs(right[i]))
  return peak
}
export const normalGain=peak=>.93/Math.max(peak,.03)
export function wav(left,right,rate,normalize=true){
  const n=left.length,buf=new ArrayBuffer(44+n*4),dv=new Uint8Array(buf)
  const gain=normalize?normalGain(stereoPeak(left,right)):1
  dv.set(new Uint8Array(waveHeader(n,rate)))
  dv.set(new Uint8Array(pcm16(left,right,gain)),44)
  return buf
}
