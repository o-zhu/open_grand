// Left to right +x, row by row +z in metres in the piano's frame.
import {unzlibSync} from 'fflate'
import map from './map.json' with { type: 'json' }
const {pack,...dimensions}=map
export const field=dimensions
const {nx,nz,x0,z0,dx,dz}=field
let grids
export function modeGrid(index) {
  if (!grids) {
    const bytes=unzlibSync(Uint8Array.from(atob(pack), s=>s.charCodeAt(0)))
    const encoded=new Int8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength)
    grids=new Float32Array(encoded.length)
    for(let i=0;i<grids.length;i++) {
      if (i%(nx*nz)) encoded[i]+=encoded[i-1]
      grids[i]=encoded[i]*Math.abs(encoded[i])/127
    }
  }
  return grids.subarray(index*nx*nz,(index+1)*nx*nz)
}
export function sampleMode(index,x,z) {
  const u=(x-x0)/dx, v=(z-z0)/dz, col=Math.floor(u), row=Math.floor(v)
  if (col<0 || row<0 || col>=nx-1 || row>=nz-1) return 0
  const a=modeGrid(index), p=row*nx+col, s=u-col, t=v-row
  return ((a[p]*(1-s)+a[p+1]*s)*(1-t)+(a[p+nx]*(1-s)+a[p+nx+1]*s)*t)/127
}
