// Authored geometry in world metres. No asset bake required.
import assert from 'node:assert/strict'
import * as T from 'three'
import {buildPiano} from '../src/instrument/piano.mjs'
import {shiftMm} from '../src/action/shift.mjs'
import {sustainStroke,shiftPivot} from '../src/instrument/piano/trap-motion.mjs'

const piano=buildPiano()
piano.updateMatrixWorld(true)
const get=name=>piano.getObjectByName(name),all=name=>piano.getObjectsByProperty('name',name)
const V=(...p)=>new T.Vector3(...p),box=o=>new T.Box3().setFromObject(o,true)
const near=(a,b)=>assert(Math.abs(a-b)<2e-7,a+' vs '+b)
function points(o){
  const pos=o.geometry.attributes.position
  return Array.from({length:pos.count},(_,i)=>V().fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld))
}
function triangles(o,p,check){
  const {index}=o.geometry,v=i=>p[index?index.getX(i):i]
  for(let i=0;i<(index?.count??p.length);i+=3)check([v(i),v(i+1),v(i+2)])
}

// Weld hard edges by position on the asset's 10 µm grid. Closed pieces
// require exactly one reversed partner for every edge. Where a material
// changes, the open boundary must lie on its mating surface.
const key=p=>p.toArray().map(x=>Math.round(x*1e5)).join('/')
function boundary(parts){
  const edges=new Map()
  for(const o of parts){
    const grid=points(o).map(p=>p.multiplyScalar(1e5).round().multiplyScalar(1e-5))
    triangles(o,grid,t=>{
      assert(new T.Triangle(...t).getArea()>0,o.name+' collapsed face')
      const ids=t.map(key)
      for(let i=0;i<3;i++){
        const a=ids[i],b=ids[(i+1)%3],k=a+' '+b
        assert(!edges.has(k),o.name+' repeated directed edge')
        edges.set(k,t[i])
      }
    })
  }
  const rim=[]
  for(const [e,v] of edges)if(!edges.has(e.split(' ').reverse().join(' ')))rim.push(v)
  return rim
}
const body=get('Lyre case'),cap=get('Lyre cap'),linings=all('Pedal port lining')
assert.equal(linings.length,6)
for(const m of [body,cap,get('Lyre sole moulding')])assert.equal(boundary([m]).length,0,m.name)
const seats=new Set(points(body).map(key))
for(const wool of linings){
  const rim=boundary([wool])
  assert(rim.length>0&&rim.every(v=>seats.has(key(v))),'unseated felt')
}
for(const z of [-.042,.023,.088])for(const sign of [-1,1]){
  const hit=(dz,y=.05605)=>new T.Raycaster(V(sign>0?.30:.54,y,z+dz),V(sign,0,0))
    .intersectObjects([body,...linings],false)[0]?.object
  for(const dz of [-.0143,0,.0143])assert.equal(hit(dz),undefined)
  for(const y of [.0389,.0732])assert.equal(hit(0,y),undefined)
  for(const y of [.0387,.0734])assert(linings.includes(hit(0,y)))
  for(const s of [-1,1]){
    assert(linings.includes(hit(s*.0145)))
    assert.equal(hit(s*.018),body)
  }
}

// Clip the triangulated moving shank to the entire thickness of each
// lining. Its narrowest section is a convex polygon with rounded corners.
function clip(poly,x,sign){
  const out=[]
  let a=poly.at(-1)
  for(const b of poly){
    const u=sign*(a.x-x),v=sign*(b.x-x)
    if((u<0)!==(v<0))out.push(a.clone().lerp(b,u/(u-v)))
    if(v>=0)out.push(b)
    a=b
  }
  return out
}
const t=Math.asin(shiftMm(false)*.001/.106),rise=.124*Math.sin(t)+.014*(1-Math.cos(t))
const travel=[Math.asin((.509-shiftPivot)*rise/(.282-shiftPivot)/.124),.067,sustainStroke(1,1).stroke]
const gapMm=linings.map(wool=>{
  const b=box(wool),id=Math.round((b.getCenter(V()).z-.023)/.065)+1
  const lever=b.min.x<.385?get('Pedal spoon '+id):all('Pedal tail').find(o=>o.userData.motion[1]===id)
  assert.deepEqual(lever.userData.motion,[3,id])
  const bore=points(wool).filter(v=>Math.abs(v.x-b.min.x-.00034)<1e-7)
  assert(bore.length>=16)
  const sides=bore.map((a,i)=>{
    const d=bore[(i+1)%bore.length].clone().sub(a).normalize()
    return p=>d.z*(p.y-a.y)-d.y*(p.z-a.z)
  })
  const rest=points(lever)
  let gap=Infinity
  for(let k=0;k<=32;k++){
    const c=Math.cos(travel[id]*k/32),s=Math.sin(travel[id]*k/32)
    const posed=rest.map(({x,y,z})=>V(.385+c*(x-.385)-s*(y-.055),.055+s*(x-.385)+c*(y-.055),z))
    triangles(lever,posed,tri=>{
      for(const p of clip(clip(tri,b.min.x,1),b.max.x,-1))
        for(const dist of sides)gap=Math.min(gap,dist(p))
    })
  }
  assert(Number.isFinite(gap)&&gap>.002,lever.name+' gap '+gap)
  return +(gap*1000).toFixed(4)
})

const bearer=box(get('Rear stay bearer')),feet=all('Stay foot')
assert.equal(feet.length,2)
for(const foot of feet){
  const b=box(foot),side=name=>all(name).find(o=>box(o).min.z*b.min.z>0)
  const rim=boundary(['Lower stay ferrule','Pedal stay','Upper stay ferrule'].map(side))
  const ends=new Set()
  for(const p of rim){
    const up=p.y>.35,seat=up?foot:cap,dy=up?1:-1
    const ray=new T.Raycaster(V(p.x,p.y-dy*.001,p.z),V(0,dy,0),0,.002)
    near(ray.intersectObject(seat,false)[0]?.point.y,p.y)
    ends.add(seat)
  }
  assert.equal(ends.size,2)
  near(b.max.y,bearer.min.y)
  assert(b.min.x-bearer.min.x>.0034&&bearer.max.x-b.max.x>.0034)
  const strut=box(side('Guide return'))
  near(strut.min.x,box(side('Lyre post')).max.x)
  near(strut.max.x,box(get('Riser guide')).min.x)
}
console.log('Lyre shell, linings and stay seats passed', {gapMm})
