// Look through the actual casting. No strings, felt, bolts, action,
// or timber may help seal a gap. Check a second view
// near the bass break in bass-web.mjs. This plan cannot detect
// two disjoint layers passing one above the other.
import assert from 'node:assert/strict';
import * as T from 'three';
import {buildPiano} from '../src/instrument/piano.mjs';

const piano=buildPiano();
piano.updateMatrixWorld(true);
const plate=piano.getObjectByName('Scale and plate');
const parts=plate.children.filter(o=>o.isMesh&&o.material?.userData.kind==='harp');
const scale=2,dx=200,dz=-720,W=2500*scale,H=1440*scale;
const map=new Uint8Array(W*H);
const at=(x,z)=>Math.floor((x-dx)*scale)+W*Math.floor((z-dz)*scale);

// Fill triangles at submillimetre centres, offset from grid-aligned
// edges. A scan line of the folded plate may cover a pixel many times.
function project(o){
  const {attributes:{position:p},index}=o.geometry;
  const points=Array.from({length:p.count},(_,i)=>{
    const v=new T.Vector3().fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld);
    return [(v.x*1000-dx)*scale-.4291,(v.z*1000-dz)*scale-.3713];
  });
  const v=i=>points[index?index.getX(i):i];
  for(let i=0;i<(index?.count??p.count);i+=3){
    const [x,z]=v(i),[a,b]=v(i+1),[u,w]=v(i+2);
    const det=(a-x)*(w-z)-(u-x)*(b-z);
    if(Math.abs(det)<1e-10)continue;
    const ax=(w-z)/det,az=(x-u)/det,bx=(z-b)/det,bz=(a-x)/det;
    const l=Math.ceil(Math.min(x,a,u)),r=Math.floor(Math.max(x,a,u));
    const lo=Math.ceil(Math.min(z,b,w)),hi=Math.floor(Math.max(z,b,w));
    assert.ok(l>0&&r<W-1&&lo>0&&hi<H-1,'Plate outside test area');
    for(let j=lo;j<=hi;j++)for(let k=l;k<=r;k++){
      const s=(k-x)*ax+(j-z)*az,t=(k-x)*bx+(j-z)*bz;
      if(s>=0&&t>=0&&s+t<=1)map[j*W+k]=1;
    }
  }
}
for(const o of parts)project(o);

// Iron requires an edge contact. The complementary space may join
// across a corner, so the tips of tapering openings remain connected.
const queue=new Uint32Array(W*H);
function fill(start,mark){
  const initial=map[start];
  let count=0;
  const push=i=>{
    if(map[i]===initial){map[i]=mark;queue[count++]=i}
  };
  push(start);
  for(let i=0;i<count;i++){
    const q=queue[i],x=q%W;
    push(q-W);push(q+W);
    if(x>0){push(q-1);if(!initial){push(q-1-W);push(q-1+W)}}
    if(x<W-1){push(q+1);if(!initial){push(q+1-W);push(q+1+W)}}
  }
  return count/(scale*scale);
}
const metal=fill(map.indexOf(1),2);
assert.equal(map.indexOf(1),-1,'Detached patch of iron');
fill(0,3); // exterior
// Independent probes in mm. Every window must have its own boundary.
// Wide ranges on area allow for local fillets and instrument variation.
const openings=[
  ['bass guides',423,-622,11000,14600],
  ['low tenor guides',465,-278,8200,10100],
  ['high tenor guides',514,-98,2200,3300],
  ['first capo',509,386,4500,6400],['last capo',512,438,5400,7300],
  ['bass',624,-510,193000,210000],['crossing',1366,-298,216000,240000],
  ['lower tenor',984,-101,126000,147000],['upper tenor',681,7,87000,100000],
  ['treble',669,253,54000,64000],['high treble',616,490,22000,29000],
  ['bridge cutout',1884,-147,64000,83000],['tail arch',2186,-507,15200,19500],
  ['tail eye',2429,-503,7100,8800],
  ...[[953,353],[1075,241],[1348,101],[1555,63],[1777,30],[2050,-2],[2243,-26],[2421,-96]]
    .map(([x,z])=>['round aperture '+x,x,z,2000,4700])
];
for(const [i,[name,x,z,lo,hi]] of openings.entries()){
  const j=at(x,z);
  assert.equal(map[j],0,'Missing or merged '+name);
  const area=fill(j,4+i);
  assert.ok(area>lo&&area<hi,name+' area '+area);
}
const hole=map.indexOf(0);
assert.equal(hole,-1,'Unaccounted opening near '+[dx+hole%W/scale,dz+Math.floor(hole/W)/scale]);
console.log('Plate plan passed',{parts:parts.length,pitchMm:1/scale,openings:openings.length,metalMm2:metal});
