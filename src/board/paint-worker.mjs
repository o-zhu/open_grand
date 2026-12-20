import {painter} from './paint.mjs'

let fill,w,h
self.onmessage=({data:{id,width,height,nx,nz,samples,pixels}})=>{
  if(w!==width||h!==height){
    w=width;h=height
    fill=painter(w,h,nx,nz)
  }
  pixels??=new Uint8ClampedArray(w*h*4)
  fill(samples,pixels)
  self.postMessage({id,pixels},[pixels.buffer])
}
