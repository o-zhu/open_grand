// Registration in the authored instrument. Pass --packed after the bake
// to also check the moving groups at the browser's 10 micrometre grid.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {buildPiano} from '../src/instrument/piano.mjs';
import {unpack} from '../src/instrument/model.mjs';
import {bellBore,noseBores,plateBores,rimBores} from '../src/instrument/piano/plate-bores.mjs';
import {course} from '../src/instrument/piano/scale.mjs';
import pinPlan from '../src/instrument/piano/pins.json' with {type:'json'};
import {glue} from '../src/instrument/piano/board-plan.mjs';
import {rimClearance} from '../src/instrument/piano/case-plan.mjs';
import {castJoins} from '../src/instrument/piano/coves.mjs';

const piano=buildPiano();
piano.updateMatrixWorld(true);
const plate=piano.getObjectByName('Scale and plate'),bell=piano.getObjectByName('Treble bell');
const all=name=>piano.getObjectsByProperty('name',name);
const one=name=>{const a=all(name);assert.equal(a.length,1,name);return a[0]};
const near=(a,b,tol=2e-7)=>assert.ok(Math.abs(a-b)<tol,`${a} outside ${b} ± ${tol}`);
const vertex=(o,i)=>new T.Vector3().fromBufferAttribute(o.geometry.attributes.position,i).applyMatrix4(o.matrixWorld);
const vertices=o=>Array.from({length:o.geometry.attributes.position.count},(_,i)=>vertex(o,i));
const box=o=>new T.Box3().setFromObject(o,true);
const down=(x,z,parts)=>new T.Raycaster(new T.Vector3(x,1,z),new T.Vector3(0,-1,0)).intersectObjects(parts,false);
const depth=p=>rimClearance(p.x,p.z);
const pins=plate.children.filter(o=>o.userData.pin),plies=all('Wrestplank ply');
const lift=plate.position.y;
assert.equal(pins.length,243);
assert.equal(plies.length,7);
near(box(plies[0]).min.y,lift+.7865);
for(const [i,ply] of plies.entries()){
  if(i)near(box(ply).min.y,box(plies[i-1]).max.y);
  near(box(ply).min.z,-.7075);near(box(ply).max.z,.7075);
}
// Sample the wood beneath the complete pin field. A central ray alone
// misses the edge of a shank overhanging a step on the rear flange.
const sole=one('Wrestplank casting'),bedFloor=box(sole).min.y;
const fields=[one('Main pin bed'),one('Raised bass bed')];
const [bed,bassBed]=fields.map(box);
near(bed.max.y,.863);
near(bed.max.y-bedFloor,.0065);
near(bassBed.max.y,.866);
near(bassBed.max.y-bedFloor,.0095);
near(bassBed.max.y,course(0).y+lift-.014);
const lands=[sole,...fields];
let grip=Infinity;
for(const pin of pins){
  const {x,z}=pin.position;
  // A second sheet below the bass pins used to occupy the last
  // millimetre of each recess when the bass field was lowered.
  const rim=pin.userData.pin.midi<41?bassBed:bed;
  near(pin.position.y+lift,rim.max.y);
  near(down(x,z,lands)[0]?.point.y,bedFloor);
  const depth=down(x,z,plies);
  grip=Math.min(grip,bedFloor-depth.at(-1).point.y);
  for(let j=0;j<8;j++){
    const t=j*Math.PI/4;
    const [surface]=down(x+.004*Math.cos(t),z+.004*Math.sin(t),[plies.at(-1)]);
    assert.ok(surface,pin.name);
    near(surface.point.y,bedFloor);
  }
}
near(grip,.0229);
assert.ok(box(one('Plate base')).min.x>.62,'Lower apron extends under the tuning field');
assert.equal(all('Short rib').length,4);
function seated(part,ledge,x,z){
  const spans=down(x,z,all(part));
  const y=down(x,z,all(ledge))[0]?.point.y;
  assert.ok(spans[0]?.point.y>y&&spans.at(-1).point.y<y,part+' at '+[x,z]);
}
for(const z of [-.687,.14,.416,.688])
  seated('Short rib',z<0?'Raised bass bed':'Main pin bed',.26,z);
for(const x of [.316,.345,.381,.403,.411])seated('Short rib','Raised bass bed',x,-.697);
// Follow the two rolled edges through the register break. Check
// the web and the return independently on both sides and mid-slope.
for(const [z,land] of [[-.398,fields[1]],[-.374,sole],[-.346,fields[0]]]){
  seated('Bass web',land.name,.275,z);
  seated('Wrestplank return',land.name,.247,z);
}
seated('Wrestplank return','Raised bass bed',.247,-.704);
seated('Wrestplank return','Main pin bed',.247,.702);
for(const x of [.493,.495,.497])seated('Tenor return rib','Agraffe rail 21',x,-.1154);

// The board floats free of the dowels and the bell bolt. Check each
// opening on the mesh itself and the seating plane on each side.
const panel=one('Sitka board'),posts=all('Plate support'),dowels=all('Plate dowel');
assert.equal(posts.length,14);
assert.equal(dowels.length,14);
for(const {x,z,r} of plateBores){
  assert.equal(down(x,z,[panel]).length,0);
  for(let j=0;j<8;j++){
    const a=j*Math.PI/4;
    const cut=d=>down(x+d*Math.cos(a),z+d*Math.sin(a),[panel]);
    assert.equal(cut(r-.0004).length,0);
    assert.ok(cut(r+.001).length);
  }
}
for(const [i,{x,z,r}] of rimBores.entries()){
  const peg=dowels[i],post=posts[i];
  const seat=one('Rolled plate flange');
  const bolt=all('Hex plate bolt').find(o=>o.position.x===x&&o.position.z===z);
  assert.ok(bolt);
  // Each washer bears on a flat of the continuous rim casting.
  for(let j=0;j<24;j++){
    const theta=(j+.23)*Math.PI/12;
    const land=down(x+.01072*Math.cos(theta),z+.01072*Math.sin(theta),[seat]);
    assert.equal(land.length,2);
    near(land[0].point.y,bolt.position.y+lift);
    assert.ok(land.at(-1).point.y<box(post).max.y);
  }
  near(peg.position.x,x);near(peg.position.z,z);
  near(post.position.x,x);near(post.position.z,z);
  near(box(peg).max.y,box(post).min.y);
  near(box(peg).min.y,glue-.013);near(box(peg).max.y,glue+.0115);
  assert.ok(vertices(peg).every(p=>Math.hypot(p.x-x,p.z-z)<r-.00055));
  const casting=down(x+.0015,z,[one('Plate base')]);
  assert.ok(casting.at(-1).point.y<box(post).max.y);
  assert.ok(casting[0].point.y>box(seat).min.y);
}

const landings=all('Plate bolt landing');
assert.equal(landings.length,2);
for(const {x,z} of [bellBore,noseBores[1]]){
  const casting=down(x+.009,z,[one('Plate base')]);
  near(casting[0].point.y-casting.at(-1).point.y,.011);
  near(casting.at(-1).point.y,.8519);
  near(down(x+.009,z,landings).at(-1).point.y,.8484);
}
const noses=all('Nose bolt'),noseSeats=all('Nose bolt seat'),shoulders=all('Nose bolt shoulder');
assert.equal(noses.length,2);
for(const [i,{x,z}] of noseBores.entries()){
  const stud=box(noses[i]),foot=box(noseSeats[i]),top=box(shoulders[i]);
  const b=all('Web boss').find(o=>o.position.x===x&&o.position.z===z);
  const seat=down(x+.009,z,i?landings:all('Spine crossing joint')).at(-1).point.y;
  near(stud.getCenter(new T.Vector3()).x,x);
  near(stud.getCenter(new T.Vector3()).z,z);
  near(top.max.y,seat);
  const beam=one('Soundboard brace '+(i?4:2));
  for(const u of [-.012,.012])for(const v of [-.003,.003])
    near(foot.min.y,down(x+u,z+v,[beam])[0]?.point.y);
  assert.ok(stud.min.y<foot.min.y&&stud.min.y>.652);
  assert.ok(stud.max.y>box(b).min.y&&stud.max.y<box(b).max.y);
}
const shell=one('Bell casting'),shoe=one('Bell shoe'),shanks=all('Bell mounting screw shank');
const screws=all('Bell rim screw'),lugs=all('Bell lug');
assert.equal(lugs.length,2);
for(const o of [shell,...lugs]){
  const rim=vertices(o).map(depth);
  assert.ok(Math.min(...rim)>.11097,o.name+' projects through the rim');
  assert.ok(rim.filter(d=>Math.abs(d-.111)<.00003).length>=30,o.name+' misses the wall');
}
near(box(shoe).max.y,.652);
const heel=vertices(shoe).filter(p=>Math.abs(p.y-.652)<1e-7).map(depth);
assert.ok(Math.min(...heel)>.045&&Math.min(...heel)<.052);
assert.ok(Math.max(...heel)>.11098&&Math.max(...heel)<.11102);
// The inner lining and the outside of the case have independent
// geometry. Check both flat lands, away from the edge rounding.
for(const x of [.203,.215,.223,.244])for(const z of [-.019,.019]){
  const ray=new T.Raycaster(bell.localToWorld(new T.Vector3(x,.56,z)),new T.Vector3(0,1,0));
  const stock=[one('Case'),...all('Laminated lining'),...all('Lining joint')];
  near(ray.intersectObject(shoe,false).at(-1)?.point.y,.652);
  near(ray.intersectObjects(stock,false)[0]?.point.y,.652);
}
assert.equal(shanks.length,3);assert.equal(screws.length,3);
for(const o of shanks){
  const end=vertices(o).filter(p=>p.y>.652);
  assert.ok(end.length>=16&&Math.max(...end.map(p=>p.y))>.662);
  assert.ok(end.every(p=>depth(p)>.045&&depth(p)<.111));
}
// Interrogate the slit on each inclined mounting, including the surrounding
// shoe and the shank in the test. Both cheeks must sit below the lip.
for(const screw of screws){
  const axis=new T.Vector3(0,-1,0).transformDirection(screw.matrixWorld);
  for(const z of [-.002,0,.002]){
    const p=screw.localToWorld(new T.Vector3(.0002,.003,z));
    const [hit]=new T.Raycaster(p,axis).intersectObjects([shoe,screw.parent],true);
    assert.equal(hit.object.name,z?'Bell rim screw':'Bell screw socket');
    near(hit.distance-.003,z?.000042:.00183);
  }
}
const bolt=one('Bell bolt'),sleeve=one('Bell sleeve');
const centre=box(bolt).getCenter(new T.Vector3());
near(centre.x,bellBore.x);near(centre.z,bellBore.z);
const lip=[];
for(const p of vertices(sleeve)){
  const radius=Math.hypot(p.x-bellBore.x,p.z-bellBore.z);
  if(radius>bellBore.r)lip.push(p.y);
  if(p.y>=glue)assert.ok(radius<bellBore.r-.001);
}
near(Math.max(...lip),glue-.0008);
assert.ok(box(sleeve).max.y>box(panel).max.y&&box(sleeve).max.y<box(landings[0]).min.y);
assert.equal(all('Bell bolt shoulder').length,0);
const boss=all('Web boss').find(o=>o.position.x===bellBore.x&&o.position.z===bellBore.z);
assert.ok(box(bolt).max.y>box(boss).min.y&&box(bolt).max.y<box(boss).max.y);

// Edge/triangle crossings in both directions on the authoring surfaces.
// Split on the longest axis to test the entire wire against the frame,
// including arcs in the lead, tapers and the edges of the windings.
const trees=new WeakMap();
function bounds(triangles){
  const box=new T.Box3();
  for(const t of triangles)box.union(t.box);
  if(triangles.length<=6)return {box,triangles};
  const size=box.getSize(new T.Vector3());
  const axis=['x','y','z'].sort((a,b)=>size[b]-size[a])[0];
  triangles.sort((a,b)=>a.centre[axis]-b.centre[axis]);
  const h=triangles.length>>1;
  return {box,children:[bounds(triangles.slice(0,h)),bounds(triangles.slice(h))]};
}
function triangles(o){
  const v=vertices(o),index=o.geometry.index,faces=[];
  const get=i=>v[index?index.getX(i):i];
  for(let i=0;i<(index?.count??v.length);i+=3){
    const tri=[get(i),get(i+1),get(i+2)],box=new T.Box3().setFromPoints(tri);
    faces.push({tri,box,face:i/3,centre:box.getCenter(new T.Vector3())});
  }
  return faces;
}
function tree(o){
  if(!trees.has(o))trees.set(o,bounds(triangles(o)));
  return trees.get(o);
}
const ray=new T.Ray(),p=new T.Vector3(),axis=new T.Vector3();
function cross(edges,[a,b,c]){
  for(let i=0;i<3;i++){
    const start=edges[i];
    axis.subVectors(edges[(i+1)%3],start);
    if(ray.set(start,axis).intersectTriangle(a,b,c,false,p)
      &&p.distanceToSquared(start)<axis.lengthSq()-1e-16)return true;
  }
  return false;
}
function hit(a,b,consider){
  if(!a.box.intersectsBox(b.box))return false;
  if(a.children)return a.children.some(child=>hit(child,b,consider));
  if(b.children)return b.children.some(child=>hit(a,child,consider));
  for(const f of a.triangles)for(const g of b.triangles)
    if((!consider||consider(f,g))&&f.box.intersectsBox(g.box)&&(cross(f.tri,g.tri)||cross(g.tri,f.tri)))return true;
  return false;
}
// A connected plan can hide detached layers. Start from the casting
// alone and follow the real 3D triangle contacts, excluding all pins,
// screw heads, cloth and wood.
const castingParts=plate.children.filter(o=>o.isMesh&&o.material?.userData.kind==='harp');
const connected=new Set([one('Plate base')]);
for(const a of connected)for(const b of castingParts){
  if(!connected.has(b)&&hit(tree(a),tree(b)))connected.add(b);
}
assert.deepEqual(castingParts.filter(o=>!connected.has(o)).map(o=>o.name),[],'Detached parts in the casting');
const frame=plate.children.filter(o=>o.isMesh&&
  (o.userData.cove||/ rib$| joint$| fillet$|^(Plate |Treble bolt pad|Bass web|Wrestplank |Rolled |Tail vault|Tail end|Web boss|Hex plate|Screw socket|Bolt washer|Countersunk plate screw|Pivot |Diagonal eye|Diagonal shoe|Bell nut crown|Main pin bed|Raised bass bed)/.test(o.name)));
const shelves=plate.children.filter(o=>/^(Hitch bed|Agraffe rail|Treble bar|Treble flange|Front bearing|Counterbearing seat) /.test(o.name));
const stringwork=plate.children.filter(o=>o.userData.string||o.userData.pin||o.userData.winding||
  /^(Lead |Coil |After |Return |Tie |Crossing |Agraffe [0-9]|Agraffe foot )/.test(o.name));
const bridges=plate.children.filter(o=>/maple crown|bridge foot|Maple bridge return|Bass bridge tongue/.test(o.name));
assert.equal(bridges.length,6);
assert.equal(stringwork.filter(o=>o.userData.string).length,243);
assert.equal(stringwork.filter(o=>o.name.startsWith('Lead ')).length,243);
function noCrossing(parts,obstacles){
  const targets=obstacles.map(o=>({o,box:box(o)}));
  for(const a of parts){
    const extent=box(a);
    for(const {o,box} of targets)if(box.intersectsBox(extent))
      assert.ok(!hit(tree(a),tree(o)),(a.name||JSON.stringify(a.userData.string))+' cuts '+(o.name||o.parent.name));
  }
}
// A fillet touching any bit of the plate would satisfy the connectivity
// check above. Require both intended lands, an unfolded sweep, and
// clearance from the rest of the instrument, including even the felt.
const coves=castingParts.filter(o=>o.userData.cove);
const separate=(f,g)=>f.face<g.face&&!f.tri.some(p=>g.tri.some(q=>p.distanceToSquared(q)<1e-14));
for(const o of coves){
  const {parents}=castJoins.get(o.geometry);
  assert.equal(parents.length,2);
  for(const parent of parents)assert.ok(hit(tree(o),tree(parent)),o.name+' misses '+parent.name);
  assert.ok(!hit(tree(o),tree(o),separate),o.name+' folds back on itself');
}
const other=[];
piano.traverse(o=>{if(o.isMesh&&o.material?.userData?.kind!=='harp')other.push(o)});
noCrossing(coves,other);
console.log('Cast fillets checked against both lands and surrounding parts',coves.length);
noCrossing([...stringwork,...bridges],[...frame,...noses,...shoulders,bolt]);
noCrossing([...stringwork.filter(o=>!o.name.startsWith('Agraffe ')),...bridges],shelves);
noCrossing([...frame.filter(o=>!o.userData.ply),...shelves],[one('Inside rim'),one('Case')]);
// Both steel pins have to meet their own wire. The unison on either
// side can be less than three millimetres away. Test the complete
// exposed shaft against all nearby wires, including the copper wraps.
const bridgePins=plate.children.filter(o=>o.userData.bridgePin);
const graphite=[one('Bass graphite'),one('Treble graphite')];
const maple=[one('Bass maple crown'),one('Treble maple crown')];
const speaking=stringwork.filter(o=>o.userData.string);
const tails=stringwork.filter(o=>o.name.startsWith('After '));
const crossings=stringwork.filter(o=>o.name.startsWith('Crossing '));
const contacts=[...speaking,...tails,...crossings,...stringwork.filter(o=>o.userData.winding)];
assert.equal(crossings.length,243);
assert.equal(bridgePins.length,486);
noCrossing([...bridgePins,...graphite],[...frame,...shelves]);
for(const [i,pin] of bridgePins.entries()){
  const {midi,index,rear}=pin.userData.bridgePin,id=midi+'/'+index;
  assert.ok(hit(tree(pin),tree(maple[+(midi>=41)])),pin.name+' above the wood');
  const own=w=>w.userData.string?(!rear&&w.userData.string.midi===midi&&w.userData.string.index===index):
    w.name==='Crossing '+id||rear&&w.name==='After '+id;
  const touches=contacts.filter(w=>hit(tree(pin),tree(w)));
  assert.ok(touches.length&&touches.every(own),pin.name+' contact');
  for(let j=0;j<i;j++)assert.ok(!hit(tree(pin),tree(bridgePins[j])),pin.name+' pin overlap');
}
// Allow the polygonal wire its small overlap on the square stop.
// Neither of the continuations may strike another notch.
for(const wire of [...speaking,...tails]){
  const sign=wire.userData.string?-1:1;
  const free=wire.clone();
  free.matrixWorld.copy(wire.matrixWorld).multiply(new T.Matrix4().makeTranslation(0,sign*.00012,0))
    .scale(new T.Vector3(1,1-.00024/wire.geometry.parameters.height,1));
  for(const o of [...graphite,...maple])
    assert.ok(!hit(tree(free),tree(o)),(wire.name||JSON.stringify(wire.userData.string))+' touches '+o.name);
}
const heights=[[],[]];
for(const wire of crossings){
  const side=+(Number(wire.name.split(' ')[1].split('/')[0])>=41);
  const face=graphite[side];
  assert.ok(hit(tree(wire),tree(face)),wire.name+' above graphite');
  for(const sign of [-1,1]){
    const y=sign*(wire.geometry.parameters.height*.5-.00001);
    const p=new T.Vector3(0,y,0).applyMatrix4(wire.matrixWorld);
    const top=down(p.x,p.z,[face])[0]?.point.y;
    const board=down(p.x,p.z,[panel])[0]?.point.y;
    near(p.y-top,wire.geometry.parameters.radiusTop*.69,1e-6);
    const height=(top-board)*1000;
    assert.ok(side?height>31&&height<35:height>60&&height<62,wire.name+' height '+height);
    heights[side].push(height);
  }
}
const cabinet=['Music rest','Fallboard','Stretcher'].flatMap(name=>one(name).getObjectsByProperty('isMesh',true));
noCrossing([...frame,...shelves,...stringwork],cabinet);
// Every lead shares its exit ring with exactly one coil. Check the
// other turns for crossings even at the steepest treble bearing.
const leads=stringwork.filter(o=>o.name.startsWith('Lead '));
const coils=stringwork.filter(o=>o.name.startsWith('Coil '));
assert.equal(coils.length,243);
const stagger=[...coils,...leads,...pins].map(o=>({o,extent:box(o)}));
let minCoil=Infinity,maxCoil=0;
for(const lead of leads){
  const id=lead.name.slice(5),pin=one('Tuning pin '+id),coil=one('Coil '+id);
  const {midi,index}=pin.userData.pin,plan=pinPlan[midi-21];
  near(pin.position.x,plan[2*index]*.001);
  near(pin.position.z,plan[2*index+1]*.001);
  for(let j=0;j<6;j++)assert.ok(vertex(lead,j).equals(vertex(coil,(6-j)%6)),id);
  const extent=box(lead);
  for(const {o,extent:b} of stagger)if(o!==lead&&o!==coil&&b.intersectsBox(extent))
    assert.ok(!hit(tree(lead),tree(o)),lead.name+' cuts '+o.name);
  // The six-to-eight-sided transition has 14 faces. Subsequent full
  // sections have 16. Ignore faces sharing a ring in the same bend.
  assert.ok(!hit(tree(lead),tree(coil),(_,f)=>f.face>=14),id+' crosses its winding');
  assert.ok(!hit(tree(coil),tree(coil),(f,g)=>g.face>f.face+32),id+' folded winding');
  assert.ok(Math.abs(coil.userData.turns-3)<.1);
  const foot=pin.getWorldPosition(new T.Vector3()),eye=pin.userData.eye;
  const clear=box(coil).min.y-foot.y;
  minCoil=Math.min(minCoil,clear);maxCoil=Math.max(maxCoil,clear);
  const shaft=new T.Vector3(0,1,0).applyQuaternion(pin.quaternion);
  const rake=Math.acos(shaft.y)*180/Math.PI;
  assert.ok(shaft.x<0&&rake>=1.99&&rake<=4.01,id);
  const direction=new T.Vector3(1,0,0).applyQuaternion(pin.quaternion);
  const bore=(h,z)=>new T.Raycaster(pin.localToWorld(new T.Vector3(-.004,eye+h,z)),direction);
  assert.equal(bore(0,0).intersectObject(pin,false).length,0,id);
  const r=course(midi-21).radius;
  for(const [h,z] of [[0,r],[0,-r],[r,0],[-r,0]]){
    assert.equal(bore(h,z).intersectObject(pin,false).length,0,id);
    assert.ok(bore(h*.0011/r,z*.0011/r).intersectObject(pin,false).length>=2,id);
  }
  // The trimmed becket should fill the opening, stop just short of
  // the opposite lip and remain concentric with the drilled shaft.
  const end=coil.geometry.attributes.position.count;
  const centre=new T.Vector3();
  for(let j=end-8;j<end;j++)centre.add(pin.worldToLocal(vertex(coil,j)));
  centre.divideScalar(8);
  near(centre.x,-.00324);near(centre.y,eye);near(centre.z,0);
  near(bore(0,0).intersectObject(coil,false)[0].distance,.00076);
}
assert.ok(minCoil>.002&&maxCoil<.006);

// Each new gauge begins beside its own unison. Test the whole footprint
// from above, including the gap between the raised 1 and the slash.
const marks=plate.children.filter(o=>o.userData.gauge);
const runs=[];
for(let i=20;i<88;i++)if(i===20||course(i).radius!==course(i-1).radius)runs.push(i+21);
assert.deepEqual(marks.map(o=>o.userData.gauge.midi),runs);
assert.equal(runs.length,12);
const nearby=plate.children.filter(o=>o.isMesh&&!o.userData.gauge&&o.name!=='Main pin bed')
  .map(o=>({o,extent:box(o)}));
const pinBed=one('Main pin bed');
for(const mark of marks){
  const {number,midi}=mark.userData.gauge;
  near(2000*course(midi-21).radius,.125+.05*number);
  const [x,z]=pinPlan[midi-21];
  assert.ok(Math.hypot(1000*mark.position.x-x,1000*mark.position.z-z)<21);
  const field=box(mark);
  const y=field.min.y;
  field.expandByScalar(.00014);field.min.y=y;field.max.y=1;
  for(const a of [field.min.x,field.max.x])for(const b of [field.min.z,field.max.z])
    near(y-down(a,b,[pinBed])[0].point.y,.000046);
  for(const {o,extent} of nearby)if(extent.intersectsBox(field)){
    for(const {tri} of triangles(o))
      assert.ok(!field.intersectsTriangle(new T.Triangle(...tri)),mark.name+' hidden by '+o.name);
  }
}
const cloth=plate.children.filter(o=>/^(Woven counter-bearing|Treble cloth) /.test(o.name));
noCrossing(cloth,[...plies,...lands,one('Wrestplank flange')]);
assert.equal(all('Pivot screw').length,2);
noCrossing(all('Pivot screw'),all('Diagonal rib'));
const trebleNut=all('Hex plate bolt').find(o=>o.position.x===.846);
assert.ok(trebleNut);
noCrossing([trebleNut,...all('Bolt washer').filter(o=>o.position.equals(trebleNut.position))],
  frame.filter(o=>/ rib$| joint$| fillet$/.test(o.name)));
noCrossing([one('Tenor return rib')],[...cloth,...plate.children.filter(o=>/^Agraffe (55|56)$/.test(o.name))]);
const reach=box(one('Tenor return rib')).min.x;
assert.ok(reach>.429&&reach<.452,'Short branch should reach over the red cloth');
const ribs=piano.getObjectsByProperty('isMesh',true).filter(o=>/^Soundboard rib [0-9]+$/.test(o.name));
assert.ok(ribs.length);
noCrossing([...dowels,...noses,...shoulders,bolt,sleeve],[panel,...ribs]);

// A triangle may span the panel long before one of its vertices reaches
// the nearest board station. For every pair of overlapping plan boxes,
// subtract the *highest* lower vertex from the *lowest* upper one. This
// deliberately underestimates the actual vertical clearance.
function clearance(upper,lower){
  let margin=Infinity;
  const meets=(a,b)=>a.min.y-b.max.y<margin&&a.min.x<=b.max.x&&a.max.x>=b.min.x
    &&a.min.z<=b.max.z&&a.max.z>=b.min.z;
  function visit(a,b){
    if(!meets(a.box,b.box))return;
    if(a.children){for(const q of a.children)visit(q,b);return}
    if(b.children){for(const q of b.children)visit(a,q);return}
    for(const f of a.triangles)for(const g of b.triangles)
      if(meets(f.box,g.box))margin=f.box.min.y-g.box.max.y;
  }
  for(const o of upper)visit(tree(o),tree(lower));
  assert.ok(Number.isFinite(margin)&&margin>.003,lower.name+' clearance '+margin);
  return Math.floor(margin*1e6)/1000;
}
const iron=[...frame.filter(o=>o.name!=='Plate dowel'),...shelves];
const panelGapMm=clearance(iron,panel),bowGapMm=clearance(iron,one('Maple bridge return'));

// At the new return compare the six strings as round cylinders,
// independently of the polygon count of the rendered wire. Between a
// segment and a disjoint triangle the closest pair includes either a
// segment end or a triangle edge.
const branch=triangles(one('Tenor return rib'));
const neighbours=stringwork.filter(o=>[55,56].includes(o.userData.string?.midi));
assert.equal(neighbours.length,6);
let gap=Infinity;
for(const wire of neighbours){
  const {height,radiusTop}=wire.geometry.parameters;
  const [a,b]=[-.5,.5].map(t=>wire.localToWorld(new T.Vector3(0,t*height,0)));
  const line=new T.Ray(a,b.clone().sub(a).normalize()),q=new T.Vector3();
  for(const {tri} of branch){
    const face=new T.Triangle(...tri);
    for(const end of [a,b])gap=Math.min(gap,end.distanceTo(face.closestPointToPoint(end,q))-radiusTop);
    for(let j=0;j<3;j++){
      const d=line.distanceSqToSegment(tri[j],tri[(j+1)%3],q);
      if(q.distanceTo(a)<=height)gap=Math.min(gap,Math.sqrt(Math.max(0,d))-radiusTop);
    }
  }
}
assert.ok(gap>.00090);
// A rendered wire is circular. Check the distance to the pressure bar
// independently of the inscribed triangular proxy used for shadow rays.
// Keep the seating allowance smaller than 50 microns on every course.
const compression=[];
for(const wire of stringwork.filter(o=>o.userData.string?.midi>=74)){
  const {height,radiusTop}=wire.geometry.parameters;
  const [p,q]=[-.5,.5].map(t=>wire.localToWorld(new T.Vector3(0,t*height,0)));
  const line=new T.Ray(p,q.clone().sub(p).normalize()),nearby=new T.Vector3();
  const blade=one(wire.userData.string.midi<92?'Capo 54':'Capo 72');
  let best=Infinity;
  for(const {tri} of triangles(blade)){
    const face=new T.Triangle(...tri);
    best=Math.min(best,p.distanceTo(face.closestPointToPoint(p,nearby)));
    for(let k=0;k<3;k++){
      const d=line.distanceSqToSegment(tri[k],tri[(k+1)%3],nearby);
      if(nearby.distanceTo(p)<height)best=Math.min(best,Math.sqrt(Math.max(0,d)));
    }
  }
  const depth=(radiusTop-best)*1e6;
  assert.ok(depth>0&&depth<50,'Capo seating '+JSON.stringify(wire.userData.string)+' '+depth);
  compression.push(depth);
}
assert.equal(compression.length,105);
const joined=(a,parts)=>assert.ok(parts.some(b=>hit(tree(a),tree(b))),a.name+' is unsupported');
joined(one('Tenor return rib'),[one('Agraffe rail 21')]);
joined(one('Diagonal rib'),[one('Diagonal eye')]);
const arm=one('Diagonal rib'),endShoe=one('Diagonal shoe'),nut=one('Bell nut crown');
joined(arm,[endShoe]);
joined(endShoe,[boss]);
joined(boss,[one('Treble rib')]);
joined(boss,[one('Plate base')]);
joined(nut,all('Hex plate bolt'));
noCrossing([arm,endShoe,nut],all('Treble rib'));
noCrossing([nut],all('Pivot screw').concat(endShoe,arm));
joined(one('Bass web'),[one('Raised bass bed')]);
joined(one('Bass web'),[one('Main pin bed')]);
const bassRail=one('Agraffe rail 1'),felt=one('Woven counter-bearing 1');
joined(felt,[one('Front bearing 1')]);
for(let i=0;i<20;i++){
  const {count}=course(i),n=i+21;
  const foot=one('Agraffe foot '+n),washer=one('Guide washer '+n);
  joined(one('Agraffe '+n),[foot]);
  joined(foot,[washer]);
  joined(washer,[bassRail]);
  for(let j=0;j<count;j++)joined(one('Lead '+n+'/'+j),[felt]);
}
joined(one('Rolled plate flange'),[one('Plate base')]);
joined(one('Rolled plate flange'),[one('Main pin bed')]);
joined(sleeve,[bolt]);
for(const post of posts)joined(post,[one('Rolled plate flange')]);
for(const o of [...landings,...posts,...all('Rolled aperture')])joined(o,[one('Plate base')]);
joined(one('Tail vault'),[one('Tail end wall')]);
joined(one('Tail end wall'),[one('Plate base')]);
for(const a of all('Short rib'))joined(a,all('Web boss'));
for(const a of all('Web boss').filter(o=>o.position.x<.3))joined(a,all('Wrestplank return'));
for(const name of ['Bass','Spine','Tenor','Treble','High'])
  joined(all(name+' rib').at(-1),[one('Plate base')]);
for(const a of shelves){
  if(a.name.startsWith('Treble flange '))joined(a,all('Transverse rib'));
  else if(a.name.startsWith('Treble bar '))joined(a,[one(a.name.replace('bar','flange'))]);
  else if(a.name.startsWith('Hitch bed '))joined(a,[one('Plate base')]);
  else joined(a,[one('Main pin bed'),one('Raised bass bed')]);
}
for(const o of [...pins,...leads,...coils,...marks,...bridges,...bridgePins,...graphite,shoe,shell,sleeve,...lugs,...landings,...posts,...shoulders,...plies,...all('Web boss'),one('Bass web'),...lands,one('Wrestplank return'),...all('Short rib')]){
  const {index,attributes:{position,normal}}=o.geometry;
  const point=(attr,i)=>new T.Vector3().fromBufferAttribute(attr,index?index.getX(i):i);
  for(let i=0;i<(index?.count??position.count);i+=3){
    const [a,b,c]=[i,i+1,i+2].map(j=>point(position,j));
    const n=point(normal,i).add(point(normal,i+1)).add(point(normal,i+2));
    assert.ok(n.dot(b.sub(a).cross(c.sub(a)))>0,o.name+' folded at '+i);
  }
}

const report={castingParts:connected.size,pins:pins.length,bedThicknessMm:[bed,bassBed].map(b=>+((b.max.y-bedFloor)*1000).toFixed(3)),gauges:marks.length,coilClearanceMm:[minCoil,maxCoil].map(y=>Math.round(y*1e6)/1000),
  bridgePins:bridgePins.length,bridgeHeightMm:heights.map(a=>[Math.min(...a),Math.max(...a)].map(x=>+x.toFixed(3))),
  panelGapMm,bowGapMm,plies:plies.length,minWoodMm:Math.round(grip*1e5)/100,
  capoMicrons:[Math.min(...compression),Math.max(...compression)],
  returnGapMm:Math.round(gap*1e6)/1000,rimSeats:dowels.length,
  noseBolts:noses.length,bellScrews:screws.length,wireParts:stringwork.length,frameParts:frame.length,shelves:shelves.length};
if(process.argv.includes('--packed')){
  const saved=globalThis.fetch;
  let packed;
  try{
    globalThis.fetch=async path=>new Response(readFileSync(new URL('../assets/'+path,import.meta.url)));
    packed=await unpack(()=>{});
  }finally{globalThis.fetch=saved}
  const key=v=>v.toArray().map(n=>Math.round(n*1e5)).join('/');
  const check=(name,parts)=>{
    const grid=new Set(),v=new T.Vector3();
    const p=packed.geometries[name].attributes.position;
    for(let i=0;i<p.count;i++)grid.add(key(v.fromBufferAttribute(p,i)));
    const checked=new Set();
    for(const o of parts){
      const {index,attributes:{position}}=o.geometry;
      for(let i=0;i<(index?.count??position.count);i++){
        const k=key(vertex(o,index?index.getX(i):i));
        assert.ok(grid.has(k),o.name+' missing from '+name+' at '+k);
        checked.add(k);
      }
    }
    return checked.size;
  };
  report.baseGrid=check('base',[...dowels,...noses,...noseSeats,...shoulders,...bell.getObjectsByProperty('isMesh',true)]);
  report.bridgeGrid=check('spruce',[...bridges,...graphite,...bridgePins]);
  const fittings=[...landings,...posts,...all('Rolled aperture'),one('Tail end wall'),
    ...shelves.filter(o=>o.name.startsWith('Hitch bed '))];
  report.plateGrid=check('cast',[one('Plate base'),one('Rolled plate flange')])
    +check('bridge',fittings.filter(o=>box(o).max.x<1.58))
    +check('tail',fittings.filter(o=>box(o).max.x>=1.58));
  report.pinblockGrid=check('wrest-right',plies);
  const field=[...marks,...pins,...leads,...coils];
  report.windingGrid=check('wrest-left',field.filter(o=>box(o).max.z<0))
    +check('wrest-right',field.filter(o=>box(o).max.z>=0));
}
console.log('Harp registration passed',report);
