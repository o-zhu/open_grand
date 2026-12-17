// The lid catch is shown released. Test the pin, moving loop and the
// path of the hook through it when the closed instrument is secured.
import * as T from 'three'
import assert from 'node:assert/strict'
import {buildPiano} from '../src/instrument/piano.mjs'
import {rimClearance} from '../src/instrument/piano/case-plan.mjs'
import {pitch,shortPitch} from '../src/instrument/piano/lid-plan.mjs'

const piano=buildPiano()
piano.updateMatrixWorld(true)
const get=name=>piano.getObjectByName(name),V=(...a)=>new T.Vector3(...a)
const latch=get('Lid catch'),eye=get('Lid eye'),blade=get('Catch blade')
const loop=get('Lid loop'),plate=get('Eye plate'),hinge=get('Open lid')
const box=o=>new T.Box3().setFromObject(o,true)
const near=(a,b)=>assert(Math.abs(a-b)<2e-7,a+' vs '+b)
const gaps={}
function minimum(label,d,limit){
  assert(d>limit,label+' '+d)
  gaps[label]=Math.min(gaps[label]??Infinity,+(1000*d).toFixed(4))
}
function points(o,frame){
  const m=frame?frame.matrixWorld.clone().invert().multiply(o.matrixWorld):o.matrixWorld
  const a=o.geometry.attributes.position
  return Array.from({length:a.count},(_,i)=>V().fromBufferAttribute(a,i).applyMatrix4(m))
}
const bounds=o=>new T.Box3().setFromPoints(points(o,latch))
function triangles(o,p,f){
  const {index}=o.geometry,v=i=>p[index?index.getX(i):i]
  for(let i=0;i<(index?.count??p.length);i+=3)f([v(i),v(i+1),v(i+2)])
}
function clip(poly,axis,at,dir){
  if(!poly.length)return poly
  const out=[]
  let a=poly.at(-1),d=(a[axis]-at)*dir
  for(const b of poly){
    const h=(b[axis]-at)*dir
    if((d<0)!==(h<0))out.push(a.clone().lerp(b,d/(d-h)))
    if(h>=0)out.push(b)
    a=b;d=h
  }
  return out
}
assert.equal(eye.parent,get('Lid underside'))
assert(!get('Rail keeper'))
assert.equal(latch.children.length,8)
assert.equal(eye.children.length,2)

// Weld on the actual 10 µm grid. Every directed edge needs exactly one
// reverse. A through bore reduces the Euler characteristic from 2 to 0.
const batches={case:latch,lid:eye},key=p=>p.toArray().join('/')
let packed
if(process.argv.includes('--packed')){
  const {readFileSync}=await import('node:fs')
  const {unpack}=await import('../src/instrument/model.mjs')
  const saved=globalThis.fetch
  try{
    globalThis.fetch=async path=>new Response(readFileSync(new URL('../assets/'+path,import.meta.url)))
    packed=(await unpack(()=>{})).geometries
  }finally{globalThis.fetch=saved}
}
for(const [batch,group]of Object.entries(batches)){
  const required=new Set()
  for(const o of group.children){
    const grid=points(o).map(p=>p.multiplyScalar(1e5).round())
    const vertices=new Set(grid.map(key)),edges=new Set()
    let volume=0
    triangles(o,grid,([a,b,c])=>{
      const n=b.clone().sub(a).cross(c.clone().sub(a))
      assert(n.lengthSq()>0,o.name)
      volume+=a.dot(n)
      for(const [u,v]of [[a,b],[b,c],[c,a]]){
        const edge=key(u)+' '+key(v)
        assert(!edges.has(edge),o.name)
        edges.add(edge)
      }
    })
    for(const e of edges)assert(edges.has(e.split(' ').reverse().join(' ')),o.name)
    assert(volume>0,o.name)
    assert.equal(vertices.size-edges.size/6,o===blade||o===loop?0:2,o.name)
    for(const k of vertices)required.add(k)
  }
  if(!packed)continue
  const {position,tags}=packed[batch].attributes
  for(let i=0;i<position.count;i++){
    const k=key(V().fromBufferAttribute(position,i).multiplyScalar(1e5).round())
    if(required.delete(k))assert.equal(tags.getW(i),batch==='case'?0:15*128)
  }
  assert.equal(required.size,0,batch+' missing catch geometry')
}

// Opposing rays compare the back faces with the actual curved wood.
for(const [seat,rim,sign]of [['Knob seat','Case',1],['Catch rosette','Inside rim',-1]]){
  const d=V(0,0,sign).transformDirection(latch.matrixWorld)
  for(let k=0;k<12;k++)for(const r of [.005,.012]){
    const a=k*Math.PI/6
    const p=V(r*Math.cos(a),r*Math.sin(a),-.03).applyMatrix4(latch.matrixWorld)
    const front=new T.Raycaster(p,d).intersectObject(get(seat),false)[0]
    const q=p.clone().addScaledVector(d,.05)
    const back=new T.Raycaster(q,d.clone().negate()).intersectObject(get(rim),false)[0]
    const bedding=.05-front.distance-back.distance
    assert(bedding>0&&bedding<.00015,seat+' '+bedding)
  }
}
near(bounds(get('Knob seat')).max.z,bounds(get('Waist knob')).min.z)
near(bounds(get('Catch rosette')).min.z,bounds(get('Catch spindle')).max.z)
near(bounds(get('Catch washer')).max.z,bounds(get('Catch spindle')).min.z)
const fixed=box(latch)
let top=-Infinity
get('Scale and plate').traverse(o=>{
  if(!o.isMesh)return
  const b=box(o)
  if(fixed.min.x<b.max.x&&fixed.max.x>b.min.x&&fixed.min.z<b.max.z&&fixed.max.z>b.min.z)
    top=Math.max(top,b.max.y)
})
assert(Number.isFinite(top))
minimum('catchToPlate',fixed.min.y-top,.01)

// Include the chord between adjacent vertices in both clearance tests.
function bore(o,y=0){
  let r=Infinity
  const axis=V(0,y,0)
  triangles(o,points(o,o).map(p=>p.sub(axis).setZ(0)),poly=>{
    for(let j=0;j<3;j++){
      const edge=new T.Line3(poly[j],poly[(j+1)%3])
      const q=edge.distanceSq()?edge.closestPointToPoint(V(),true,V()):edge.start
      r=Math.min(r,q.length())
    }
  })
  return r
}
const shoulder=bounds(blade).max.z
const shaft=points(get('Catch spindle'),latch).filter(p=>p.z<shoulder)
minimum('pivot',bore(blade)-Math.max(...shaft.map(p=>Math.hypot(p.x,p.y))),.0002)
minimum('washer',bounds(blade).min.z-bounds(get('Catch washer')).max.z,.00015)

// The eye passes beside the parked hook. Check the high part of the
// blade in the tangent plane, including edges crossing the eye height.
piano.attach(get('Folding lid prop'))
const sweep=Array.from({length:33},(_,i)=>pitch*i/32)
const closing=Array.from({length:12},(_,i)=>(i+1)*.001)
for(const a of [shortPitch,...sweep,...closing]){
  hinge.rotation.x=-a
  hinge.updateMatrixWorld(true)
  minimum('eyePlateToHook',box(plate).min.y-fixed.max.y,.006)
  const b=bounds(loop)
  if(box(loop).min.y>fixed.max.y)continue
  for(const p of points(loop))if(p.y<.986)minimum('eyeToRim',rimClearance(p.x,p.z)-.066,.013)
  triangles(blade,points(blade,latch),poly=>{
    for(const p of clip(poly,'y',b.min.y,1))minimum('released',p.x-b.max.x,.002)
  })
}
hinge.rotation.x=0
hinge.updateMatrixWorld(true)
near(box(plate).max.y,box(get('Rolled lid')).min.y)
near(box(loop).max.y,box(plate).min.y)
for(const p of points(plate))minimum('flangeToRim',rimClearance(p.x,p.z)-.066,.004)

// Turn just the hook for this mechanical check. Any part entering
// the loop thickness must fit inside its inscribed circular opening.
const centre=V(0,-.0124,0).applyMatrix4(loop.matrixWorld)
const axis=V(0,0,1).transformDirection(loop.matrixWorld)
const opening=bore(loop,-.0124)
const profile=new T.Box3().setFromPoints(points(loop,loop))
for(let i=0;i<=24;i++){
  blade.rotation.z=.21*i/24
  blade.updateMatrixWorld(true)
  triangles(blade,points(blade,loop),poly=>{
    const high=clip(poly,'y',profile.min.y,1)
    const cut=clip(clip(high,'z',profile.min.z,1),'z',profile.max.z,-1)
    for(const p of cut)minimum('engaging',opening-Math.hypot(p.x,p.y+.0124),.001)
  })
}
const ray=new T.Raycaster(centre.addScaledVector(axis,-.01),axis,0,.02)
assert(!ray.intersectObject(loop,false).length)
assert(ray.intersectObject(blade,false).length)
console.log('Lid catch clearances in mm',gaps)
