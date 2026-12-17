// All measurements use metres in the assembled instrument. Exercise
// every notch in the desk and the actual holes in the cabinet parts.
import * as T from 'three'
import assert from 'node:assert/strict'
import {closed} from './solid.mjs'
import {buildPiano} from '../src/instrument/piano.mjs'
import {axle,endZ,earZ as pivotZ,facePoint,fixingU,fixingV,wing} from '../src/instrument/piano/fallboard-plan.mjs'
import {blockTop} from '../src/instrument/piano/keyblock.mjs'
import {keyslipPins,earZ,railBottom} from '../src/instrument/piano/keyslip.mjs'
import {musicRest} from '../src/instrument/piano/music-rest.mjs'
import {musicPin,homeStop,musicAngle,clevis,toothCount,rackX,rackTop,rodR,rodY,
  armSpan,deskPoint,deskTilt} from '../src/instrument/piano/desk-plan.mjs'

const root=buildPiano()
root.updateMatrixWorld(true)
const all=(name,o=root)=>o.getObjectsByProperty('name',name)
const get=(name,o=root)=>{
  const a=all(name,o)
  assert.equal(a.length,1,name)
  return a[0]
}
const box=o=>new T.Box3().setFromObject(o,true)
const centre=o=>box(o).getCenter(new T.Vector3())
const eq=(a,b,e=1e-7)=>assert.ok(Math.abs(a-b)<e,[a,b,e].join(' '))
const hit=(o,p,d,far)=>new T.Raycaster(new T.Vector3(...p),new T.Vector3(...d),0,far)
  .intersectObject(o,false)[0]
const range=box(root),side=box(get('Case'))
eq(range.max.x-range.min.x,2.74,.00005)
eq(side.max.z-side.min.z,1.559)
eq(range.min.y,0)
const face=box(get('Fallboard')),casting=box(get('Scale and plate'))
const margin=casting.min.x-face.max.x
assert.ok(margin>.0029)
assert.ok(face.min.y>railBottom+.0005)
eq(all('Fallboard bearing').length,2)
eq(all('Fallboard trunnion').length,2)
eq(all('Cheek block').length,2)
for(const block of all('Cheek block')){
  const b=box(block),s=Math.sign(centre(block).z)
  eq(b.max.y,blockTop)
  eq(b.min.y,.679)
  assert.ok(Math.max(Math.abs(b.min.z),Math.abs(b.max.z))<.7075)
  const ear=all('Fallboard bearing').find(o=>s*centre(o).z>0)
  const pin=all('Fallboard trunnion').find(o=>s*centre(o).z>0)
  eq(centre(pin).x,axle[0])
  eq(centre(pin).y,axle[1])
  eq(hit(ear,[...axle,s*pivotZ],[1,0,0],.01).distance,.00334)
  eq(box(ear).min.y,railBottom)
  eq(hit(block,[axle[0],.8,s*.68],[0,-1,0],.07).point.y,railBottom)
  eq(hit(block,[.058,.8,s*.68],[0,-1,0],.07).point.y,blockTop)
  eq(centre(ear).z,s*pivotZ)
  const inner=s>0?box(ear).min.z:-box(ear).max.z
  assert.ok(inner-endZ>.0009,'Cheek pivot touches nameboard')
  const strap=all('Trunnion strap').find(o=>s*centre(o).z>0)
  assert.ok(inner-endZ-wing>.0008,'Pivot and moving strap overlap')
  eq(hit(strap,[...axle,s*pivotZ],[0,0,-s],.03).distance,pivotZ-endZ-wing)
  // The axle projects ahead of the face. Both screws pass through
  // the separate strap to blind bores in the end grain.
  assert.ok(!hit(get('Nameboard'),[...axle,s*pivotZ],[0,0,-s],.03))
  for(const u of fixingU){
    const start=[...facePoint(u,fixingV),s*pivotZ]
    assert.ok(!hit(strap,start,[0,0,-s],.03))
    eq(hit(get('Nameboard'),start,[0,0,-s],.03).distance,pivotZ-endZ+.011)
  }
  // Both projecting heads fit inside open V-slots in the keyslip.
  const screw=all('Slip screw').find(o=>s*centre(o).z>0)
  const c=centre(screw),core=get('Mortised keyslip')
  for(let k=0;k<48;k++){
    const a=Math.PI*k/24
    const q=[.016,c.y+.00656*Math.sin(a),c.z+.00656*Math.cos(a)]
    assert.ok(!hit(core,q,[1,0,0],.018),'Slip screw strikes mortise')
  }
  assert.ok(hit(core,[.016,.694,s*earZ+.010],[1,0,0],.018))
}
const seat=get('Keyslip seating')
eq(all('Keyslip pin').length,keyslipPins.length)
for(const [i,{x,z,r}] of keyslipPins.entries()){
  const peg=all('Keyslip pin')[i],p=centre(peg)
  eq(p.x,x);eq(p.z,z)
  eq(box(peg).max.y,box(seat).max.y)
  assert.ok(box(peg).min.y>box(seat).min.y)
  for(let k=0;k<32;k++){
    const a=k*Math.PI/16
    const q=[x+.00214*Math.sin(a),.680,z+.00214*Math.cos(a)]
    assert.ok(!hit(seat,q,[0,-1,0],.022))
  }
  eq(hit(seat,p.toArray(),[1,0,0],.004).distance,r)
}
const ledger=box(get('Desk ledge')),rear=box(get('Desk rear rail'))
for(const slide of all('Desk slide')){
  const s=Math.sign(centre(slide).z)
  const runner=all('Desk runner').find(o=>centre(o).z*s>0)
  const slip=all('Desk lining').find(o=>centre(o).z*s>0)
  eq(box(slide).max.y,box(slip).min.y)
  eq(box(slip).max.y,box(runner).min.y)
  eq(box(runner).max.y,ledger.min.y)
  eq(ledger.min.y,rear.min.y)
  for(const x of [.304,.431,.615]){
    const seat=hit(get('Inside rim'),[x,centre(slide).y,s*.67],[0,0,s],.06)
      ||hit(get('Case'),[x,centre(slide).y,s*.67],[0,0,s],.06)
    eq(seat.point.z,s>0?box(slide).max.z:box(slide).min.z)
  }
}
let tilt=-1,clearance=Infinity
for(let stop=0;stop<toothCount;stop++){
  const a=new T.Group()
  musicRest(a,stop)
  a.updateMatrixWorld(true)
  const angle=deskTilt(stop)
  if(stop===homeStop)eq(angle,musicAngle)
  assert.ok(angle>tilt&&angle<Math.PI/2);tilt=angle
  const rest=get('Desk panel',a),panel=box(rest)
  closed(rest)
  if(stop===homeStop){
    // Measure the actual edge of the bent silhouette in panel space.
    const board=new T.Mesh(rest.geometry,rest.material)
    const height=x=>hit(board,[x,.3,.005],[0,-1,0],.31).point.y
    for(const sign of [-1,1]){
      const rise=height(0)-height(sign*.395)
      assert(rise>.0205&&rise<.0215)
      const width=y=>Math.abs(hit(board,[sign*.55,y,.005],[-sign,0,0],.2).point.x)
      assert(width(.08)<.439&&width(.175)>.48)
      assert(height(sign*.45)>.2&&height(sign*.45)<height(0))
    }
  }
  clearance=Math.min(clearance,panel.min.y-ledger.max.y)
  assert.ok(panel.min.y-ledger.max.y>.00125)
  const cross=centre(get('Desk cross pin',a))
  const [x,y]=deskPoint(clevis,angle)
  eq(cross.x,rackX(stop));eq(cross.y,rodY)
  eq(Math.hypot(cross.x-x,cross.y-y),armSpan)
  for(const pivot of all('Brace pivot',a)){
    eq(centre(pivot).x,x);eq(centre(pivot).y,y)
  }
  for(const link of all('Desk brace',a)){
    const z=centre(link).z
    assert.ok(!hit(link,[x,y,z-.01],[0,0,1],.02))
    assert.ok(!hit(link,[cross.x,cross.y,z-.01],[0,0,1],.02))
    assert.ok(box(link).max.x<rear.min.x-.006)
  }
  for(const rack of all('Desk rack',a)){
    eq(box(rack).max.y,rackTop)
    eq(box(rack).min.x,ledger.max.x)
    eq(box(rack).max.x,rear.min.x)
    // The round crosspiece rests on both flanks, never on its centre.
    for(const dx of [-1,1]){
      const q=hit(rack,[cross.x,cross.y,centre(rack).z],
        [Math.SQRT1_2*dx,-Math.SQRT1_2,0],.01)
      eq(q.distance,rodR)
    }
  }
  assert.equal(all('Desk hinge eye',a).length,15)
  for(const b of all('Desk hinge pin',a)){
    eq(centre(b).x,musicPin[0]);eq(centre(b).y,musicPin[1])
  }
}
console.log({stops:toothCount,minimumLedgeMm:clearance*1000,plateGapMm:margin*1000,
  cabinetLengthMm:1000*(range.max.x-range.min.x),bodyWidthMm:1000*(side.max.z-side.min.z)})
