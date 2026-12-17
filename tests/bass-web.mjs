// Check the casting at both ends of the bass wires, independently of its loft table.
// All dimensions below are in mm, referred to the local plate frame.
import assert from 'node:assert/strict';
import * as T from 'three';
import {buildPiano} from '../src/instrument/piano.mjs';
import {bellBore} from '../src/instrument/piano/plate-bores.mjs';

const piano=buildPiano();
piano.updateMatrixWorld(true);
const plate=piano.getObjectByName('Scale and plate');
const part=name=>plate.getObjectByName(name);
const arm=part('Bass web');
const bounds=o=>new T.Box3().setFromObject(o,true);
const mm=y=>(y-plate.position.y)*1000;
const inRange=(v,lo,hi)=>assert.ok(v>=lo&&v<=hi,v+' outside '+lo+' to '+hi);
const down=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
function trace(x,z,objects){
  down.ray.origin.set(x*.001,1,z*.001);
  return down.intersectObjects(objects,false).map(hit=>mm(hit.point.y));
}

// Every edge on the browser grid must have one partner facing the other
// way. This also catches folds and zero-width end caps at the two joints.
function solid(o){
  const {index,attributes:{position,normal}}=o.geometry;
  const v=[],keys=[];
  for(let i=0;i<position.count;i++){
    v.push(new T.Vector3().fromBufferAttribute(position,i).applyMatrix4(o.matrixWorld).multiplyScalar(1e5).round());
    keys.push(v[i].toArray().join(','));
  }
  const edges=new Set();
  let volume=0;
  const basis=new T.Matrix3().getNormalMatrix(o.matrixWorld);
  for(let i=0;i<(index?.count??position.count);i+=3){
    const ids=[0,1,2].map(j=>index?index.getX(i+j):i+j);
    const [a,b,c]=ids.map(k=>v[k]);
    const n=b.clone().sub(a).cross(c.clone().sub(a));
    volume+=n.dot(a);
    for(const [j,k] of ids.entries()){
      assert.ok(n.dot(new T.Vector3().fromBufferAttribute(normal,k).applyMatrix3(basis))>0,o.name+' face');
      const p=keys[k],q=keys[ids[(j+1)%3]],edge=p+'/'+q;
      assert.ok(!edges.has(edge),o.name+' folded edge');
      if(!edges.delete(q+'/'+p))edges.add(edge);
    }
  }
  assert.equal(edges.size,0,o.name);
  assert.ok(volume>0,o.name);
}
const landing=plate.children.find(o=>o.name==='Web boss'&&o.position.x===bellBore.x);
for(const o of [arm,landing,part('Diagonal shoe'),part('Bell nut crown')])solid(o);

const beds=['Raised bass bed','Main pin bed','Wrestplank casting'].map(part);
const levels=beds.slice(0,2).map(o=>mm(bounds(o).max.y));
const floor=trace(340,-367,[arm])[0];
const steps=levels.map(y=>floor-y);
inRange(steps[0],1,5);inRange(steps[1],3,8);
// Check the entire clear strip between the two walls, including the
// continuous flat as it narrows towards the arch.
for(const x of [289,317,340,351,363,373,381])for(const z of [-383,-375,-367,-359,-350])
  inRange(trace(x,z,[arm])[0]-floor,-.001,.001);
const bolts=plate.children.filter(o=>o.name==='Hex plate bolt'&&o.position.x<.3&&
  o.position.z>-.48&&o.position.z<-.26).sort((a,b)=>a.position.z-b.position.z);
assert.equal(bolts.length,2);
const span=(bolts[1].position.z-bolts[0].position.z)*1000;
inRange(span,100,115);
for(const [i,o] of bolts.entries()){
  inRange(o.position.y*1000-levels[i],17,28);
  inRange(o.position.x*1000,252,275);
}

// On each section, walk in from both pin fields. Wherever the casting
// rises above the deck it has to reach through its surface. The previous
// web jumped over the bass land, exposing an open triangular notch.
let samples=0,overlap=Infinity;
const heights=[];
for(let x=263.37;x<408;x+=3){
  const top=[0,0];
  for(let z=-442.27;z<-309;z+=1){
    const ys=trace(x,z,[arm]);
    if(!ys.length)continue;
    const [h]=trace(x,z,beds);
    assert.ok(Number.isFinite(h),'No bed at '+[x,z]);
    if(ys[0]<h+.05)continue;
    const depth=h-ys.at(-1);
    assert.ok(depth>.12,'Opening under the rib at '+[x,z]);
    overlap=Math.min(overlap,depth);
    const k=Number(z>-365);
    top[k]=Math.max(top[k],ys[0]);
    samples++;
  }
  for(const [i,y] of top.entries()){
    if(x<332)inRange(y-levels[i],17,28);
    if(heights.length)inRange(y-heights.at(-1)[i],-.08,2);
  }
  heights.push(top);
}
assert.ok(samples>3100);
const rise=[0,1].map(i=>heights.at(-1)[i]-heights[0][i]);
for(const dy of rise)inRange(dy,16,33);
inRange(trace(479,-351,[arm])[0],895,915);

// The E2 guide sits *behind* those pin fields. At the far side of its
// ledge the fillet must still carry metal all the way up to the wall.
// Use different landmarks from the loft to catch a shortened return.
const ledge=part('Agraffe rail 1');
let throat=Infinity;
for(let i=0;i<80;i++){
  const x=428.3+.5*i;
  const [head,foot]=trace(x,-394.8,[ledge]);
  for(let j=0;j<13;j++){
    const ys=trace(x,-394.8+.9*j,[arm]);
    assert.ok(ys[0]>840.4&&ys.at(-1)<836.8,'Missing E2 return at '+[x,j]);
    if(j===0)throat=Math.min(throat,Math.min(head,ys[0])-Math.max(foot,ys.at(-1)));
  }
}
assert.ok(throat>8.7,'No solid joint with the E2 ledge');
assert.equal(trace(475,-424,[ledge,arm,...beds]).length,0,'Keep the throat open behind E2');

// Register the oblique close-up on the web and last brass guides. Remove
// wire, felt and hardware from the query. Only actual iron may occlude
// the pale hammer crown, even between two strings.
const view=new T.PerspectiveCamera(13.264737,1290/1232,.02,2);
view.position.set(.19110265,1.344913416,-.603658197);
view.lookAt(.394741,.872,-.3927158);
view.updateMatrixWorld();
const sight=new T.Raycaster();
let rays=0;
for(let y=242;y<=360;y+=4)for(let i=0;i<=48;i+=4){
  const x=233+Math.round((y-242)*.7)+i;
  sight.setFromCamera(new T.Vector2(x/645-1,1-y/616),view);
  assert.ok(sight.intersectObjects([ledge,arm,...beds],false).length,'Exposed action at '+[x,y]);
  rays++;
}

// Look straight through the swept opening behind the crossing. Behind
// the solid arch there is a second window. Its six pins must all emerge
// from one flat field, with sufficient metal on every side of each one.
const vault=part('Tail vault'),field=part('Plate base'),endWall=part('Tail end wall');
for(const o of [vault,field,endWall,part('Rolled plate flange'),part('Tail felt')])solid(o);
for(let x=1995;x<2227;x+=8)
  for(const z of [-505,-499,-493])assert.equal(trace(x,z,[vault,field]).length,0,'Blocked at '+[x,z]);
// The recess has a curved, oblique return on the bridge side.
for(const [x,z] of [[2200,-476],[2230,-493],[2250,-505],[2260,-512]]){
  assert.equal(trace(x,z,[vault]).length,0);
  inRange(trace(x+24,z,[vault])[0],870,881);
}
inRange(trace(2339,-511,[vault])[0],870,881);
assert.equal(trace(2420,-501,[vault,field]).length,0);
const pins=plate.children.filter(o=>o.userData.peg&&o.userData.peg.midi>=41&&o.userData.peg.midi<=44);
assert.equal(pins.length,6);
let grip=Infinity;
for(const pin of pins){
  const {x,z}=pin.position;
  const h=mm(bounds(pin).min.y);
  for(let j=0;j<16;j++){
    const a=Math.PI*j/8;
    const [face,back]=trace(x*1000+3.8*Math.cos(a),z*1000+3.8*Math.sin(a),[vault,field]);
    inRange(face,831.8,832);
    inRange(h-back,2.7,7);
    grip=Math.min(grip,face-h);
  }
}
assert.ok(grip>4);
// In the overhead view the same five wires show on both diagonals.
// Probe the actual cloth from the centre of the wire. The final run
// passes under every wire and dips below the fold at the eleventh.
const felt=part('Tail felt');
for(let j=0;j<12;j++){
  const wire=part('After '+(41+Math.floor(j/3))+'/'+(j%3));
  const length=wire.geometry.parameters.height;
  const [a,b]=[-.5,.5].map(k=>wire.localToWorld(new T.Vector3(0,k*length,0)));
  const probe=(x,sign,limit=.6)=>{
    const p=a.clone().lerp(b,(x*.001-a.x)/(b.x-a.x));
    const ray=new T.Raycaster(p,new T.Vector3(0,sign,0));
    const [hit]=ray.intersectObject(felt,false);
    assert.ok(hit,wire.name+' missing cloth at '+x);
    inRange(hit.distance*1000,.35,limit);
  };
  if(j>=2&&j<=10){
    probe(2436-3*(j-2),j%2?1:-1);
    probe(2457+2.8*(j-2),j%2?1:-1);
  }
  probe(2493,-1,j===10?2.5:.6);
}
const round=x=>+x.toFixed(3);
console.log('Bass web passed',{floorOverBeds:steps.map(round),bolts:round(span),
  ledgeOverlap:round(throat),rays,sections:heights.length,samples,minOverlap:round(overlap),rise:rise.map(round),tailPins:pins.length,minGrip:round(grip)});
