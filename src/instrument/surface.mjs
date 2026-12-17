import * as T from 'three'

// Seamless relief in material coordinates. One tile describes 68 mm of
// sprayed bronze. Red and green hold dH, blue the metallic powder, alpha
// the slower variation of the binder. The coarse map sets the same
// texture on a second length scale. Hardware mips integrate subpixel flecks.
export function surfaceGrain(){
  const n=256,mask=n-1
  let seed=18473
  function draw(){
    seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5
    return (seed>>>0)/4294967296-.5
  }
  const at=(x,y)=>(x&mask)+n*(y&mask)
  function blur(q,k){
    const s=new Float32Array(q.length)
    for(let i=0;i<q.length;i++){
      const x=i&mask,y=i>>8
      s[i]=.25*q[i]+.125*(q[at(x-k,y)]+q[at(x+k,y)]+q[at(x,y-k)]+q[at(x,y+k)])+
        .0625*(q[at(x-k,y-k)]+q[at(x+k,y-k)]+q[at(x-k,y+k)]+q[at(x+k,y+k)])
    }
    return s
  }
  const powder=Float32Array.from({length:n*n},draw)
  const coat=blur(Float32Array.from({length:n*n},draw),1)
  const relief=blur(blur(coat,2),4)
  const data=new Uint8ClampedArray(n*n*4)
  const height=i=>coat[i]+5.5*relief[i]+.155*powder[i]
  for(let i=0;i<n*n;i++){
    const x=i&mask,y=i>>8
    data[4*i]=128+214*(height(at(x-1,y))-height(at(x+1,y)))
    data[4*i+1]=128+214*(height(at(x,y-1))-height(at(x,y+1)))
    data[4*i+2]=128+244*powder[i]
    data[4*i+3]=128+380*coat[i]
  }
  const texture=new T.DataTexture(new Uint8Array(data.buffer),n,n)
  texture.wrapS=texture.wrapT=T.RepeatWrapping
  texture.minFilter=T.LinearMipmapLinearFilter
  texture.magFilter=T.LinearFilter
  texture.anisotropy=4
  texture.generateMipmaps=true
  texture.needsUpdate=true
  return texture
}
