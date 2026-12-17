// Run tools/board/live.py --check for a fresh spline-by-spline comparison.
// Here the released drive and radiation tables check the JS decoder directly.
import assert from 'node:assert/strict'
import {field, modeGrid} from '../src/board/field.mjs'
import {frequencies, liveGrid} from '../src/board/live-grid.mjs'
import data from '../src/board/live-map.json' with {type:'json'}
import residues from '../src/audio/residues.json' with {type:'json'}
import participation from '../src/audio/participation.json' with {type:'json'}

const {nx,nz,dx,dz,x0,z0}=field
for(const key of ['nx','nz','dx','dz','x0','z0']) assert.equal(data[key],field[key])
assert.equal(nx*nz,7632)
assert.equal(frequencies.length,176)
assert.deepEqual(frequencies,residues.map(row=>row.hz))
const grids=frequencies.map((_,i)=>liveGrid(i))
for(const grid of grids) {
  assert(grid instanceof Float32Array)
  assert.equal(grid.length,nx*nz)
  assert(grid.every(Number.isFinite))
}

// The two displays use the same support and signs, with different encodings.
const old=field.peaks.map((_,i)=>modeGrid(i))
for(let p=0;p<nx*nz;p++) assert.equal(grids.some(g=>g[p]),old.some(g=>g[p]))
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0)
const error=(a,b)=>Math.sqrt(a.reduce((s,v,i)=>s+(v-b[i])**2,0)/dot(b,b))
const cosine=(a,b)=>dot(a,b)/Math.sqrt(dot(a,a)*dot(b,b))
const mapErrors=old.map((g,i)=>error(grids[i],g.map(x=>x*field.peaks[i]/127)))
assert(Math.max(...mapErrors)<.01)

// Bridge inputs use the true 6 mm solve at the contacts, divided by the
// RMS of the first 40 modes. Bilinear sampling of a 20 mm raster includes
// interpolation error, especially around zero crossings and cut edges.
function sample(g,[x,z]) {
  const u=(x-x0)/dx, v=(z-z0)/dz, i=Math.floor(u), j=Math.floor(v)
  const s=u-i, t=v-j, p=j*nx+i
  return ((1-s)*g[p]+s*g[p+1])*(1-t)+((1-s)*g[p+nx]+s*g[p+nx+1])*t
}
const contact=grids.map(g=>field.points.map(xz=>sample(g,xz)))
const reference=residues.map(r=>r.weights.map(w=>w*Math.sqrt(participation.perKg)))
const minimum=Math.min(...contact.map((v,i)=>cosine(v,reference[i])))
const bridgeError=error(contact.flat(),reference.flat())
assert(minimum>.98)
assert(bridgeError<.053)

// Independently reconstruct both complex microphone gains directly from
// each decoded shape. These use the same grid, with no bridge interpolation.
function project(g,hz,mx,mz) {
  let real=0, imag=0
  for(let p=0;p<g.length;p++) {
    if(!g[p]) continue
    const r=Math.hypot(x0+dx*(p%nx)-mx,z0+dz*Math.floor(p/nx)-mz,.95)
    const delay=.0025*Math.round((r-.95)/.0025)/343
    const phase=-2*Math.PI*hz*delay, weight=-hz*dx*dz*g[p]/r
    real+=Math.cos(phase)*weight
    imag+=Math.sin(phase)*weight
  }
  return [real,imag]
}
const gains=grids.map((g,i)=>{
  const [lr,li]=project(g,frequencies[i],1.72,-.42)
  const [rr,ri]=project(g,frequencies[i],1.30,.02)
  return [lr,rr,li,ri]
})
const rms=Math.sqrt(gains.slice(0,40).reduce((s,v)=>s+dot(v,v),0)/(2*40))
const micError=Math.max(...gains.map((g,i)=>error(g.map(x=>x/rms),residues[i].gains)))
assert(micError<.009)
console.log('176 signed shapes. Maximum first-40 map discrepancy',Math.max(...mapErrors),
  'minimum bridge cosine',minimum,'aggregate bridge relative L2',bridgeError,
  'maximum per-mode microphone relative L2',micError)
