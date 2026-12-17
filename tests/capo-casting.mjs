// Local measurements in mm. Use the assembled positions and remove the
// plate offset only when reporting Y. No instrument bake is needed.
import assert from 'node:assert/strict';
import * as T from 'three';
import {buildPiano} from '../src/instrument/piano.mjs';
import {course,capo} from '../src/instrument/piano/scale.mjs';

const piano=buildPiano();
piano.updateMatrixWorld(true);
const plate=piano.getObjectByName('Scale and plate');
const part=name=>plate.getObjectByName(name);
const down=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
function cut(x,z,objects){
  down.ray.origin.set(x*.001,1,z*.001);
  return down.intersectObjects(objects,false).map(({point})=>(point.y-plate.position.y)*1000);
}

// The tapered end caps and narrow returns must survive packing.
// Test opposing directed edges and every corner normal on the 10 µm grid.
function closed(o){
  const {index,attributes:{position,normal}}=o.geometry;
  const points=Array.from({length:position.count},(_,i)=>new T.Vector3()
    .fromBufferAttribute(position,i).applyMatrix4(o.matrixWorld).multiplyScalar(1e5).round());
  const ids=new Map(),edges=new Map(),n=new T.Vector3();
  const keys=points.map(p=>{
    const key=p.toArray().join('/');
    if(!ids.has(key))ids.set(key,ids.size);
    return ids.get(key);
  });
  for(let i=0;i<index.count;i+=3){
    const face=[0,1,2].map(j=>index.getX(i+j));
    const [a,b,c]=face.map(k=>points[k]);
    const axis=b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    for(const [j,k] of face.entries()){
      assert.ok(axis.dot(n.fromBufferAttribute(normal,k))>.8,'Fold in '+o.name);
      const x=keys[k],y=keys[face[(j+1)%3]],edge=Math.min(x,y)*keys.length+Math.max(x,y);
      const sign=x<y?1:-1;
      if(edges.has(edge)){
        assert.equal(edges.get(edge),-sign,o.name);
        edges.set(edge,0);
      }else edges.set(edge,sign);
    }
  }
  for(const dir of edges.values())assert.equal(dir,0,'Open edge on '+o.name);
  assert.equal(ids.size-edges.size+index.count/3,2,o.name);
}

// Test the actual path from steel through the tapered blade and apron
// into the crossbar at every unison, while retaining the open throat.
const ribs=plate.children.filter(o=>/^(Transverse rib|(First|Second) capo |Treble corner )/.test(o.name));
let steel=Infinity,depth=Infinity;
for(const [first,last] of [[53,70],[71,87]]){
  const flange=part('Treble flange '+(first+1)),blade=part('Treble bar '+(first+1));
  const edge=part('Capo '+(first+1));
  closed(flange);closed(blade);
  for(let i=first;i<=last;i++){
    const c=course(i),x=c.x*1000,z=c.z*1000,wall=capo(c.z)*1000;
    const tip=cut(x,z,[edge]),stem=cut(x,z,[blade]),root=cut(x,z,[flange]);
    steel=Math.min(steel,tip[0]-stem.at(-1));
    depth=Math.min(depth,stem[0]-root.at(-1));
    assert.ok(stem.at(-1)>844&&tip.at(-1)<843);
    const lip=cut(x-9,z,[flange])[0],shoulder=cut(wall-9,z,[flange])[0];
    assert.ok(lip>860&&shoulder>lip+9,'Capo cove at MIDI '+(i+21));
    const rail=cut(wall-4,z,ribs),land=cut(wall-4,z,[flange]);
    assert.ok(land[0]>rail.at(-1)+10&&rail[0]>land[0]);
    assert.equal(cut(x-17,z,[flange,blade]).length,0);
  }
}
assert.ok(steel>.1&&depth>2);

// At C8 the outer rib used to pass more than 20 mm above the rim.
// Check both joins across the former opening, including the elbow.
const heel=part('Treble return rib'),rim=part('Rolled plate flange');
closed(heel);
const top=plate.children.filter(o=>/^(Short rib|Treble corner )/.test(o.name));
let samples=0,seat=Infinity,head=Infinity;
for(let x=495.17;x<556.5;x++)for(const z of [688,689,690,691]){
  const ys=cut(x,z,[heel]),cap=cut(x,z,top),base=cut(x,z,[rim]);
  seat=Math.min(seat,base[0]-ys.at(-1));
  head=Math.min(head,ys[0]-cap.at(-1));
  assert.ok(cap[0]>ys[0]&&ys.at(-1)>base.at(-1),'Exposed heel at '+[x,z]);
  samples++;
}
assert.ok(seat>1&&head>2);
const round=n=>+n.toFixed(3);
console.log('Capo casting passed',{bladeSeat:round(steel),apronOverlap:round(depth),
  samples,rimOverlap:round(seat),ribOverlap:round(head)});
if(process.argv.includes('--packed')){
  const {readFileSync}=await import('node:fs');
  const {unpack}=await import('../src/instrument/model.mjs');
  const saved=globalThis.fetch;
  let packed;
  try{
    globalThis.fetch=async path=>new Response(readFileSync(new URL('../assets/'+path,import.meta.url)));
    packed=await unpack(()=>{});
  }finally{globalThis.fetch=saved}
  const pos=packed.geometries['wrest-right'].attributes.position;
  const point=new T.Vector3(),grid=new Set(),checked=new Set();
  const key=p=>p.toArray().map(v=>Math.round(v*1e5)).join('/');
  for(let i=0;i<pos.count;i++)grid.add(key(point.fromBufferAttribute(pos,i)));
  for(const o of [heel,...['Treble bar 54','Treble flange 54','Treble bar 72','Treble flange 72'].map(part)]){
    const {index,attributes:{position}}=o.geometry;
    for(let i=0;i<index.count;i++){
      const p=key(point.fromBufferAttribute(position,index.getX(i)).applyMatrix4(o.matrixWorld));
      assert.ok(grid.has(p),o.name+' absent from packed casting at '+p);
      checked.add(p);
    }
  }
  console.log('Packed capo and heel positions',checked.size);
}
