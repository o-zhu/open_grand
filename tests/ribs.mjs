// Test the actual section at each station, including all end caps, and
// check the instrument delivered to the browser on the baker's 10 µm grid.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import {buildPiano} from '../src/instrument/piano.mjs'
import {unpack} from '../src/instrument/model.mjs'
import {field} from '../src/board/field.mjs'
import {crown} from '../src/instrument/piano/board-plan.mjs'
import {dowels} from '../src/instrument/piano/dowels.mjs'

const piano=buildPiano()
piano.updateMatrixWorld(true)
const base=piano.getObjectByName('Spruce and maple foundation')
const glue=new T.Box3().setFromObject(base.getObjectByName('Sitka board')).min.y
const parts=base.children.filter(o=>o.userData.rib)
const expected=new Set(),digits=v=>v.toArray().map(d=>Math.round(d*1e5)).join('/')
const near=(a,b,e=1e-7)=>assert.ok(Math.abs(a-b)<e,`${a} differs from ${b}`)
assert.equal(parts.length,17)
for(const [i,o] of parts.entries()){
  const {length,height,width}=o.userData.rib
  const {attributes:{position,normal},index}=o.geometry
  const at=k=>new T.Vector3().fromBufferAttribute(position,k)
  const map=new Map(),faces=new Map()
  for(const k of [0,1]){
    const p=new T.Vector3(length*(k-.5),0,0).applyMatrix4(o.matrixWorld)
    const [x,z]=field.ribs[i][k]
    near(x,p.x,6e-7);near(z,p.z,6e-7)
  }
  for(let k=0;k<position.count;k++){
    const point=at(k),{x,z}=point
    const world=point.clone().applyMatrix4(o.matrixWorld)
    // Take the loaded panel's rise out before comparing cut depths.
    // Leave the actual vertices intact for the topology and pack checks.
    const rise=crown(world.x,world.z)
    const y=Math.abs(point.y-rise)<1e-8?0:point.y-rise
    const row=map.get(x)??[]
    row.push([y,z]);map.set(x,row)
    assert.ok(y<=0&&y>=-height-1e-7)
    near(new T.Vector3().fromBufferAttribute(normal,k).length(),1)
    if(!y)near(world.y,glue+rise)
    expected.add(digits(world))
  }
  let prev=-1
  const profile=[...map].sort(([x],[y])=>x-y)
  for(const [x,row] of profile){
    for(const side of [-1,1])assert.ok(row.some(([y,z])=>!y&&Math.abs(z-side*width/2)<1e-7))
    const h=-Math.min(...row.map(([y])=>y))
    const s=.5-Math.abs(x)/length
    if(s<.001)near(h,height*.22)
    const run=Math.min(.195/length,.295)
    if(s>run-1e-6)near(h,height)
    if(s<.2*run)assert.ok(h<.25*height)
    if(x<=0)assert.ok(h>=prev-1e-8)
    if(x>0)assert.ok(h<=prev+1e-8)
    prev=h
  }
  assert.ok(profile.length>=25)
  for(let k=0;k<index.count;k+=3){
    const indices=[0,1,2].map(j=>index.getX(k+j))
    const vertices=indices.map(at),[a,b,c]=vertices
    const face=b.clone().sub(a).cross(c.clone().sub(a)).normalize()
    for(const [j,id] of indices.entries()){
      assert.ok(face.dot(new T.Vector3().fromBufferAttribute(normal,id))>.9,'Inverted or collapsed cut')
      const p=digits(vertices[j]),q=digits(vertices[(j+1)%3])
      assert.notEqual(p,q)
      const key=p+' '+q
      assert.ok(!faces.has(key),'Repeated directed edge')
      faces.set(key,q+' '+p)
    }
  }
  for(const back of faces.values())assert.ok(faces.has(back),'Unsealed rib')
}
// Five lands leave four oblique housings. No projected triangle
// may cross a rib, even across the partial housing at the bass end.
const lands=base.children.filter(o=>o.name==='Belly rail land')
assert.equal(lands.length,5)
assert(new T.Box3().setFromObject(base.getObjectByName('Crossblock')).max.y<glue-.028)
for(const land of lands){
  near(new T.Box3().setFromObject(land).max.y,glue)
  const {position}=land.geometry.attributes
  for(const rib of parts){
    const frame=rib.matrixWorld.clone().invert().multiply(land.matrixWorld)
    const half=rib.userData.rib.width/2
    const z=[]
    for(let i=0;i<position.count;i++)
      z.push(new T.Vector3().fromBufferAttribute(position,i).applyMatrix4(frame).z)
    assert(Math.min(...z)>half+.00026||Math.max(...z)<-half-.00026,'Land inside fitted notch')
  }
}
// Gauge the blind ends in rib space. Check both flanks of the groove,
// the remaining wall behind the end, and the seat below the scallop.
const fittings=base.children.filter(o=>o.userData.socket)
assert.equal(fittings.length,68)
const below=new T.Vector3(0,-1,0)
let housings=0
for(const rib of parts)for(const side of [0,-1]){
  const pieces=fittings.filter(o=>o.userData.socket.rib===rib.name&&o.userData.socket.side===side)
  const stop=pieces.find(o=>o.name.endsWith(' stop')),seat=pieces.find(o=>o.name.endsWith(' socket'))
  const {length,width}=rib.userData.rib,sign=side===0?-1:1
  const out=new T.Vector3(sign,0,0).transformDirection(rib.matrixWorld)
  const inFrame=o=>{
    const p=o.geometry.attributes.position
    const M=rib.matrixWorld.clone().invert().multiply(o.matrixWorld)
    return Array.from({length:p.count},(_,i)=>new T.Vector3().fromBufferAttribute(p,i).applyMatrix4(M))
  }
  // On the first four ribs one corner of the end is already out
  // beyond the rail. Measure the stop and the floor together.
  const gap=[...inFrame(seat),...inFrame(stop)]
  for(const face of [-1,1])near(Math.max(...gap.map(p=>face*p.z)),width/2+.00028,3e-7)
  near(Math.min(...inFrame(stop).map(p=>sign*p.x-length*.5)),.00035,3e-7)
  for(const offset of [-.004,0,.004]){
    const p=new T.Vector3(sign*length/2,-.002,offset).applyMatrix4(rib.matrixWorld)
    const wall=new T.Raycaster(p,out).intersectObject(stop,false)[0]
    const under=new T.Raycaster(p,below).intersectObject(seat,false)[0]
    near(wall.distance,.00035,3e-7)
    near(under.distance,.00366,3e-7)
  }
  housings++
}
assert.equal(housings,34)
console.log('Fitted blind rib housings',housings)
// End grain on the back belongs at a real crossing. Send a centre
// ray and eight points on the perimeter from below each planed plug.
const marks=dowels(piano)
assert.equal(marks.length,21)
assert.equal(new Set(marks.map(q=>q.rib)).size,15)
const panel=base.getObjectByName('Sitka board')
for(const {x,z,rib,bridge} of marks){
  const sequence=[base.getObjectByName(rib),panel,piano.getObjectByName(bridge)]
  for(let j=0;j<=8;j++){
    const r=j?.00315:0,a=j*Math.PI/4
    const at=new T.Vector3(x+r*Math.cos(a),glue-.035,z+r*Math.sin(a))
    const ray=new T.Raycaster(at,new T.Vector3(0,1,0))
    const [back,spruce,maple]=sequence.map(o=>ray.intersectObject(o,false)[0]?.point.y)
    assert.ok(back<spruce&&spruce<maple,'Misplaced plug on '+rib+' beneath '+bridge)
  }
}
if(!process.argv.includes('--source')){
  const saved=globalThis.fetch
  let packed
  try{
    globalThis.fetch=async path=>new Response(readFileSync(new URL('../assets/'+path,import.meta.url)))
    packed=await unpack(()=>{})
  }finally{globalThis.fetch=saved}
  assert.equal(packed.plugs.length,2*marks.length)
  for(const [k,q] of marks.entries()){
    near(packed.plugs[2*k],q.x,.0000052)
    near(packed.plugs[2*k+1],q.z,.0000052)
  }
  const {position,tags}=packed.geometries.spruce.attributes
  const actual=new Set(),point=new T.Vector3()
  for(let j=0;j<position.count;j++)if(tags.getY(j)===66)
    actual.add(digits(point.fromBufferAttribute(position,j)))
  assert.equal(actual.size,expected.size)
  for(const p of expected)assert.ok(actual.has(p),'Missing rib vertex '+p)
}
console.log('Seventeen closed scalloped ribs registered with the panel and modal grid.',expected.size,'unique positions.')
