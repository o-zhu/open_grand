// One signed, mass-normalized shape per loaded plate coordinate, in audio
// order. Each grid runs along +x, row by row toward +z, as in field.mjs.
import {unzlibSync} from 'fflate'
import data from './live-map.json' with {type:'json'}

export const frequencies=data.frequencies
const {nx,nz,scale,pack}=data
let grids

function decode() {
  const binary=atob(pack), compressed=new Uint8Array(binary.length)
  for(let i=0;i<binary.length;i++) compressed[i]=binary.charCodeAt(i)
  const raw=unzlibSync(compressed)
  const n=nx*nz*frequencies.length
  if(raw.length!==2*n) throw Error('Unexpected soundboard grid size')
  const bytes=new Int8Array(raw.buffer,raw.byteOffset,raw.byteLength)
  const values=new Float32Array(n)
  // Integrate signed byte planes twice along each row and once down each
  // column. The common binary scale makes the decoded values exact in float32.
  for(let start=0;start<n;start+=nx*nz) {
    for(let z=0,i=start;z<nz;z++) {
      let slope=0, value=0
      for(let x=0;x<nx;x++,i++) {
        slope+=bytes[i]+256*bytes[n+i]
        value+=slope
        values[i]=value/scale+(z ? values[i-nx] : 0)
      }
    }
  }
  return frequencies.map((_,i)=>values.subarray(i*nx*nz,(i+1)*nx*nz))
}

// Shared read-only view. For displacement, multiply by q / (2πf) before
// summing. q is the signed oscillator state, not its squared norm.
export function liveGrid(index) {
  grids??=decode()
  return grids[index]
}
