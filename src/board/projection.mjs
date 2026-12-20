import {decodeGrid} from './unpack.mjs'

// The solver stores q = ωu. Recover signed displacement, never modal
// energy or microphone pressure. All 176 shapes use one amplitude scale.
const modes=176, points=106*72, tile=32, pack=16
export function makeBasis(frequencies,grid){
  if(frequencies.length!==modes)throw Error('The plate and vibration map have different mode counts')
  // Only skip points that vanish in *every* mode. Keep the original
  // indices for the full raster, including holes and cut edges.
  const shapes=Array.from(frequencies,(_,i)=>grid(i))
  const mask=new Uint8Array(points)
  for(const shape of shapes){
    if(shape.length!==points)throw Error('Unexpected soundboard shape')
    for(let p=0;p<points;p++)mask[p]|=shape[p]!==0
  }
  const index=Uint16Array.from(mask.keys()).filter(p=>mask[p])
  // [block][mode][point within block], zero-padding the final block.
  const values=new Float32Array(Math.ceil(index.length/pack)*pack*modes)
  for(let i=0;i<modes;i++){
    const shape=shapes[i],scale=1/(2*Math.PI*frequencies[i])
    for(let p=0;p<index.length;p+=pack){
      const start=p*modes+i*pack,n=Math.min(pack,index.length-p)
      for(let j=0;j<n;j++)values[start+j]=shape[index[p+j]]*scale
    }
  }
  return {index,values}
}

export function projector(module,{index,values}){
  const d=new WebAssembly.Instance(module).exports
  const bytes=d.basis()+values.byteLength-d.memory.buffer.byteLength
  if(bytes>0)d.memory.grow(Math.ceil(bytes/65536))
  const memory=d.memory.buffer
  new Float32Array(memory,d.basis(),values.length).set(values)
  const q=new Float32Array(memory,d.moments(),tile*modes)
  const field=new Float32Array(memory,d.surface(),index.length)
  return function project(samples,signed=false){
    const rows=samples.length/modes
    if(!Number.isInteger(rows)||!rows||signed&&rows!==1)throw Error('Incomplete soundboard snapshot')
    for(let row=0;row<rows;row+=tile){
      const n=Math.min(tile,rows-row)
      if(n<tile&&!signed)q.fill(0)
      for(let t=0;t<n;t++){
        const pos=(row+t)*modes
        for(let i=0;i<modes;i++)q[i*tile+t]=samples[pos+i]
      }
      d.project(signed?1:Math.max(2,n),row===0,index.length)
    }
    const out=new Float32Array(points)
    for(let p=0;p<index.length;p++)out[index[p]]=signed?field[p]:Math.sqrt(field[p]/rows)
    return out
  }
}

// Keep the decoded grids and temporary packed basis out of the page's
// long-lived state. The projector retains just its Wasm memory and indices.
export function mapProjector(module,map){
  const grids=decodeGrid(map)
  return projector(module,makeBasis(map.frequencies,i=>grids[i]))
}
