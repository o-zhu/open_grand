// The raised diagonal is one rounded member, including both ends.
// Work in assembled world coordinates and on the packer's 10 µm grid.
import assert from 'node:assert/strict';
import * as T from 'three';
import {buildPiano} from '../src/instrument/piano.mjs';

const piano=buildPiano();
piano.updateMatrixWorld(true);
const plate=piano.getObjectByName('Scale and plate');
const arm=plate.getObjectByName('Diagonal rib');
const pivots=plate.children.filter(o=>o.name==='Pivot screw').sort((a,b)=>a.position.x-b.position.x);
assert.equal(pivots.length,2);

// Require one oppositely oriented mate per edge, even on the semicircles
// and under the turn down to the treble bell. Reject collapsed faces.
const {index,attributes:{position,normal}}=arm.geometry;
const points=Array.from({length:position.count},(_,i)=>new T.Vector3()
  .fromBufferAttribute(position,i).applyMatrix4(arm.matrixWorld).multiplyScalar(1e5).round());
const key=points.map(p=>p.toArray().join(','));
const edges=new Set(),N=new T.Matrix3().getNormalMatrix(arm.matrixWorld);
for(let i=0;i<index.count;i+=3){
  const ids=[0,1,2].map(j=>index.getX(i+j));
  const [a,b,c]=ids.map(j=>points[j]);
  const n=b.clone().sub(a).cross(c.clone().sub(a));
  for(const [j,id] of ids.entries()){
    const p=key[id],q=key[ids[(j+1)%3]];
    assert.ok(n.dot(new T.Vector3().fromBufferAttribute(normal,id).applyMatrix3(N))>0);
    assert.ok(!edges.has(p+'/'+q));
    if(!edges.delete(q+'/'+p))edges.add(p+'/'+q);
  }
}
assert.equal(edges.size,0);

// Both screws must bear on the arm with no transverse break in its
// top or underside. Probe the old cut faces as well as the new eyes.
const centers=pivots.map(o=>o.getWorldPosition(new T.Vector3()).setY(0));
const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
const hits=(p,obj)=>{
  ray.ray.origin.copy(p).setY(1);
  return ray.intersectObject(obj,false).map(hit=>hit.point.y);
};
let samples=0;
const rise=[];
for(const [i,centre] of centers.entries()){
  const axis=centers[1-i].clone().sub(centre).normalize();
  const side=new T.Vector3(-axis.z,0,axis.x);
  const seat=plate.getObjectByName(i?'Diagonal shoe':'Diagonal eye');
  const post=plate.children.find(o=>o.name==='Pivot shank'&&o.position.x===centre.x);
  for(const t of [-.0063,.0007,.0063]){
    let last;
    for(let j=-6;j<=60;j++){
      const p=centre.clone().addScaledVector(axis,(j+.123)*.001).addScaledVector(side,t);
      const ys=hits(p,arm);
      assert.equal(ys.length,2,'Break or double wall at '+[i,t,j]);
      assert.ok(ys[0]-ys[1]>.009);
      if(last)for(const k of [0,1])assert.ok(Math.abs(ys[k]-last[k])<.0011,'Abrupt change at '+[i,t,j]);
      last=ys;
      samples++;
    }
  }
  const probe=centre.clone().addScaledVector(axis,.0022).addScaledVector(side,.0011);
  const [face,back]=hits(probe,arm);
  assert.ok(hits(probe,seat)[0]>back,'Seat below eye');
  assert.ok(hits(probe,post).at(-1)<face,'Floating screw');
  const proud=pivots[i].getWorldPosition(new T.Vector3()).y-face;
  assert.ok(proud>.0019&&proud<.004);
  rise.push(+(proud*1000).toFixed(3));
}

// The pivot shoulder beds on the widened junction, including the
// outer lip of the turned foot. Probe the underlying web alone so
// the shoulder cannot conceal a notch or overhang in its own seat.
const shoulder=plate.getObjectByName('Pivot shoulder');
const origin=shoulder.getWorldPosition(new T.Vector3());
const support=plate.children.filter(o=>/^(Bass cross (joint|fillet)|(Transverse|Bass neck) rib)$/.test(o.name));
const radius=Math.max(...Array.from({length:shoulder.geometry.attributes.position.count},
  (_,i)=>{
    const point=new T.Vector3().fromBufferAttribute(shoulder.geometry.attributes.position,i);
    return Math.hypot(point.x,point.z);
  }));
assert.ok(radius>.015&&radius<.0155);
let seatRays=0;
for(const r of [.001,.0091,.0127,.0145,radius]){
  for(let i=0;i<96;i++){
    const a=2*Math.PI*(i+.132)/96;
    ray.ray.origin.set(origin.x+r*Math.cos(a),1,origin.z+r*Math.sin(a));
    const [hit]=ray.intersectObjects(support,false);
    assert.ok(hit&&Math.abs(hit.point.y-origin.y)<.00001,'Unsupported pivot at '+[i,r]);
    seatRays++;
  }
}

// Even at the strut's lowest point it clears the highest round wire.
// Bound the complete speaking lengths and tapered jackets by cylinders.
// tests/harp.mjs additionally checks actual triangles against the frame.
const wires=plate.children.filter(o=>o.userData.string||o.userData.winding);
assert.equal(wires.filter(o=>o.userData.string).length,243);
assert.equal(wires.filter(o=>o.userData.winding).length,39);
const ceiling=Math.max(...wires.map(o=>{
  const winding=o.userData.winding,{radiusTop,height}=o.geometry.parameters;
  const {from,to,radius}=winding??{from:-height/2,to:height/2,radius:radiusTop};
  const at=t=>new T.Vector3(0,t,0).applyMatrix4(o.matrixWorld).y;
  return Math.max(at(from),at(to))+radius;
}));
const clearance=Math.min(...points.map(p=>p.y))*1e-5-ceiling;
assert.ok(clearance>.001);
console.log('Diagonal passed',{closedTriangles:index.count/3,samples,seatRays,headRiseMm:rise,
  wireParts:wires.length,verticalLowerBoundMm:Math.floor(clearance*1e6)/1000});
