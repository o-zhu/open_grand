// The solver stores q = ωu. Recover signed displacement, never modal
// energy or microphone pressure. All 176 shapes use one amplitude scale.
const modes=176, points=106*72, tile=32
export function makeBasis(frequencies,grid){
  if(frequencies.length!==modes)throw Error('The plate and vibration map have different mode counts')
  const out=new Float32Array(points*modes)
  for(let i=0;i<modes;i++){
    const shape=grid(i),scale=1/(2*Math.PI*frequencies[i])
    if(shape.length!==points)throw Error('Unexpected soundboard shape')
    for(let p=0;p<points;p++)out[p*modes+i]=shape[p]*scale
  }
  return out
}

export function projector(module,basis){
  const d=new WebAssembly.Instance(module).exports
  const memory=d.memory.buffer
  new Float32Array(memory,d.basis(),points*modes).set(basis)
  const q=new Float32Array(memory,d.moments(),tile*modes)
  const field=new Float32Array(memory,d.surface(),points)
  return function project(samples,signed=false){
    const rows=samples.length/modes
    if(!Number.isInteger(rows)||!rows||signed&&rows!==1)throw Error('Incomplete soundboard snapshot')
    for(let row=0;row<rows;row+=tile){
      const n=Math.min(tile,rows-row)
      if(n<tile)q.fill(0)
      for(let t=0;t<n;t++){
        const pos=(row+t)*modes
        for(let i=0;i<modes;i++)q[i*tile+t]=samples[pos+i]
      }
      d.project(signed?1:Math.max(2,n),row===0)
    }
    if(!signed)for(let p=0;p<points;p++)field[p]=Math.sqrt(field[p]/rows)
    return field.slice()
  }
}
