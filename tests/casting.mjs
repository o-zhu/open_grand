// Run with --source before the bake, or without it to check the packed
// instrument as well. All tolerances here refer to the digital model.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {buildPiano} from '../src/instrument/piano.mjs';
import {unpack} from '../src/instrument/model.mjs';
import {apertures} from '../src/instrument/piano/plate.mjs';
import {sinkRadius} from '../src/instrument/piano/plate-hardware.mjs';

const piano=buildPiano();
piano.updateMatrixWorld(true);
const plate=piano.getObjectByName('Scale and plate');
const all=name=>plate.children.filter(o=>o.name===name);
const screws=all('Countersunk plate screw'),pivots=all('Pivot screw'),bolts=all('Hex plate bolt');
const beds=plate.children.filter(o=>o.userData.recesses);
const pins=plate.children.filter(o=>o.userData.pin);
assert.equal(beds.length,2);
assert.equal(pins.length,243);
assert.equal(screws.length,34);
assert.equal(pivots.length,2);
assert.equal(bolts.length,24);
for(const bed of beds){
  assert.equal(bed.userData.sockets,screws.filter(o=>o.position.y===bed.position.y).length);
}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} differs from ${b}`);
const down=(p,parts)=>new T.Raycaster(p,new T.Vector3(0,-1,0)).intersectObjects(parts,false)[0];

// Cut three transverse sections through each head. The cheeks stay
// below the surrounding field and the slit sees the socket floor.
// A line laid on an intact cap or over an uncut bed fails this check.
let minLand=Infinity;
for(const screw of [...screws,...pivots]){
  const socket=all('Screw socket').find(o=>o.position.equals(screw.position));
  assert.ok(socket);
  const datum=screw.localToWorld(new T.Vector3()).y;
  const sample=(x,z)=>down(screw.localToWorld(new T.Vector3(x,.003,z)),[screw,socket,...beds]);
  for(const x of [-.0052,.00031,.0052]){
    for(const z of [-.0013,0,.0013]){
      const hit=sample(x,z);
      assert.equal(hit?.object.name,z?screw.name:socket.name);
      near((datum-hit.point.y)/screw.scale.y,z?.000042:.00183);
    }
  }
  if(pivots.includes(screw)){
    const eye=all(screw.position.x<.8?'Diagonal eye':'Diagonal shoe')[0];
    assert.ok(eye);
    for(const d of [-.0021,.0021]){
      const hit=down(screw.localToWorld(new T.Vector3(d,.005,0)),[screw,socket,eye]);
      assert.equal(hit.object,socket,'Pivot slot obstructed by iron');
    }
    continue;
  }
  const field=sample(.0092,0);
  assert.ok(beds.includes(field.object));
  near(field.point.y,datum);
  for(const p of pins){
    const d=Math.hypot(screw.position.x-p.position.x,screw.position.z-p.position.z);
    minLand=Math.min(minLand,d-sinkRadius-.00488);
  }
}
assert.ok(minLand>.0009);

// A correct lead contact can still conceal a screw under the foot of
// a cloth ramp. Project each triangular seat onto the bed and measure
// from every screw centre to its closest projected surface.
let minSeat=Infinity;
const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),nearest=new T.Vector3();
const seats=plate.children.filter(o=>o.name.startsWith('Counterbearing seat '));
assert.equal(seats.length,6);
const centres=screws.map(o=>o.getWorldPosition(new T.Vector3()).setY(0));
for(const seat of seats){
  const {index,attributes:{position}}=seat.geometry;
  const point=(v,i)=>v.fromBufferAttribute(position,index.getX(i)).applyMatrix4(seat.matrixWorld).setY(0);
  for(let i=0;i<index.count;i+=3){
    const tri=new T.Triangle(point(a,i),point(b,i+1),point(c,i+2));
    if(tri.getArea()<1e-15)continue;
    for(const centre of centres){
      const gap=tri.closestPointToPoint(centre,nearest).distanceTo(centre)-sinkRadius;
      minSeat=Math.min(minSeat,gap);
    }
  }
}
assert.ok(minSeat>.0004);

// Require six different planar wrench faces, a proud cap, a washer and
// a bearing surface in the casting immediately underneath every bolt.
const flat=all('Web boss').concat(all('Rolled plate flange'),all('Treble bolt pad'));
for(const bolt of bolts){
  const {normal}=bolt.geometry.attributes;
  const faces=new Set();
  for(let i=0;i<normal.count;i++)if(Math.abs(normal.getY(i))<1e-5)
    faces.add([normal.getX(i),normal.getZ(i)].join('/'));
  assert.equal(faces.size,6);
  const top=bolt.localToWorld(new T.Vector3(.001,.012,.002));
  const y=bolt.localToWorld(new T.Vector3()).y;
  near(down(top,[bolt]).point.y,y+.0086*bolt.scale.y);
  near(down(top,flat).point.y,y);
  const washer=all('Bolt washer').find(o=>o.position.equals(bolt.position));
  assert.ok(washer);
}
for(const [x,z,r] of apertures){
  const cast=[plate.getObjectByName('Plate base'),...all('Rolled aperture')];
  const probe=d=>down(plate.localToWorld(new T.Vector3(x+d,.9,z)),cast);
  assert.equal(probe(0),undefined);
  assert.equal(probe(r-.005),undefined);
  assert.equal(probe(r).object.name,'Rolled aperture');
  assert.ok(probe(r).point.y>probe(r+.012).point.y);
  assert.ok(probe(r+.012).point.y>probe(r+.028).point.y);
}

// Match the actual surface vertices on the same grid as the packer.
const key=p=>[p.x,p.y,p.z].map(n=>Math.round(n*1e5)).join('/');
const points=o=>{
  const v=new T.Vector3(),p=o.geometry.attributes.position;
  return Array.from({length:p.count},(_,i)=>key(v.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld)));
};
// Weld the two drilled faces to their continuous perimeter on the
// packing grid. Every open edge should be one of the actual steel
// recess or socket lips. Count edges in opposite directions together.
const casting=plate.getObjectByName('Wrestplank casting'),open=new Set();
for(const o of [casting,...beds]){
  const p=points(o),index=o.geometry.index;
  for(let i=0;i<index.count;i+=3)for(let j=0;j<3;j++){
    const a=p[index.getX(i+j)],b=p[index.getX(i+(j+1)%3)];
    assert.notEqual(a,b,o.name+' collapses after packing');
    if(open.delete(b+' '+a))continue;
    assert(!open.has(a+' '+b),'Folded edge on '+o.name);
    open.add(a+' '+b);
  }
}
const mouthEdges=open.size;
assert.equal(mouthEdges,243*20+34*32);
const mouths=plate.children.filter(o=>o.name.startsWith('Pin recess ')||
  o.name==='Screw socket'&&o.scale.y===1);
assert.equal(mouths.length,243+34);
for(const o of mouths){
  const p=points(o),{index,attributes:{position}}=o.geometry;
  const top=position.getY(0);
  for(let i=0;i<index.count;i+=3)for(let j=0;j<3;j++){
    const a=index.getX(i+j),b=index.getX(i+(j+1)%3);
    if(position.getY(a)===top&&position.getY(b)===top)
      assert(open.delete(p[b]+' '+p[a]),'Gap at '+o.name+' '+p[a]);
  }
}
assert.equal(open.size,0,'Unexpected open seam between beds');

// Both mouths of a corner must join their neighbouring rib sections.
const ribs=new Set(plate.children.filter(o=>o.name.endsWith(' rib')).flatMap(points));
const corners=plate.children.filter(o=>o.name.endsWith(' fillet'));
assert.equal(corners.length,26);
for(const corner of corners){
  const shared=new Set(points(corner).filter(p=>ribs.has(p)));
  assert.equal(shared.size,32,corner.name+' does not meet both rib sections');
}

// Compare source coordinates after the case transform to the same
// 10 µm grid the browser decodes. Verify the finished metalwork too.
const report={beds:beds.length,mouthEdges,pins:pins.length,screws:screws.length,
  fillets:corners.length,pivots:pivots.length,bolts:bolts.length,openings:apertures.length,minLandMm:minLand*1000,minSeatMm:minSeat*1000};
if(!process.argv.includes('--source')){
  const saved=globalThis.fetch;
  let packed;
  try{
    globalThis.fetch=async path=>new Response(readFileSync(new URL('../assets/'+path,import.meta.url)));
    packed=await unpack(()=>{});
  }finally{globalThis.fetch=saved}
  const grid=new Set(),v=new T.Vector3();
  for(const name of ['wrest-left','wrest-right','cast','bridge','tail']){
    const p=packed.geometries[name].attributes.position;
    for(let i=0;i<p.count;i++)grid.add(key(v.fromBufferAttribute(p,i)));
  }
  const checked=new Set();
  for(const o of plate.children){
    if(!o.isMesh||!(o.material.userData?.kind==='harp'||o.name.startsWith('Pin recess ')||
      /^(Screw socket|Pivot screw|Bell nut crown|Bolt washer|Hex plate bolt|Countersunk plate screw)$/.test(o.name)))continue;
    const {index,attributes:{position}}=o.geometry;
    for(let j=0;j<(index?.count??position.count);j++){
      const i=index?index.getX(j):j;
      const k=key(v.fromBufferAttribute(position,i).applyMatrix4(o.matrixWorld));
      assert.ok(grid.has(k),o.name+' missing from packed geometry at '+k);
      checked.add(k);
    }
  }
  report.packedPositions=checked.size;
}
console.log('Casting geometry passed',report);
