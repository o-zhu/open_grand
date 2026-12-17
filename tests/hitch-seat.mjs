// Plate-local millimetres. The shelf casting may overlap the web below
// it, but a ledge projecting out into the bridge window is a defect.
import assert from 'node:assert/strict';
import * as T from 'three';
import {buildPiano} from '../src/instrument/piano.mjs';

const plate=buildPiano().getObjectByName('Scale and plate');
plate.position.y=0;
plate.updateMatrixWorld(true);
const part=name=>plate.getObjectByName(name);
const beds=[21,45,74,92].map(key=>part('Hitch bed '+key));
const base=part('Plate base'),flange=part('Rolled plate flange');
const spine=plate.children.filter(o=>o.name==='Spine rib').at(-1);
const vec=(attr,i)=>new T.Vector3().fromBufferAttribute(attr,i);
const ray=new T.Raycaster();
function cut(o,x,y,z,axis='y'){
  const d=new T.Vector3();
  d[axis]=1;
  ray.set(new T.Vector3(x,y,z).multiplyScalar(.001),d);
  return ray.intersectObject(o,false).map(h=>h.point[axis]*1000);
}
const top=(o,x,z)=>cut(o,x,780,z).at(-1);
const overlap=(a,b)=>Math.min(a.at(-1),b.at(-1))-Math.max(a[0],b[0]);

// On the packing grid every directed edge must have a single reverse.
// Walk the perimeter of each sole and test the iron beneath it.
let supports=0,minDepth=Infinity,faces=0;
for(const o of beds){
  const {index,attributes:{position,normal}}=o.geometry;
  const pts=Array.from({length:position.count},(_,i)=>vec(position,i).multiplyScalar(1e5).round());
  const keys=pts.map(p=>p.toArray().join(','));
  const edges=new Set(),sole=new Map();
  const low=Math.min(...pts.map(p=>p.y));
  for(let i=0;i<index.count;i+=3){
    const ids=[0,1,2].map(j=>index.getX(i+j));
    const [a,b,c]=ids.map(k=>pts[k]);
    const n=b.clone().sub(a).cross(c.clone().sub(a));
    const bottom=ids.every(k=>pts[k].y===low);
    for(const [j,k] of ids.entries()){
      assert.ok(n.dot(vec(normal,k))>0,o.name+' folded face '+i);
      const q=ids[(j+1)%3],edge=keys[k]+'/'+keys[q],reverse=keys[q]+'/'+keys[k];
      assert.ok(!edges.has(edge),o.name+' duplicate edge');
      edges.add(edge);
      if(bottom&&!sole.delete(reverse))sole.set(edge,[pts[k],pts[q]]);
    }
    faces++;
  }
  for(const edge of edges)assert.ok(edges.has(edge.split('/').reverse().join('/')),o.name+' open');
  assert.ok(sole.size>10);
  for(const [a,b] of sole.values())for(const t of [0,.25,.5,.75]){
    const {x,y,z}=a.clone().lerp(b,t).multiplyScalar(.01);
    const depth=[base,flange].map(s=>overlap(cut(s,x,780,z),[y,y+11])).filter(Number.isFinite);
    const grip=Math.max(...depth);
    assert.ok(grip>3.5,o.name+' lacks support at '+[x,z]);
    minDepth=Math.min(minDepth,grip);
    supports++;
  }
}

// A centre ray alone misses pins whose outer sides break through the
// bevel. Probe a ring of extra stock around the full diameter.
let worstDrop=0,pegs=0;
for(const p of plate.children.filter(o=>o.userData.peg)){
  const key=p.userData.peg.midi;
  if(key>=41&&key<45)continue; // Six returns seat directly in the base.
  const bed=beds[key<41?0:key<74?1:key<92?2:3];
  const {x,z}=p.position.clone().multiplyScalar(1000);
  const h=top(bed,x,z),r=p.geometry.parameters.radiusBottom*1000+1.5;
  const gap=part('Eye '+p.name.slice(6)).position.y*1000-h;
  const expected=key<41?4.16:key<57?3.95:4.77;
  assert.ok(Math.abs(gap-expected)<.06,p.name+' seat height '+gap);
  for(let j=0;j<24;j++){
    const a=Math.PI*j/12;
    const drop=h-top(bed,x+r*Math.cos(a),z+r*Math.sin(a));
    assert.ok(drop<.36,p.name+' at edge '+drop);
    worstDrop=Math.max(worstDrop,drop);
  }
  pegs++;
}
assert.equal(pegs,136);

// Probe the pin side of each cloth strip at each wire. Also follow
// both edges of the stepped rails through all 52 duplex sections.
let cloth=0,bars=0;
for(const [i,key] of [1,25].entries()){
  const strip=part('Hitch cloth '+key);
  for(let j=1;j<strip.userData.sections-1;j++){
    const {x,y,z}=vec(strip.geometry.attributes.position,j*8+4).multiplyScalar(1000);
    const grip=top(beds[i],x,z)-y;
    assert.ok(grip>0&&grip<.6,strip.name+' at wire '+j);
    cloth++;
  }
}
for(const [i,key] of [57,74,92].entries()){
  const rail=part('Duplex rail '+key);
  for(let j=0;j<rail.userData.sections;j++)for(const k of [4,5]){
    const {x,y,z}=vec(rail.geometry.attributes.position,j*8+k).multiplyScalar(1000);
    assert.ok(top(beds[i+1],x,z)>y+7,rail.name+' unseated '+j);
    bars++;
  }
}
assert.equal(cloth,75);
assert.equal(bars,208);

// Check the free return in plan, then trace the opposite end where
// it meets the side of the rib. The rib does not reach the field
// along its entire length, so check the upper portion of the joint.
const tip=z=>cut(beds[0],1850,851.27,z,'x')[0];
for(const z of [-86,-55])assert.ok(tip(z)-tip(-70)>4);
assert.ok(tip(-70)>1895&&tip(-70)<1908);
let minJoin=Infinity;
for(let x=2473.37;x<2577;x+=2){
  const span=o=>cut(o,x,865.51,-540,'z');
  minJoin=Math.min(minJoin,overlap(span(beds[0]),span(spine)));
}
assert.ok(minJoin>3);
for(let x=644.37;x<704;x+=2){
  const span=o=>cut(o,x,833.53,410,'z');
  assert.ok(overlap(span(beds[3]),span(flange))>3,'C8 flange '+x);
}
for(const [i,z,start] of [[1,147,922],[2,435,740]]){
  for(let x=start+.37;x<start+58;x+=2){
    const change=top(beds[i],x,z-.005)-top(beds[i+1],x,z+.005);
    assert.ok(Math.abs(change)<.01,'Step under rib at '+[x,z]);
  }
}
const mm=x=>+x.toFixed(3);
console.log('Hitch seats passed',{faces,supports,minDepth:mm(minDepth),pegs,
  worstDrop:mm(worstDrop),cloth,bars,minJoin:mm(minJoin)});
