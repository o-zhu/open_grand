// Check the removable carriage against the fixed case, the actual high
// spots of the casting and both leaves of the lid. Units are metres.
import assert from 'node:assert/strict'
import * as T from 'three'
import {buildPiano} from '../src/instrument/piano.mjs'
import {musicRest} from '../src/instrument/piano/music-rest.mjs'
import {rackZ,toothCount,rodR,armSpan,track} from '../src/instrument/piano/desk-plan.mjs'
import {axle} from '../src/instrument/piano/fallboard-plan.mjs'
import {closed} from './solid.mjs'

const piano=buildPiano()
piano.updateMatrixWorld(true)
const V=(...args)=>new T.Vector3(...args)
const all=(o,name)=>o.getObjectsByProperty('name',name)
const get=name=>piano.getObjectByName(name)
const meshes=o=>o.getObjectsByProperty('isMesh',true)
const box=o=>new T.Box3().setFromObject(o,true)
const center=o=>box(o).getCenter(V())
const near=(a,b)=>assert(Math.abs(a-b)<2e-7,a+' vs '+b)
const gaps={}
function minimum(name,distance,limit,part=''){
  assert(distance>limit,[name,part,distance].join(' '))
  gaps[name]=Math.min(gaps[name]??Infinity,+(distance*1000).toFixed(4))
}
const toward=-.035,away=.008
const rest=get('Music rest'),slides=get('Desk slides'),rim=box(get('Case')).max.y
assert(slides.parent===rest.parent)
assert.equal(all(rest,'Desk runner').length,2)
assert.equal(all(slides,'Desk slide').length,2)
near(rim,.986)
near(rim-box(get('Desk ledge')).max.y,.016)
near(rim-box(get('Score lip')).max.y,.010)
near(rim-box(get('Score lining')).max.y,.0146)
for(const table of all(rest,'Desk end table'))near(rim-box(table).max.y,.0025)
const forward=Math.min(box(rest).min.x+toward,box(slides).min.x)
minimum('stretcher',forward-box(get('Stretcher')).max.x,.006)
// The component along x of the turning cover cannot exceed the initial
// offset from its axle plus the part below the axle, throughout its swing.
const cover=box(get('Fallboard')),[x,y]=axle
const rear=x+Math.max(cover.max.x-x,x-cover.min.x)+Math.max(0,y-cover.min.y)
minimum('movingCover',forward-rear,.015)
minimum('propHinge',box(get('Lid prop hinge')).min.x-box(slides).max.x,.015)
for(const runner of all(rest,'Desk runner')){
  const sign=Math.sign(center(runner).z)
  const same=name=>all(slides,name).find(o=>Math.sign(center(o).z)===sign)
  const lining=same('Desk lining'),guide=same('Desk guide')
  const gap=sign>0?box(guide).min.z-box(runner).max.z:box(runner).min.z-box(guide).max.z
  minimum('guide',gap,.002)
  // Both ends keep contact over this whole translation on straight ways.
  for(const dx of [toward,away]){
    for(const s of [box(runner).min.x+.002,box(runner).max.x-.002]){
      const p=V(s,track,center(lining).z),up=V(0,1,0)
      near(new T.Raycaster(p.clone().addScaledVector(up,-.001),up)
        .intersectObject(runner,false)[0].distance,.001)
      p.x+=dx
      near(new T.Raycaster(p.addScaledVector(up,.001),up.negate())
        .intersectObject(lining,false)[0].distance,.001)
    }
  }
}

function triangles(o,visit){
  const {index,attributes:{position:p}}=o.geometry
  const a=Array.from({length:p.count},(_,i)=>V().fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld))
  const point=i=>a[index?index.getX(i):i]
  for(let i=0;i<(index?.count??p.count);i+=3)visit([point(i),point(i+1),point(i+2)])
}
function clip(points,axis,edge,dir){
  if(!points.length)return []
  const kept=[]
  let p=points.at(-1),d=(p[axis]-edge)*dir
  for(const q of points){
    const e=(q[axis]-edge)*dir
    if((d<0)!==(e<0))kept.push(p.clone().lerp(q,d/(d-e)))
    if(e>=0)kept.push(q)
    p=q;d=e
  }
  return kept
}
// Keep every triangle approaching the desk, not just vertices inside
// its footprint. Clip these faces to the full travel of each component.
const high=[]
for(const o of meshes(get('Scale and plate'))){
  const b=box(o)
  if(b.max.y<.945||b.min.x>.69)continue
  triangles(o,tri=>{
    if(tri.every(p=>p.y<.945)||tri.every(p=>p.x>.69))return
    high.push({tri,b:new T.Box3().setFromPoints(tri)})
  })
}
assert(high.length)
function above(o,b,fixed=false){
  const lo=b.min.x+(fixed?0:toward),hi=b.max.x+(fixed?0:away)
  let y=.945
  for(const {tri,b:t} of high){
    if(t.max.y<=y||t.min.x>hi||t.max.x<lo||t.min.z>b.max.z||t.max.z<b.min.z)continue
    let q=clip(clip(tri,'x',lo,1),'x',hi,-1)
    q=clip(clip(q,'z',b.min.z,1),'z',b.max.z,-1)
    for(const p of q)y=Math.max(y,p.y)
  }
  minimum(fixed?'slidesToPlate':'restToPlate',b.min.y-y,.001,o.name)
}
for(const o of meshes(slides))above(o,box(o),true)
// Split at the changes in the rail relief so the two low ends do not
// set a false ceiling over the fork or the neighbouring diagonal strut.
const rail=get('Desk rear rail')
const bands=[-.705,-.375,-.319,-.187,.705]
for(let i=1;i<bands.length;i++){
  const b=new T.Box3()
  triangles(rail,tri=>{
    for(const p of clip(clip(tri,'z',bands[i-1],1),'z',bands[i],-1))b.expandByPoint(p)
  })
  assert(!b.isEmpty())
  above(rail,b)
}
closed(rail)
for(const o of all(rest,'Desk end table'))closed(o)
for(const o of all(rest,'Desk rack'))closed(o)
for(const o of all(rest,'Desk clevis'))closed(o,1)

const fly=get('Fly pivot'),lid=get('Open lid')
for(const stop of [...Array(toothCount).keys(),'folded']){
  const g=new T.Group()
  musicRest(g,stop)
  g.updateMatrixWorld(true)
  const desk=g.getObjectByName('Music rest'),panel=g.getObjectByName('Desk panel')
  closed(panel)
  for(const o of meshes(desk))if(o.name!=='Desk rear rail')above(o,box(o))
  const pivots=all(desk,'Brace pivot'),pins=all(desk,'Desk heel pin')
  assert.equal(pins.length,2)
  for(const arm of all(desk,'Desk brace'))closed(arm,2)
  for(const pin of pins){
    const heel=center(pin),sign=Math.sign(heel.z)
    const pivot=center(pivots.find(o=>center(o).z*sign>0))
    near(Math.hypot(heel.x-pivot.x,heel.y-pivot.y),armSpan)
    const rack=all(desk,'Desk rack').find(o=>center(o).z*sign>0)
    heel.z=sign*rackZ
    assert(box(pin).min.z<=box(rack).min.z&&box(pin).max.z>=box(rack).max.z)
    for(const dx of stop==='folded'?[0]:[-1,1]){
      const d=V(dx,-1,0).normalize()
      near(new T.Raycaster(heel,d).intersectObject(rack,false)[0].distance,rodR)
    }
  }
  minimum('toFold',box(fly).min.x-box(desk).max.x-away,.004)
  if(stop!=='folded')continue

  // Closed is a construction check. The live lid switch still withdraws
  // the complete carriage. Both cushions should just meet the flat back.
  assert.equal(all(desk,'Desk cushion').length,2)
  for(const pad of all(desk,'Desk cushion')){
    const b=box(pad)
    for(const px of [center(pad).x-.003,center(pad).x,center(pad).x+.003]){
      const p=V(px,center(pad).y,center(pad).z)
      near(new T.Raycaster(p,V(0,1,0)).intersectObject(panel,false)[0].point.y,b.max.y)
    }
  }
  lid.rotation.x=0
  fly.rotation.z=Math.PI
  lid.updateMatrixWorld(true)
  minimum('closedFly',box(get('Fly lid')).min.y-box(desk).max.y,.0016)
  minimum('flyRail',forward-box(get('Fly rail')).max.x,.04)
}
console.log('Desk clearances in mm',gaps)

if(process.argv.includes('--packed')){
  const {readFileSync}=await import('node:fs')
  const {createInstrument}=await import('../src/instrument/scene.mjs')
  const saved=globalThis.fetch
  let app
  try{
    globalThis.fetch=async path=>new Response(readFileSync(new URL('../assets/'+path,import.meta.url)))
    app=await createInstrument({extensions:{has:()=>false},domElement:{clientHeight:742}})
  }finally{globalThis.fetch=saved}
  const mesh=name=>app.scene.getObjectByName(name)
  const key=(p,type)=>[type,...p.toArray().map(n=>Math.round(n*1e5))].join('/')
  for(const [name,assembly] of [['case',slides],['rest',rest]]){
    const {position:p,tags}=mesh(name).geometry.attributes
    const packed=new Set()
    for(let i=0;i<p.count;i++)packed.add(key(V().fromBufferAttribute(p,i),tags.getY(i)))
    for(const o of meshes(assembly)){
      const type=o.name==='Desk panel'?74:o.material.userData.family
      triangles(o,tri=>{
        for(const point of tri)assert(packed.has(key(point,type)),(o.name||o.material.name)+' absent from '+name)
      })
    }
  }
  for(const pose of ['closed','short','full']){
    app.setLid(pose)
    assert.equal(mesh('rest').visible,pose!=='closed')
    assert(mesh('case').visible)
  }
  console.log('Packed desk, case slides and lid visibility passed')
}
