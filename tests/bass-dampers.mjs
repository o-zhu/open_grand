// Continuous clearance at the overstringing and on the rest of the
// keyboard. Authored solids, before packing. No light bake is needed.
import assert from 'node:assert/strict'
import * as T from 'three'
import { createStackCompanion } from '../src/action/scene.mjs'
import { shiftMm } from '../src/action/shift.mjs'
import { register } from '../src/instrument/register.mjs'
import { plateLift } from '../src/instrument/piano/plate-bores.mjs'
import { course } from '../src/instrument/piano/scale.mjs'
import { dampers } from '../src/instrument/piano/dampers.mjs'

const v=(...args)=>new T.Vector3(...args)
const mm=x=>+(x*1000).toFixed(5)
const row=new T.Group(),lift=.005
dampers(row)
row.updateMatrixWorld(true)
const notes=row.children.filter(o=>o.userData.damper)
const parts=notes.map(note=>note.children.map(o=>{
  const {position}=o.geometry.attributes
  const points=Array.from({length:position.count},(_,k)=>o.localToWorld(v().fromBufferAttribute(position,k)))
  return {o,points,box:new T.Box3().setFromPoints(points)}
}))
const wires=[],sideways=[]
for(let i=0;i<88;i++){
  const c=course(i)
  sideways.push([])
  for(let j=0;j<c.count;j++){
    const h=j-(c.count-1)/2
    const a=v(c.x,c.y,c.z+h*c.pitch),b=v(...c.end)
    b.z+=h*c.spread
    const axis=b.clone().sub(a).normalize()
    const across=axis.clone().cross(v(0,1,0)).normalize()
    const up=across.clone().cross(axis).normalize()
    wires.push({i,a,b,across,up,r:c.wound||c.radius})
    sideways[i].push(across)
  }
}
assert.equal(wires.length,243)
assert.equal(notes.length,71)

// Check three stations along each pad at rest, in the rank's own
// inclined plane. Copper contact is with the outer winding envelope.
let samples=0,minRatio=Infinity,maxRatio=0,core=Infinity
function seating(i,o,{a,b,r}){
  const c=course(i),{index,attributes:{position}}=o.geometry
  const start=o.worldToLocal(a.clone()),end=o.worldToLocal(b.clone())
  o.geometry.computeBoundingBox()
  const {min,max}=o.geometry.boundingBox,tri=new T.Triangle(),q=v()
  for(const t of [.05,.5,.95]){
    const x=T.MathUtils.lerp(min.x,max.x,t)
    const p=start.clone().lerp(end,(x-start.x)/(end.x-start.x))
    let d=Infinity
    for(let k=0;k<index.count;k+=3){
      tri.setFromAttributeAndIndices(position,index.getX(k),index.getX(k+1),index.getX(k+2))
      d=Math.min(d,tri.closestPointToPoint(p,q).distanceTo(p))
    }
    minRatio=Math.min(minRatio,d/r)
    maxRatio=Math.max(maxRatio,d/r)
    if(c.wound)core=Math.min(core,d-c.radius)
    samples++
  }
}

// Enclose a swept part in two projected intervals perpendicular to
// each wire. Distance to this rectangle bounds the clearance from below,
// even if the wire is extended infinitely in both directions.
function interval(points,n,low=0,high=lift){
  let lo=Infinity,hi=-Infinity
  for(const p of points){
    const u=p.dot(n)
    lo=Math.min(lo,u)
    hi=Math.max(hi,u)
  }
  assert.ok(n.y>=0)
  return [lo+n.y*low,hi+n.y*high]
}
function wireGap(points,{a,across,up,r},low){
  const gap=n=>{
    const [lo,hi]=interval(points,n,low)
    return Math.max(0,lo-a.dot(n),a.dot(n)-hi)
  }
  return Math.hypot(gap(across),gap(up))-r
}
let crossing=Infinity,raised=Infinity,hardware=Infinity,foreign=Infinity
for(const [i,assembly]of parts.entries())for(const {o,points}of assembly)for(const w of wires){
  const seated=w.i===i&&o.userData.shape
  const gap=wireGap(points,w,seated?lift:0)
  if(seated){
    seating(i,o,w)
    raised=Math.min(raised,gap)
  }else if(w.i===i)hardware=Math.min(hardware,gap)
  else{
    foreign=Math.min(foreign,gap)
    if(w.i<20&&i>=20)crossing=Math.min(crossing,gap)
  }
}
assert.ok(samples===1152&&minRatio>.8&&maxRatio<=1&&core>.00005)
assert.ok(raised>.001&&hardware>.001&&foreign>.002&&crossing>.003)

// For each pair of separate assemblies find a separating direction
// per pair of solids. Both can move independently from 0 to 5 mm.
let adjacent=Infinity,atBreak=Infinity
for(const [i,assembly]of parts.entries())for(let j=i+1;j<parts.length;j++){
  const axes=[v(0,1,0),...sideways[i],...sideways[j]]
  for(const a of assembly)for(const b of parts[j]){
    let gap=b.box.min.z-a.box.max.z
    if(gap<.005)for(const axis of axes){
      const [u,w]=interval(a.points,axis),[x,z]=interval(b.points,axis)
      gap=Math.max(gap,u-z,x-w)
    }
    adjacent=Math.min(adjacent,gap)
    if(i===19&&j===20)atBreak=Math.min(atBreak,gap)
  }
}
assert.ok(adjacent>.00025&&atBreak>.0015)

// Every point of the hammer lies inside the cylinder swept out by
// its farthest vertex. Include all rotations and the whole shift range.
// Use a separate box for each part so the low eye wire does not drag
// the underside of the entire damper down to the action.
const donor=createStackCompanion(),p=v(),m=new T.Matrix4()
let sweep=Infinity
for(let i=0;i<88;i++){
  const {transform,headWidth}=register(i)
  donor.head.scale.x=headWidth
  donor.update(i+21,{key:1,hammer:1,jackHold:-1})
  const c=v().setFromMatrixPosition(donor.shank.matrixWorld).applyMatrix4(transform)
  let radius=0,left=Infinity,right=-Infinity
  donor.shank.traverse(o=>{
    if(!o.isMesh)return
    m.multiplyMatrices(transform,o.matrixWorld)
    const {position}=o.geometry.attributes
    for(let k=0;k<position.count;k++){
      p.fromBufferAttribute(position,k).applyMatrix4(m)
      radius=Math.max(radius,Math.hypot(p.x-c.x,p.y-c.y))
      left=Math.min(left,p.z)
      right=Math.max(right,p.z)
    }
  })
  right+=shiftMm(false)*.001
  c.y-=plateLift
  for(const assembly of parts)for(const {box:{min,max}}of assembly){
    const x=Math.max(0,min.x-c.x,c.x-max.x)
    const y=Math.max(0,min.y-c.y,c.y-max.y-lift)
    sweep=Math.min(sweep,Math.max(Math.hypot(x,y)-radius,min.z-right,left-max.z))
  }
}
donor.dispose()
assert.ok(sweep>.001)
const gaps={core,raised,hardware,foreign,crossing,adjacent,atBreak,sweep}
assert.ok(Object.values(gaps).every(Number.isFinite))
console.log('Damper seating and sweep passed',{samples,minRatio,maxRatio,
  lowerBoundsMm:Object.fromEntries(Object.entries(gaps).map(([k,d])=>[k,mm(d)]))})
