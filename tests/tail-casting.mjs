// Probe the rear web in plate coordinates, in millimetres. These tests
// check the intersections of separate cast solids in the assembled model.
import assert from 'node:assert/strict';
import * as T from 'three';
import {buildPiano} from '../src/instrument/piano.mjs';
import {noseBores} from '../src/instrument/piano/plate-bores.mjs';

const plate=buildPiano().getObjectByName('Scale and plate');
plate.position.y=0;
plate.updateMatrixWorld(true);
const all=name=>plate.children.filter(o=>o.name===name);
const boss=all('Web boss').find(o=>o.position.x===noseBores[0].x&&o.position.z===noseBores[0].z);
const wall=all('Tail end wall')[0],roof=all('Tail vault')[0],base=all('Plate base')[0];
const ray=new T.Raycaster();
function cut(o,x,y,z,axis){
  const direction=new T.Vector3();
  direction[axis]=1;
  ray.set(new T.Vector3(x,y,z).multiplyScalar(.001),direction);
  const hits=ray.intersectObject(o,false).map(h=>h.point[axis]*1000);
  assert.equal(hits.length,2,o.name+' missing or doubled at '+[x,y,z]);
  return hits;
}
function overlap(a,b){
  return Math.min(a[1],b[1])-Math.max(a[0],b[0]);
}

// Both cheeks must continue down to the crossing. A short mounting
// flange with an unsupported lip still passes a top-down bolt test.
const {x,z}=noseBores[0];
for(let y=878.2;y<923;y++){
  const [lo,hi]=cut(boss,x*1000+.13,y,-600,'z');
  for(const r of [z*1000-lo,hi-z*1000])assert.ok(r>14&&r<19,'Crossing eye radius '+r);
}

// A bolt boss perched over a web that is too narrow leaves tiny
// triangular ends in the highlight. Require an unbroken flat all
// around the roll and keep its shank completely inside the cheeks.
const crossing=[...all('Spine crossing joint'),...all('Spine crossing fillet')];
const down=new T.Vector3(0,-1,0);
for(let i=0;i<128;i++){
  const t=(i+.23)*Math.PI/64;
  ray.set(new T.Vector3(x+.01723*Math.cos(t),.935,z+.01723*Math.sin(t)),down);
  const [hit]=ray.intersectObjects(crossing,false);
  assert.ok(hit&&Math.abs(hit.point.y-.922)<1e-6&&hit.face.normal.y>.999,'Broken nose bolt seat '+i);
}
const points=boss.geometry.attributes.position;
let buried=0;
for(let i=0;i<points.count;i++){
  const p=new T.Vector3().fromBufferAttribute(points,i).applyMatrix4(boss.matrixWorld);
  if(p.y>=.922)continue;
  ray.set(p,down);
  const [exit]=ray.intersectObjects(crossing,false);
  assert.ok(exit&&exit.face.normal.y<0&&exit.distance>.000035,'Exposed shank at '+p.toArray());
  buried++;
}
assert.ok(buried>100);

// Follow both ribs from below the top of the plate to inside the
// vault. No line of sight may remain around either end of the wall.
let minWidth=Infinity,sections=0;
for(const [rib,start] of [['Bass rib',2504],['Spine rib',2580]]){
  const bar=all(rib).at(-1);
  for(let x=start+.17;x<start+16;x++)for(let y=831.13;y<857;y++){
    const span=o=>cut(o,x,y,-750,'z');
    const width=overlap(span(bar),span(wall));
    assert.ok(width>3,rib+' misses the wall at '+[x,y]);
    minWidth=Math.min(minWidth,width);
    sections++;
  }
}

// Across the arch, sample vertical posts in the middle of the wall.
// Check that every post beds into the flat plate and into the vault.
let minFoot=Infinity,minTop=Infinity,posts=0;
for(let z=-627.33;z<-405;z+=3){
  const [a,b]=cut(wall,2400,844.11,z,'x');
  const post=o=>cut(o,(a+b)/2,785,z,'y');
  const span=post(wall);
  minFoot=Math.min(minFoot,overlap(span,post(base)));
  minTop=Math.min(minTop,overlap(span,post(roof)));
  posts++;
}
assert.ok(minFoot>1&&minTop>1);
// The end fans must be buried, including their outer corners. A hit
// on the centre line alone misses an exposed flat above the flange.
const seats=plate.children.filter(o=>/^(Rolled plate flange|Plate base|Rolled aperture|Treble bolt pad|Hitch bed)/.test(o.name))
  .map(o=>({o,box:new T.Box3().setFromObject(o,true)}));
const direction=new T.Vector3(-.6014,1,.17384).normalize();
function inside({o,box},p){
  if(!box.containsPoint(p))return false;
  ray.set(p,direction);
  const [exit]=ray.intersectObject(o,false);
  return exit&&exit.face.normal.clone().transformDirection(o.matrixWorld).dot(direction)>0;
}
let ends=0;
for(const name of ['Bass','Spine','Tenor','Treble','High']){
  const rib=all(name+' rib').at(-1);
  const {index,attributes:{position}}=rib.geometry;
  const point=i=>new T.Vector3().fromBufferAttribute(position,index.getX(i)).applyMatrix4(rib.matrixWorld);
  const center=position.count-1;
  let faces=0;
  for(let i=index.count-3;i>=0&&index.getX(i)===center;i-=3){
    faces++;
    const a=point(i),b=point(i+1),c=point(i+2);
    for(let u=0;u<=4;u++)for(let v=0;v+u<=4;v++){
      const p=a.clone().multiplyScalar((4-u-v)/4).addScaledVector(b,u/4).addScaledVector(c,v/4);
      assert.ok(seats.some(seat=>inside(seat,p)),rib.name+' exposed at '+p.toArray());
      ends++;
    }
  }
  assert.ok(faces>=28,name+' end cap');
}
const mm=n=>+n.toFixed(3);
console.log('Tail casting passed',{sections,minWidth:mm(minWidth),posts,buried,minFoot:mm(minFoot),minTop:mm(minTop),ends});
