// The physical blank, the shaped solids and the in-browser parts are
// checked independently. Use --packed after running instrument-bake.sh.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {casework} from '../src/instrument/piano/case.mjs'
import {caseFace,rimClearance} from '../src/instrument/piano/case-plan.mjs'
import {underBoard} from '../src/instrument/piano/foundation.mjs'
import {bearing,soffit,shoulder} from '../src/instrument/piano/joinery.mjs'
import {plateBores,noseBores} from '../src/instrument/piano/plate-bores.mjs'
import {glue,boardFront,perimeter,edgeDistance,crown,boardTop} from '../src/instrument/piano/board-plan.mjs'
import {unpack} from '../src/instrument/model.mjs'

const root=new T.Group()
casework(root)
underBoard(root)
root.updateMatrixWorld(true)
const foundation=root.getObjectByName('Spruce and maple foundation')
const board=root.getObjectByName('Sitka board')
const sides=['Case','Inside rim'].map(n=>root.getObjectByName(n))
const eq=(a,b,tol=1e-7)=>assert.ok(Math.abs(a-b)<tol,a+' differs from '+b)
const grid=p=>p.toArray().map(x=>Math.round(x*1e5)).join('/')
const plain=(geo,k)=>new T.Vector3().fromBufferAttribute(geo.attributes.position,k)
const normal=(geo,k)=>new T.Vector3().fromBufferAttribute(geo.attributes.normal,k)
const vertices=geo=>Array.from({length:geo.attributes.position.count},(_,k)=>plain(geo,k))
const expected=new Map([64,67,73,75,76].map(n=>[n,new Set()]))
function keep(geo,family){
  for(const v of vertices(geo))expected.get(family).add(grid(v))
}

// Weld position only. A shared boundary can have two different normals
// or colours. A watertight solid uses each edge once in each direction.
let minArea=Infinity,faces=0,solids=0
function closed(geo,label,holes=0){
  const v=vertices(geo).map(p=>p.multiplyScalar(1e5).round().multiplyScalar(1e-5))
  const n=v.map((_,k)=>normal(geo,k))
  const ids=new Map(),edges=new Map(),tri=geo.index
  const indices=v.map(p=>{
    const key=grid(p)
    if(!ids.has(key))ids.set(key,ids.size)
    return ids.get(key)
  })
  const size=tri?.count??v.length
  let volume=0
  for(let i=0;i<size;i+=3){
    const keys=[i,i+1,i+2].map(k=>tri?tri.getX(k):k)
    const [a,b,c]=keys.map(k=>v[k])
    const face=b.clone().sub(a).cross(c.clone().sub(a))
    volume+=face.dot(a)/6
    minArea=Math.min(minArea,.5*face.length()*1e6)
    face.normalize()
    for(const [j,k] of keys.entries()){
      assert.ok(face.dot(n[k])>.88,'Inverted or collapsed face on '+label)
      const x=indices[k],y=indices[keys[(j+1)%3]]
      const key=Math.min(x,y)*v.length+Math.max(x,y)
      const sign=x>y?1:-1
      if(!edges.has(key))edges.set(key,sign)
      else{
        assert.equal(edges.get(key),-sign,'Fold or shared face on '+label)
        edges.set(key,0)
      }
    }
  }
  for(const v of edges.values())assert.equal(v,0,'Open boundary on '+label)
  assert.equal(ids.size-edges.size+size/3,2-2*holes,'Unexpected holes in '+label)
  assert.ok(volume>0,label)
  faces+=size/3
  solids++
  return volume
}

closed(mergeGeometries(sides.map(o=>o.geometry)),'Continuous case')
keep(sides[0].geometry,67)
const sample=(x,y,s)=>{
  const ray=new T.Raycaster(new T.Vector3(x,y,s),new T.Vector3(0,0,-s))
  const hit=ray.intersectObject(sides[0],false)[0]
  assert.ok(hit,'No wall at '+[x,y,s])
  eq(hit.point.z,s*caseFace)
  assert.ok(hit.normal.z*s>1-1e-7,'Crease in a flat reflection')
}
let flat=0
for(const side of [-1,1]){
  // Include the key arm, both sides of the old joint and the line
  // over the apron where the depth changes underneath.
  for(let i=0;i<=(side<0?243:74);i++){
    const x=.025+.010*i
    for(const y of [.683,.74,...(x>.213?[.793,.885,.97]:[])]){
      sample(x,y,side);flat++
    }
  }
}
let braceVolume=0,woodVolume=0,edgeError=0
const braces=[],lands=[],covers=[],ties=[]
function gap(x,z){
  const p=new T.Vector3(x,0,z)
  let best=Infinity
  for(let j=1;j<bearing.length;j++){
    const a=bearing[j-1],b=bearing[j]
    const edge=new T.Line3(new T.Vector3(a.x,0,a.y),new T.Vector3(b.x,0,b.y))
    best=Math.min(best,p.distanceTo(edge.closestPointToPoint(p,true,new T.Vector3())))
  }
  return best
}
for(const o of foundation.children){
  if(!o.isMesh)continue
  const g=o.geometry.clone()
  // The packer transforms in double precision before the 10 µm snap.
  const source=g.attributes.position
  g.setAttribute('position',new T.BufferAttribute(Float64Array.from(source.array),3))
  g.applyMatrix4(o.matrixWorld)
  const volume=closed(g,o.name,o===board?plateBores.length:0)
  if(o===board)keep(g,64)
  if(o.name.startsWith('Belly rail')||o.name.startsWith('Crossblock'))keep(g,75)
  if(/^(Lining |Laminated lining|Inner lamination|Glue ledge)/.test(o.name))keep(g,76)
  if(o.name==='Lining land')lands.push(o)
  if(o.userData.tie){
    keep(g,73)
    ties.push({name:o.name,points:vertices(g)})
  }
  if(o.userData.coverFor){
    keep(g,73)
    const beam=foundation.getObjectByName(o.userData.coverFor)
    const plan=vertices(g).filter(p=>Math.abs(p.y-soffit)<1e-6)
    const d=plan.map(p=>rimClearance(p.x,p.z))
    assert.ok(Math.min(...d)>.066&&Math.min(...d)<.093&&Math.max(...d)>.150)
    for(const p of plan){
      const at=beam.worldToLocal(p.clone())
      assert.ok(Math.abs(at.z)<beam.userData.brace.width*.5-.0024)
    }
    covers.push(beam.name)
  }
  if(!o.userData.brace)continue
  keep(g,73)
  const {width,height,volume:calc}=o.userData.brace
  eq(width,.095657,.000002)
  eq(height,.0835)
  woodVolume+=calc
  braceVolume+=volume
  eq(volume,calc,.0000015)
  const points=vertices(g)
  eq(Math.min(...points.map(p=>p.y)),soffit)
  for(const p of points){
    assert.ok(p.y<.736&&p.x>=shoulder-1e-7)
    if(Math.abs(p.x-shoulder)<1e-6)continue
    // Every vertex in a scribed end must be seated against the contour.
    edgeError=Math.max(edgeError,gap(p.x,p.z))
  }
  for(const nose of noseBores){
    const local=o.worldToLocal(new T.Vector3(nose.x,.71,nose.z))
    if(Math.abs(local.z)<width/2)eq(local.z,0)
  }
  braces.push(o)
}
assert.equal(braces.length,5)
assert.equal(ties.length,4)
for(const {name,points} of ties){
  const transverse=name.startsWith('Transverse')
  const i=transverse?Number(name.at(-1))-1:4
  const ends=transverse?[[braces[i],1],[braces[i+1],-1]]:[[null,0],[braces[4],1]]
  const land=[0,0]
  for(const p of points){
    assert(p.y>=.721-1e-7&&p.y<=.733+1e-7)
    const k=ends.findIndex(([beam,s])=>{
      if(!beam)return Math.abs(p.x-shoulder)<1e-7
      const q=beam.worldToLocal(p.clone())
      return Math.abs(q.z-s*beam.userData.brace.width/2)<1e-7
        &&Math.abs(q.y)<beam.userData.brace.height/2-.0024
        &&Math.abs(q.x)<beam.userData.brace.length/2
    })
    assert(k>=0,'Unseated end on '+name+' at '+p.toArray())
    land[k]++
  }
  assert(land[0]>24&&land[0]===land[1])
}
assert.deepEqual(covers,['Soundboard brace 4','Soundboard brace 5'])
assert.equal(lands.length,31)
assert.ok(edgeError<5e-7,'Brace detached from lining')
eq(woodVolume,.047637,1e-8)
eq(braceVolume,.047637,4e-6)
assert.equal(plateBores.length,17)
assert.equal(perimeter.length,884)
for(const {x,y:z} of perimeter)assert.ok(rimClearance(x,z)>.0674)
for(let z=-.69;z<.69;z+=.001){
  assert.ok(boardFront(z+.001)<=boardFront(z)+1e-7)
  assert.ok(Math.abs(boardFront(z-.001)+boardFront(z+.001)-2*boardFront(z))<.000007)
}
// The actual vertices of the two skins span a quarter sine taper over
// 370 mm. Exclude the small roundovers at the edge and drillings.
let high=0,low=Infinity,peak=0,count=0
for(const {x,y,z} of vertices(board.geometry)){
  const d=edgeDistance(x,z)
  if(d<.0007||plateBores.some(h=>Math.hypot(h.x-x,h.z-z)<h.r+.00031))continue
  const rise=crown(x,z)
  const base=glue+rise
  if(y<base+.003){eq(y,base);continue}
  eq(y,boardTop(x,z))
  high=Math.max(high,y-base);low=Math.min(low,y-base)
  peak=Math.max(peak,rise);count++
}
eq(high,.009);eq(low,.006,.000014);eq(peak,.001)
assert.ok(count>8700)

if(process.argv.includes('--packed')){
  const original=globalThis.fetch
  let geometries
  try{
    globalThis.fetch=async p=>new Response(readFileSync(new URL('../assets/'+p,import.meta.url)))
    ;({geometries}=await unpack(()=>{}))
  }finally{globalThis.fetch=original}
  for(const [name,family] of [['spruce',64],['case',67],['base',73],['base',75],['base',76]]){
    const geo=geometries[name],{tags,position}=geo.attributes
    const actual=new Set()
    for(let i=0;i<position.count;i++)if(tags.getY(i)===family)actual.add(grid(plain(geo,i)))
    const check=expected.get(family)
    assert.equal(actual.size,check.size)
    for(const key of check)assert.ok(actual.has(key),'Packed point missing on '+name+' '+key)
  }
}
console.log({solids,faces,minAreaMm2:minArea,flat,topSamples:count,bracesCm3:braceVolume*1e6,
  maxRimGapMm:edgeError*1000})
