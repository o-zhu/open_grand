// Exercise the section used on screen, including the projecting nose
// and attached front felt. Distances below are in metres.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import {buildPiano} from '../src/instrument/piano.mjs'
import {axle,swing,travel,facePoint,heel,crown,faceDepth,backDepth,overhang} from '../src/instrument/piano/fallboard-plan.mjs'
import {blockTop,plateSeat,stepEnd} from '../src/instrument/piano/keyblock.mjs'
import {unpack} from '../src/instrument/model.mjs'
import {closed} from './solid.mjs'

const root=buildPiano()
root.updateMatrixWorld(true)
const get=n=>root.getObjectByName(n),all=n=>root.getObjectsByProperty('name',n)
const box=o=>new T.Box3().setFromObject(o,true)
const eq=(a,b,e=1e-7)=>assert(Math.abs(a-b)<e,a+' vs '+b)
const leaf=get('Nameboard'),web=get('Stretcher web'),cap=get('Stretcher cap')
const foot=get('Stretcher foot'),ledge=get('Stretcher return')
closed(foot);closed(ledge)
const keeper=get('Lock strike'),felt=get('Nameboard felt')
for(const o of [leaf,web,get('Keeper pocket'),...all('Fallboard cushion'),get('Key frame'),get('Keyslip')])closed(o)
for(const block of all('Cheek block')){
  // The two blocks are reflected across the keyboard.
  const local=block.clone()
  local.scale.z=1;local.updateMatrixWorld()
  closed(local)
}
for(const o of [cap,keeper,get('Keeper lining'),...all('Fallboard bearing')])closed(o,1)
for(const o of all('Trunnion strap'))closed(o,2)
eq(box(web).max.z,.7075);eq(box(web).min.z,-.7075)
eq(box(web).max.y,box(cap).min.y)
eq(box(keeper).max.y,box(cap).max.y+.00004)
eq(box(keeper).max.y-box(keeper).min.y,.00186)
const pocket=(x,z)=>new T.Raycaster(new T.Vector3(x,.99,z),new T.Vector3(0,-1,0),0,.03)
 .intersectObject(get('Stretcher'),true)[0]?.object
assert.equal(pocket(.207,0),get('Keeper pocket'))
for(const s of [-1,1]){
  assert.equal(pocket(.207+s*.006,0),keeper)
  assert.equal(pocket(.207+s*.0116,0),cap)
  assert.equal(pocket(.207,s*.054),keeper)
  assert.equal(pocket(.207,s*.062),cap)
}


// The two long edges of each side quad give the full outline. The
// roundovers at the ends retreat inside it. Avoid a convex hull across
// the hollow between the tip of the lip and the foot of the board.
const segments=[]
const {position}=leaf.geometry.attributes,index=leaf.geometry.index
for(let i=0;i<index.count;i+=3){
  const points=[0,1,2].map(j=>new T.Vector3().fromBufferAttribute(position,index.getX(i+j)))
  const pair=points.filter(p=>p.z<-.69)
  if(pair.length!==2||!points.some(p=>p.z>.69))continue
  segments.push(pair.map(p=>p.applyMatrix4(leaf.matrixWorld)))
}
assert(segments.length>90)
const stockLength=segments.length
function addBox(o){
  const local=new T.Box3()
  o.traverse(m=>{
    if(!m.isMesh)return
    const p=m.geometry.attributes.position
    const transform=new T.Matrix4().copy(leaf.matrixWorld).invert().multiply(m.matrixWorld)
    for(let i=0;i<p.count;i++)local.expandByPoint(new T.Vector3().fromBufferAttribute(p,i).applyMatrix4(transform))
  })
  const {min:l,max:h}=local
  const q=[[l.x,l.y],[l.x,h.y],[h.x,h.y],[h.x,l.y]].map(([v,u])=>new T.Vector3(...facePoint(u,v),0))
  for(let i=0;i<4;i++)segments.push([q[i],q[(i+1)%4]])
  return local
}
assert(addBox(felt).max.x>=faceDepth)
const obstacles=[]
function bound(label,...parts){
  const b=new T.Box3()
  for(const o of parts)b.union(box(o))
  const {x,y}=b.getCenter(new T.Vector3()),{x:w,y:h}=b.getSize(new T.Vector3())
  obstacles.push({label,x,y,w:w/2,h:h/2,gap:Infinity})
}
const group=re=>root.getObjectsByProperty('isMesh',true).filter(o=>re.test(o.name))
const sharps=group(/^Sharp \d+$/),whites=group(/^Key lip \d+$/)
assert.equal(sharps.length,36);assert.equal(whites.length,52)
bound('sharp',...sharps)
bound('white',...whites,...group(/^(Natural|Natural facing) \d+$/))
// Enclose the step and the low pivot seat in separate rectangles.
const cheek=box(get('Cheek block'))
eq(cheek.max.y,blockTop)
const step=cheek.clone()
step.max.x=stepEnd
cheek.max.y=plateSeat
for(const b of [cheek,step]){
  const {x,y}=b.getCenter(new T.Vector3()),{x:w,y:h}=b.getSize(new T.Vector3())
  obstacles.push({label:b===step?'shelf':'cheek',x,y,w:w/2,h:h/2,gap:Infinity})
}
bound('slip',get('Keyslip'));bound('mortise',get('Mortised keyslip'))
bound('rear',web);bound('cap',cap);bound('plate',get('Scale and plate'))
bound('foot',foot);bound('return',ledge)

// Separating axes for a line segment and a rectangle. A positive
// separation on any axis proves a gap. Taking the largest of the three
// gives a lower bound in the cross-section, not an exact closest point.
function separation(x,y,u,v,b){
  const dx=x-b.x,dy=y-b.y,ex=u-b.x,ey=v-b.y
  const along=Math.max(Math.min(dx,ex),-Math.max(dx,ex))-b.w
  const height=Math.max(Math.min(dy,ey),-Math.max(dy,ey))-b.h
  const a=y-v,c=u-x
  const normal=(Math.abs(a*dx+c*dy)-Math.abs(a)*b.w-Math.abs(c)*b.h)/Math.hypot(a,c)
  return Math.max(along,height,normal)
}
const steps=4000,turn=new T.Matrix4(),p=new T.Vector3(),q=new T.Vector3()
const radius=Math.max(...segments.flat().map(v=>Math.hypot(v.x-axle[0],v.y-axle[1])))
const between=radius*travel/(2*steps)
for(let j=0;j<=steps;j++){
  swing(j/steps,turn)
  for(let k=0;k<segments.length;k++){
    const [a,b]=segments[k]
    p.copy(a).applyMatrix4(turn);q.copy(b).applyMatrix4(turn)
    for(const r of obstacles){
      if(k>=stockLength&&['cheek','shelf'].includes(r.label))continue // The felt ends inboard of the blocks.
      const d=separation(p.x,p.y,q.x,q.y,r)
      if(d<r.gap){r.gap=d;r.step=j}
    }
  }
}
const clearance={}
for(const r of obstacles){
  const gap=r.gap-between
  clearance[r.label]=+(1000*gap).toFixed(3)
  assert(gap>.0002,r.label+' '+gap+' at '+r.step)
}
const end=(u,v)=>new T.Vector3(...facePoint(u,v),0).applyMatrix4(turn)
eq(end(heel,backDepth).y,axle[1]+backDepth)
eq(end(crown,faceDepth).x,axle[0]-crown)
eq(end(crown,faceDepth).y,box(get('Fallboard cushion')).max.y)
assert(end(crown,overhang).y-box(get('Mortised keyslip')).max.y>.0006)
assert.equal(all('Fallboard cushion').length,2)
for(const pad of all('Fallboard cushion')){
  const {x,z}=box(pad).getCenter(new T.Vector3())
  eq(box(pad).min.y,blockTop)
  const inv=turn.clone().invert()
  const ray=new T.Raycaster(new T.Vector3(x,blockTop,z).applyMatrix4(inv),
    new T.Vector3(0,1,0).transformDirection(inv),0,.004)
  const hit=ray.intersectObject(leaf,false)[0]
  eq(hit.point.applyMatrix4(turn).y,box(pad).max.y)
}
// A mechanically clear swing previously left a direct view of white
// keys over the end blocks. Exercise the two original grazing rays and
// rays aimed through both ends at the highest point of every natural.
const shut=leaf.clone()
shut.matrixWorld.copy(turn).multiply(leaf.matrixWorld)
const joint=[shut,web,foot,ledge,...all('Cheek block')]
const enclosure=[...joint,get('Case'),get('Keyslip'),get('Mortised keyslip')]
const ray=new T.Raycaster()
let sightlines=0
// Sight down past the closed heel from above the player, across the
// entire keyboard and over the end blocks. Stop before the bare wood.
for(let z=-.69;z<.70;z+=.01)for(const x of [.213,.217,.221,.225,.229,.232]){
  for(const slope of [.16,.4,.65,1]){
    ray.set(new T.Vector3(x-.2*slope,.965,z),new T.Vector3(slope,-1,0).normalize())
    const hit=ray.intersectObjects(joint,false)[0]
    assert(hit?.point.y>.746,'Open heel at '+[x,z,slope])
    sightlines++
  }
}
for(const s of [-1,1]){
  for(const x of [.054,.08]){
    ray.set(new T.Vector3(x,.774583,s*1.6),new T.Vector3(0,-.016,-s).normalize())
    const key=ray.intersectObjects(whites,false)[0]
    assert(key,'Missing white key on original sightline')
    const hit=ray.intersectObjects(enclosure,false)[0]
    assert(hit?.distance<key.distance&&hit.object===get('Case'))
    sightlines++
  }
  for(const key of whites){
    const k=box(key),z=k.getCenter(new T.Vector3()).z
    for(const x of [.037,.055,.09]){
      const to=new T.Vector3(x,k.max.y,z)
      for(const [a,b] of [[.096,.875],[.078,.79],[.138,.755],[-.044,.89],[.24,1.22]]){
        const from=new T.Vector3(a,b,1.29*s)
        ray.set(from,to.clone().sub(from).normalize())
        const hit=ray.intersectObjects(enclosure,false)[0]
        assert(hit?.distance<to.distanceTo(from),'Open end at '+[a,b,s,x,z])
        sightlines++
      }
    }
  }
}
console.log('Fallboard clearance lower bounds in mm',clearance,'poses',steps+1,'blocked rays',sightlines)


if(process.argv.includes('--packed')){
  const original=globalThis.fetch
  let geometries
  try{
    globalThis.fetch=async p=>new Response(readFileSync(new URL('../assets/'+p,import.meta.url)))
    ;({geometries}=await unpack(()=>{}))
  }finally{globalThis.fetch=original}
  // The felt, end fittings and stock must follow the swivel.
  // The cap, strike and the two bearing plates stay with the keyblocks.
  const grid=p=>p.multiplyScalar(1e5).round().toArray().join('/')
  function vertices(geo,matrix=new T.Matrix4()){
    const {position:p}=geo.attributes
    return Array.from({length:p.count},(_,i)=>grid(new T.Vector3().fromBufferAttribute(p,i).applyMatrix4(matrix)))
  }
  function check(name,mode,pieces){
    const mesh=geometries[name]
    const actual=new Set(vertices(mesh))
    const expected=new Set()
    for(const piece of pieces)piece.traverse(o=>{
      if(!o.isMesh)return
      for(const k of vertices(o.geometry,o.matrixWorld))expected.add(k)
    })
    if(mode)assert.equal(actual.size,expected.size)
    for(const p of expected)assert(actual.has(p),'Packed '+name+' missing '+p)
    const {tags}=mesh.attributes
    for(let i=0;i<tags.count;i++)assert.equal(Math.floor(tags.getW(i)/128),mode)
  }
  check('board',17,[get('Fallboard'),felt])
  check('blocks',0,[get('Stretcher'),get('Keyslip and end blocks')])
}
