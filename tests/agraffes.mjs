// Contact on the brass eye should be local to the bearing. Test smooth
// round wire on both tangents against the actual triangles of each eye.
import assert from 'node:assert/strict';
import * as T from 'three';
import {tensionField} from '../src/instrument/piano/strings.mjs';
import {course} from '../src/instrument/piano/scale.mjs';

const plate=new T.Group();
tensionField(plate);
plate.updateMatrixWorld();
const eyes=plate.children.filter(o=>o.userData.agraffe);
const vertices=o=>Array.from({length:o.geometry.attributes.position.count},(_,k)=>
  new T.Vector3().fromBufferAttribute(o.geometry.attributes.position,k).applyMatrix4(o.matrixWorld));
const a=new T.Vector3(),b=new T.Vector3(),d=new T.Vector3(),e=new T.Vector3();
const out=new T.Vector3(),zero=new T.Vector3();
const triangle=new T.Triangle();
const project=(v,axis)=>v.addScaledVector(axis,-v.dot(axis));
// Crop the mesh at a specified distance along x, then orthographically
// project onto the plane normal to the wire. The origin is the axis.
function gap(vertices,indices,base,axis,side,cut,r){
  let min=Infinity;
  const h=v=>(v.x-base.x)*side-cut;
  for(let k=0;k<indices.length;k+=3){
    const p=vertices[indices[k]],q=vertices[indices[k+1]],s=vertices[indices[k+2]];
    if(h(p)<0&&h(q)<0&&h(s)<0)continue;
    let n=0;
    const v=[a,b,d,e];
    for(const [u,w] of [[p,q],[q,s],[s,p]]){
      const j=h(u),l=h(w);
      if(j>=0)v[n++].copy(u);
      if((j>0&&l<0)||(j<0&&l>0))v[n++].lerpVectors(u,w,j/(j-l));
    }
    for(let j=0;j<n;j++)project(v[j].sub(base),axis);
    for(let j=2;j<n;j++){
      triangle.set(a,v[j-1],v[j]).closestPointToPoint(zero,out);
      min=Math.min(min,out.length());
    }
  }
  return (min-r)*1e6;
}
// A blocked or open bore can slip past a clearance check. Count
// the tunnels after welding the crown and side seams at pack precision.
function holes(points,index){
  const ids=new Map(),edges=new Map();
  const tags=points.map(p=>{
    const id=p.toArray().join('/');
    if(!ids.has(id))ids.set(id,ids.size);
    return ids.get(id);
  });
  for(let k=0;k<index.length;k+=3)for(let a=0;a<3;a++){
    const u=tags[index[k+a]],v=tags[index[k+(a+1)%3]];
    assert.notEqual(u,v);
    const edge=Math.min(u,v)*tags.length+Math.max(u,v),d=u>v?1:-1;
    if(edges.has(edge)){
      assert.equal(edges.get(edge),-d,'Fold at brass rim');
      edges.set(edge,0);
    }else edges.set(edge,d);
  }
  assert.ok([...edges.values()].every(x=>x===0),'Open brass shell');
  return 1-(ids.size-edges.size+index.length/3)/2;
}
for(const packed of [false,true]){
  let worst=Infinity,lightest=-Infinity,outer=Infinity,bad=0,count=0;
  for(const eye of eyes){
    const {midi}=eye.userData.agraffe,c=course(midi-21);
    const points=vertices(eye),index=eye.geometry.index.array;
    if(packed){
      for(const p of points)p.multiplyScalar(1e5).round().multiplyScalar(1e-5);
      assert.equal(holes(points,index),c.count,'Drilled eyes on MIDI '+midi);
    }
    for(let j=0;j<c.count;j++){
      const id=midi+'/'+j;
      const lead=vertices(plate.getObjectByName('Lead '+id));
      const toe=lead.slice(-12,-6).reduce((p,v)=>p.add(v),new T.Vector3()).divideScalar(6);
      const u=j-(c.count-1)*.5;
      const start=new T.Vector3(c.x,c.y,c.z+u*c.pitch);
      const end=new T.Vector3(...c.end);
      end.z+=u*c.spread;
      for(const [side,target] of [[-1,toe],[1,end]]){
        const axis=target.clone().sub(start).normalize();
        const seat=gap(points,index,start,axis,side,0,c.radius);
        const free=gap(points,index,start,axis,side,.00035,c.radius);
        worst=Math.min(worst,seat);lightest=Math.max(lightest,seat);
        outer=Math.min(free,outer);count++;
        if(seat< -35||seat>0||!(free>12))bad++;
      }
    }
  }
  console.log({packed,eyes:eyes.length,count,bad,minSeatUm:worst,maxSeatUm:lightest,outerGapUm:outer});
  assert.equal(eyes.length,53);
  assert.equal(count,276);
  assert.equal(bad,0);
}
