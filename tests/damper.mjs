// Measure the cutaway surfaces in scene metres, including each pad's
// contact with the widening unison. Run with node tests/damper.mjs.
import assert from 'node:assert/strict'
import * as T from 'three'
import { dampers } from '../src/instrument/piano/dampers.mjs'
import { createAction } from '../src/action/scene.mjs'
import { stateAt } from '../src/action/action.mjs'
import { course,damperPatches } from '../src/instrument/piano/scale.mjs'

const view=createAction(),find=name=>view.scene.getObjectByName(name)
const box=o=>new T.Box3().setFromObject(o,true)
const centre=o=>box(o).getCenter(new T.Vector3())
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,`${x} differs from ${y}`)
// The maple ends are now cut to the row. Compare the cutaway to both
// ends of the original mesh while testing each pad against the scale.
const rank=new T.Group()
dampers(rank)
const cases=new Map(rank.children.filter(o=>o.userData.damper).map(o=>{
  const g=o.getObjectByName('Damper head').geometry
  g.computeBoundingBox()
  return [o.userData.damper,g.boundingBox]
}))
const stats={heads:0,pads:0,contacts:0,samples:0,minRaisedGapMm:Infinity}

// Interpolate along the rendered axis, independent of the scale formula.
function axis(core,x){
  const a=new T.Vector3(0,-.5,0).applyMatrix4(core.matrixWorld)
  const b=new T.Vector3(0,.5,0).applyMatrix4(core.matrixWorld)
  return a.lerp(b,(x-a.x)/(b.x-a.x))
}

// The grooves compress slightly into the nominal outer cylinder. For
// copper this cylinder represents the envelope over a complete turn.
function distance(p,pad) {
  const {index,attributes:{position}}=pad.geometry
  const triangle=new T.Triangle(),q=new T.Vector3()
  let d=Infinity
  const vertex=i=>index?index.getX(i):i
  for(let i=0;i<(index||position).count;i+=3){
    triangle.a.fromBufferAttribute(position,vertex(i)).applyMatrix4(pad.matrixWorld)
    triangle.b.fromBufferAttribute(position,vertex(i+1)).applyMatrix4(pad.matrixWorld)
    triangle.c.fromBufferAttribute(position,vertex(i+2)).applyMatrix4(pad.matrixWorld)
    d=Math.min(d,triangle.closestPointToPoint(p,q).distanceTo(p))
  }
  return d
}

function pose(midi,lift){
  const state=stateAt(midi,80,-1,Infinity,lift)
  view.update(midi,{...state,soft:!!lift})
  view.scene.updateMatrixWorld(true)
}

for(let midi=21;midi<=108;midi++){
  pose(midi,0)
  const i=midi-21,c=course(i),patch=damperPatches(i,c)
  const cores=find('String course').children.filter(o=>o.visible&&o.name==='Music wire')
  assert.equal(cores.length,c.count)
  assert.equal(find('Damping system').visible,midi<=91)
  assert.equal(find('Underlever fittings').visible,midi<=91)
  const head=find('Damper head')
  if(!patch){
    assert.equal(head,undefined)
    continue
  }
  const L=Math.hypot(c.end[0]-c.x,c.end[1]-c.y,c.end[2]-c.z)
  const x=.462+patch.behind*L,r=c.wound||c.radius
  const h=box(head)
  near(h.min.x,x+cases.get(midi).min.x)
  near(h.max.x,x+cases.get(midi).max.x)
  assert.ok(h.min.x<x-patch.length/2+.00172&&h.max.x>x+patch.length/2-.00172)
  assert.ok(h.min.x>.383&&h.max.x<.585)
  const pads=head.parent.children.filter(o=>o.userData.shape).sort((a,b)=>centre(a).x-centre(b).x)
  const backing=head.parent.children.filter(o=>o.name==='Damper backing')
  assert.equal(pads.length,2)
  assert.equal(backing.length,2)
  for(const [side,pad] of pads.entries()){
    const shape=i<8?'single':i<13?'double':i<20||(i<44&&!side)?'split':'flat'
    assert.equal(pad.userData.shape,shape)
    const b=box(pad),u=x+(2*side-1)*patch.offset
    near(b.min.x,u-patch.size/2)
    near(b.max.x,u+patch.size/2)
    const cloth=box(backing.find(o=>Math.abs(centre(o).x-u)<1e-8))
    assert.ok(cloth.intersectsBox(h)&&cloth.intersectsBox(b))
    for(const [j,core] of cores.entries()){
      for(const k of [-.45,0,.45]){
        const v=u+k*patch.size,p=axis(core,v)
        near(p.y,.190+r)
        near(p.z,(j-(c.count-1)/2)*(c.spacing+(v-.462)*(c.spread-c.pitch)/L))
        const ratio=distance(p,pad)/r
        assert.ok(ratio>.5&&ratio<=1,`MIDI ${midi}, pad ${side}, wire ${j}, x ${v}, distance/radius ${ratio}`)
        stats.samples++
      }
      stats.contacts++
    }
    stats.pads++
  }
  const wire=find('Damper wire'),eye=find('Damper eye'),guide=find('Damper wire guide')
  const moving=[head,...pads,...backing,wire,eye],rest=moving.map(centre)
  for(const lift of [0,.5,1]){
    pose(midi,lift)
    for(const [k,o] of moving.entries()){
      const p=centre(o)
      near(p.x,rest[k].x)
      near(p.y,rest[k].y+.005*lift)
      near(p.z,rest[k].z)
    }
    near(centre(wire).x,.507)
    near(centre(wire).z,.00694)
    near(centre(guide).y,.16998-(c.bass?.00635:0))
    assert.ok(box(wire).containsPoint(centre(guide)))
    assert.ok(box(wire).intersectsBox(box(eye)))
    const ray=new T.Raycaster(centre(eye).setZ(.02),new T.Vector3(0,0,-1))
    assert.ok(box(eye).containsPoint(ray.intersectObject(head)[0].point))
    near(Math.sin(find('Underlever').rotation.z),-.005*lift/.051)
  }
  for(const pad of pads){
    const gap=box(pad).min.y-(.190+2*r)
    assert.ok(gap>.001)
    stats.minRaisedGapMm=Math.min(stats.minRaisedGapMm,1000*gap)
  }
  stats.heads++
}
assert.equal(stats.heads,71)
assert.equal(stats.pads,142)
assert.equal(stats.contacts,384)
pose(41,0)
near(box(find('Damper head')).getSize(new T.Vector3()).x,damperPatches(20).length)
view.dispose()
console.log('Cutaway dampers passed',stats)
