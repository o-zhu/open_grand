// Compare the assembled row, contact scale and shipped assets. Run after
// the instrument bake with node tests/damper-row.mjs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { dampers } from '../src/instrument/piano/dampers.mjs'
import { course,damperPatches } from '../src/instrument/piano/scale.mjs'
import { plateLift } from '../src/instrument/piano/plate-bores.mjs'
import { unpack } from '../src/instrument/model.mjs'

const row=new T.Group()
dampers(row)
row.position.y=plateLift
row.updateMatrixWorld(true)
const notes=row.children.filter(o=>o.userData.damper)
const bushes=row.children.filter(o=>o.name==='Wire guide bush')
const rails=row.getObjectsByProperty('name','Guide rail')
assert.deepEqual(rails.map(o=>o.geometry.parameters.shapes.holes.length),[20,51])
const [bassGuide,trebleGuide]=rails.map(o=>new T.Box3().setFromObject(o,true))
assert.ok(trebleGuide.min.z-bassGuide.max.z>.00298)
assert.equal(notes.length,71)
assert.equal(bushes.length,71)
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} differs from ${b}`)
const mm=x=>+(1000*x).toFixed(5)
const rear=[],original=[],lengths=[]
let smallestLedge=Infinity,boreGap=Infinity,eyeSeat=Infinity

for(const [i,note] of notes.entries()){
  assert.equal(note.userData.damper,i+21)
  const c=course(i),patch=damperPatches(i,c)
  const origin=new T.Vector3(c.x,c.y,c.z).lerp(new T.Vector3(...c.end),c.at+patch.behind)
  near(note.position.distanceTo(origin),0)

  // Measure each end halfway across its width at the wood underside.
  // A square end follows its own string angle and the corners can
  // project beyond this midpoint in plan.
  const head=note.getObjectByName('Damper head')
  head.geometry.computeBoundingBox()
  const {min,max}=head.geometry.boundingBox
  const tip=u=>head.localToWorld(new T.Vector3(u,min.y,0))
  rear.push(tip(max.x))
  original.push(tip(patch.length/2))
  lengths.push(max.x-min.x)
  if(i===20)near(lengths[i],.054)
  for(const pad of note.children.filter(o=>o.name==='Damper backing')){
    pad.geometry.computeBoundingBox()
    const ends=pad.geometry.boundingBox.clone().applyMatrix4(pad.matrix)
    smallestLedge=Math.min(smallestLedge,ends.min.x-min.x,max.x-ends.max.x)
    assert.ok(ends.max.y>min.y&&ends.min.y<min.y)
  }

  // The wire moves vertically through the cloth bore. Bound its play
  // against the flats of the polygonal lining and check for rail fill.
  const wire=note.getObjectByName('Damper wire')
  // From the exposed end of the eye, pass through the wire before
  // reaching the maple. The eye must continue into the wood.
  const eye=note.getObjectByName('Damper eye'),side=Math.sign(eye.position.z)
  const probe=new T.Raycaster(note.localToWorld(eye.position.clone().setZ(side*.01)),
    new T.Vector3(0,0,-side).transformDirection(note.matrixWorld))
  const wood=probe.intersectObject(head)[0],stem=probe.intersectObject(wire)[0]
  const outer=.01-Math.abs(eye.position.z)-eye.geometry.parameters.height/2
  assert.ok(wood&&stem&&outer<stem.distance&&stem.distance<wood.distance,'Detached eye '+(21+i))
  eyeSeat=Math.min(eyeSeat,outer+eye.geometry.parameters.height-wood.distance)
  const {height,radiusTop,radiusBottom}=wire.geometry.parameters
  const bush=bushes[i],{points,segments}=bush.geometry.parameters
  const lining=new T.Box3().setFromObject(bush,true)
  const radius=Math.max(radiusTop,radiusBottom)
  const bore=Math.min(...points.map(p=>p.x))*Math.cos(Math.PI/segments)
  boreGap=Math.min(boreGap,bore-radius)
  for(const y of [-height/2,height/2]){
    const p=wire.localToWorld(new T.Vector3(0,y,0))
    near(p.x,bush.position.x)
    near(p.z,bush.position.z)
    if(y<0)assert.ok(p.y+.005<lining.min.y)
    else assert.ok(p.y>lining.max.y)
  }
  const up=new T.Raycaster(new T.Vector3(bush.position.x,.76,bush.position.z),new T.Vector3(0,1,0))
  assert.equal(up.intersectObjects(rails).length,0)
  const rail=rails[Number(i>=20)]
  for(const side of [-1,1]){
    up.ray.origin.x=bush.position.x+side*.00324
    assert.ok(up.intersectObject(rail).length,'Empty guide around wire '+(21+i))
  }
}
assert.ok(smallestLedge>.0005)
assert.ok(boreGap>.00015)
assert.ok(eyeSeat>.0005)

// Draw a chord between the first and last rear midpoints of each run.
function deviation(points){
  const a=points[0],b=points.at(-1),dx=b.x-a.x,dz=b.z-a.z
  return Math.max(...points.map(p=>Math.abs((p.x-a.x)*dz-(p.z-a.z)*dx)))/Math.hypot(dx,dz)
}
const sections=[]
for(const [first,last] of [[21,40],[42,73],[74,91]]){
  const range=points=>points.slice(first-21,last-20)
  const after=deviation(range(rear))
  assert.ok(after<.00001)
  sections.push({first,last,beforeMm:mm(deviation(range(original))),afterMm:mm(after)})
}
assert.ok(Math.abs(rear[53].x-rear[52].x)<.005)
// Report the single break exception independently of the straight runs.
const shortfall=rear[21].x-rear[20].x
assert.ok(shortfall>.027&&shortfall<.029)

// The baker snaps positions to a 10 μm grid. Compare actual coordinates
// and note tags, since stale wood could still pass the felt interval test.
const saved=globalThis.fetch
let packed
try{
  globalThis.fetch=async path=>new Response(readFileSync(new URL('../assets/'+path,import.meta.url)))
  packed=await unpack(()=>{})
}finally{globalThis.fetch=saved}
const key=(v,tag)=>[tag,...v.toArray().map(x=>Math.round(x*1e5))].join('/')
const point=new T.Vector3(),shipped=new Set(),source=new Set()
// The treble side of the last copper winding approaches the short
// tenor damper from the bass. Measure normal to that wire in plan.
// Both the wire and the damper retain this projection through lift.
const e2=course(19),a=new T.Vector3(e2.x,0,e2.z+e2.pitch)
const normal=new T.Vector3(e2.end[0],0,e2.end[2]+e2.spread).sub(a)
normal.cross(new T.Vector3(0,1,0)).normalize()
let crossingGap=Infinity
for(const part of ['dampers','guide']){
  const {position,tags}=packed.geometries[part].attributes
  for(let i=0;i<position.count;i++){
    const tag=tags.getW(i)
    shipped.add(key(point.fromBufferAttribute(position,i),tag))
    if(tag===256+41)crossingGap=Math.min(crossingGap,point.dot(normal)-a.dot(normal)-e2.wound)
  }
}
assert.ok(Number.isFinite(crossingGap)&&crossingGap>.0027)
row.traverse(o=>{
  if(!o.isMesh)return
  const {position}=o.geometry.attributes
  const tag=o.parent.userData.damper?256+o.parent.userData.damper:0
  for(let i=0;i<position.count;i++){
    const k=key(point.fromBufferAttribute(position,i).applyMatrix4(o.matrixWorld),tag)
    assert.ok(shipped.has(k),o.name+' missing at '+k)
    source.add(k)
  }
})
assert.equal(source.size,shipped.size)
console.log('Damper row passed',{sections,positions:source.size,
  shortestMm:mm(Math.min(...lengths)),longestMm:mm(Math.max(...lengths)),
  minBackingLedgeMm:mm(smallestLedge),boreGapMm:mm(boreGap),eyeSeatMm:mm(eyeSeat),
  f2ShortfallMm:mm(shortfall),planGapToCopperMm:mm(crossingGap)})
