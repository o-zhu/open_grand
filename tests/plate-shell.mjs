// Inspect the iron alone. The overlapping cast details are separate
// solids. Only the curved web network and the three parts of the pin
// field are assembled edge to edge. Also test the actual index stream
// after Meshopt reorders it, not just the set of vertex positions.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {buildPiano} from '../src/instrument/piano.mjs';
import {unpack} from '../src/instrument/model.mjs';

const piano=buildPiano();
piano.updateMatrixWorld(true);
const plate=piano.getObjectByName('Scale and plate');
const parts=plate.children.filter(o=>o.isMesh&&o.material.userData?.kind==='harp');
const beds=parts.filter(o=>['Wrestplank casting','Raised bass bed','Main pin bed'].includes(o.name));
const ribs=parts.filter(o=>!o.userData.cove&&/ (rib|fillet|joint)$/.test(o.name)&&
  !['Treble return rib','Diagonal rib'].includes(o.name));
const single=parts.filter(o=>!beds.includes(o)&&!ribs.includes(o));
assert.equal(beds.length,3);assert.equal(ribs.length,52);
// Sample the actual longitudinal silhouette too. A steep ramp can
// have perfectly matched normals and still finish in a sharp elbow.
// Each swept ring has 16 points per side and a copy of its first
// point. The extra rows on the end caps end in a centre fan instead.
function ribCrowns(grid){
  const bars=ribs.filter(o=>o.name.endsWith(' rib'));
  assert.equal(bars.length,18);
  let peak=0,steps=0;
  for(const o of bars){
    const {position}=o.geometry.attributes;
    assert.equal(position.count%33,0,o.name);
    const point=i=>{
      const p=new T.Vector3().fromBufferAttribute(position,i).applyMatrix4(o.matrixWorld);
      return grid?p.multiplyScalar(1e5).round():p;
    };
    let last,forward;
    for(let i=0;i<position.count;i+=33){
      const a=point(i);
      if(!a.equals(point(i+32)))break;
      const centre=a.add(point(i+31)).multiplyScalar(.5);
      if(last){
        const direction=centre.clone().sub(last);
        assert.ok(direction.lengthSq()>0,o.name+' repeated crown station');
        if(forward){
          const turn=forward.angleTo(direction)*180/Math.PI;
          assert.ok(turn<(grid?10:8),o.name+' abrupt crown bend '+turn+'° at ring '+(i/33-1));
          peak=Math.max(peak,turn);
          steps++;
        }
        forward=direction;
      }
      last=centre;
    }
    assert.ok(forward,o.name+' missing crown');
  }
  return {bars:bars.length,steps,peakDegrees:+peak.toFixed(2)};
}
const lookup=new Map(),pending=new Map();
const id=p=>{
  const k=p.toArray().join('/');
  if(!lookup.has(k))lookup.set(k,lookup.size);
  return lookup.get(k);
};
// A cyclic shift of a triangle is immaterial, reversing it is not.
function triangle(a,b,c){
  return a<b&&a<c?[a,b,c].join():b<c?[b,c,a].join():[c,a,b].join();
}
function verify(solids,grid,chi,mouths={}){
  const edges=new Set(),seen=new Set();
  let faces=0,volume6=0,origin;
  const arm=new T.Vector3();
  for(const o of solids){
    const {index,attributes:{position,normal}}=o.geometry;
    const basis=new T.Matrix3().getNormalMatrix(o.matrixWorld);
    const points=[],normals=[],keys=[];
    for(let i=0;i<position.count;i++){
      const v=new T.Vector3().fromBufferAttribute(position,i).applyMatrix4(o.matrixWorld);
      if(grid)v.multiplyScalar(1e5).round();
      else v.set(Math.fround(v.x),Math.fround(v.y),Math.fround(v.z));
      points.push(v);normals.push(new T.Vector3().fromBufferAttribute(normal,i).applyMatrix3(basis));
      const k=id(v);keys.push(k);seen.add(k);
    }
    for(let i=0;i<(index?.count??position.count);i+=3){
      const ids=[0,1,2].map(k=>index?index.getX(i+k):i+k);
      const [a,b,c]=ids.map(k=>points[k]);
      const face=b.clone().sub(a).cross(c.clone().sub(a));
      origin??=a;
      volume6+=arm.subVectors(a,origin).dot(face);
      for(const [j,k] of ids.entries()){
        assert.ok(face.dot(normals[k])>0,o.name+' folded or collapsed triangle '+i/3);
        const edge=keys[k]+' '+keys[ids[(j+1)%3]];
        assert.ok(!edges.has(edge),o.name+' repeated edge');
        edges.add(edge);
      }
      if(grid){
        const key=triangle(...ids.map(k=>keys[k]));
        pending.set(key,(pending.get(key)??0)+1);
      }
      faces++;
    }
  }
  // A sweep and all its normals can agree while the whole solid is
  // turned inside out. Only use the volume test on closed assemblies.
  if(!Object.keys(mouths).length)assert.ok(volume6>0,solids[0].name+' faces inward');
  const next=new Map();
  for(const edge of edges){
    const [a,b]=edge.split(' ');
    if(edges.has(b+' '+a))continue;
    assert.ok(!next.has(a),'Branched rim at '+a);
    next.set(a,b);
  }
  assert.equal(seen.size-(edges.size+next.size)/2+faces,chi,solids[0].name);
  const loops={};
  for(const start of next.keys()){
    let p=start,count=0;
    do{
      const q=next.get(p);
      assert.ok(next.delete(p),'Broken rim at '+p);
      p=q;
      count++;
    }while(p!==start);
    loops[count]=(loops[count]??0)+1;
  }
  assert.deepEqual(loops,mouths,solids[0].name+' boundary');
  return faces;
}
for(const grid of [false,true]){
  lookup.clear();
  console.log(grid?'Packed crown turns':'Source crown turns',ribCrowns(grid));
  const web=verify(ribs,grid,0);
  // The only open loops lead to the 243 tuning pins and 34 screws.
  // casting.mjs checks the separate recesses against these edges.
  const front=verify(beds,grid,2-277,{20:243,32:34});
  let total=web+front;
  for(const o of single){
    const holes=o.name==='Plate base'?10:o.userData.cove?.loop||['Rolled aperture','Plate bolt landing','Tail vault'].includes(o.name)?1:0;
    total+=verify([o],grid,2-2*holes);
  }
  console.log(grid?'10 µm grid':'Float32',{parts:parts.length,web,front,total});
}

if(process.argv.includes('--packed')){
  const saved=globalThis.fetch;
  let pack;
  try{
    globalThis.fetch=async path=>new Response(readFileSync(new URL('../assets/'+path,import.meta.url)));
    pack=await unpack(()=>{});
  }finally{globalThis.fetch=saved}
  let faces=0;
  const v=new T.Vector3();
  for(const name of ['wrest-left','wrest-right','cast','bridge','tail']){
    const {attributes:{position,normal},index}=pack.geometries[name];
    const keys=new Int32Array(position.count);
    for(let k=0;k<position.count;k++)
      keys[k]=lookup.get(v.fromBufferAttribute(position,k).multiplyScalar(1e5).round().toArray().join('/'))??-1;
    for(let i=0;i<index.count;i+=3){
      const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
      if(keys[a]<0||keys[b]<0||keys[c]<0)continue;
      const key=triangle(keys[a],keys[b],keys[c]);
      if(!pending.has(key))continue;
      const n=pending.get(key);
      if(n===1)pending.delete(key);else pending.set(key,n-1);
      const pts=[a,b,c].map(j=>new T.Vector3().fromBufferAttribute(position,j));
      const face=pts[1].sub(pts[0]).cross(pts[2].sub(pts[0])).normalize();
      for(const j of [a,b,c])assert.ok(face.dot(v.fromBufferAttribute(normal,j))>0,'Decoded normal on '+name+' face '+i/3);
      faces++;
    }
  }
  assert.equal(pending.size,0,'Missing oriented triangles in packed cast iron');
  console.log('Verified oriented faces in the browser model',faces);
}
