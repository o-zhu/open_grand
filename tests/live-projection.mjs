// Check the packed projector independently of any particular plate outline.
// Include silent points, an incomplete 16-point block and a completely
// filled grid. Each point belongs to one mode only, sometimes the last.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {makeBasis,projector} from '../src/board/projection.mjs'

const module=new WebAssembly.Module(readFileSync(new URL('../src/board/project.wasm',import.meta.url)))
const points=106*72,modes=176
const frequencies=Array(modes).fill(1/(2*Math.PI))
const samples=Float32Array.from({length:33*modes},(_,i)=>(i*11%17)-8)
for(const count of [0,1,17,points-1,points]){
  const shapes=frequencies.map(()=>new Float32Array(points))
  // 73 is coprime to 7632. Traverse from the last point and wrap around.
  const indices=Array.from({length:count},(_,j)=>(points-1+73*j)%points)
  for(const [j,p] of indices.entries())shapes[175-j%modes][p]=j%2?2:-3
  const project=projector(module,makeBasis(frequencies,i=>shapes[i]))
  for(const [rows,signed] of [[33,false],[1,true],[1,false],[15,false]]){
    const expected=new Float32Array(points)
    for(const [j,p] of indices.entries()){
      const i=175-j%modes
      let total=0
      for(let t=0;t<rows;t++){
        const u=shapes[i][p]*samples[t*modes+i]
        total+=signed?u:u*u
      }
      expected[p]=signed?total:Math.sqrt(total/rows)
    }
    assert.deepEqual(project(samples.subarray(0,rows*modes),signed),expected)
  }
}
console.log('Full, partial and empty projection blocks preserve all grid indices and mode signs')
