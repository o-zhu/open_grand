// Convert the independent solids to contiguous, motion-aware indexed meshes.
// Keep the same 10 μm grid across joints and fine edge breaks.
import * as T from 'three';
import {ironLight} from './iron-light.mjs';
import {clothLight} from './cloth-light.mjs';
import {MeshoptEncoder as codec} from 'meshoptimizer/encoder';
import {writeFileSync, readFileSync,openSync,closeSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {gzipSync} from 'node:zlib';
import {lidParts} from '../src/instrument/lid-poses.mjs';
import {coverMode} from '../src/instrument/piano/fallboard-plan.mjs';
import {buildPiano} from '../src/instrument/piano.mjs';
import {dowels} from '../src/instrument/piano/dowels.mjs';
import {plugCount} from '../src/instrument/piano/belly-datum.mjs';
import {rimClearance} from '../src/instrument/piano/case-plan.mjs';
import {paths,wireSamples} from '../src/instrument/wires.mjs';
import {windingFront,windingBack} from '../src/instrument/piano/scale.mjs';

await codec.ready;
const g=buildPiano();g.updateMatrixWorld(true);
const iron=ironLight();
const materials=[],batches=new Map(),keys=[];
let panelFaces;
const V=new T.Vector3(),N=new T.Vector3();
const bytes=a=>new Uint8Array(a.buffer,a.byteOffset,a.byteLength);
const find=(o,name)=>o.name===name?o:o.parent?find(o.parent,name):null;
const family=o=>o.userData.damper||o.parent&&family(o.parent)||0;
function piece(o) {
  const data=o.userData;
  if(data.train)return data.train;
  if(data.string||data.winding)return 'wire'; // occluders only, rebuilt parametrically on the GPU
  if(data.key||o.name.startsWith('Key lip'))return 'keys';
  if(o.name==='Key frame')return 'keyframe';
  if(find(o,'Music rest'))return 'rest';
  if(find(o,'Open lid')){
    if(find(o,'Half stick pivot'))return 'half';
    if(find(o,'Folding lid prop'))return 'prop';
    if(find(o,'Fly pivot'))return 'fly';
    return o.name==='Rolled lid'?'mirror':'lid';
  }
  if(find(o,'Fallboard'))return 'board';
  if(family(o))return 'dampers';
  if(find(o,'Pedal lyre'))return 'pedals';
  if(find(o,'Spruce and maple foundation')) {
    // The ribs are glued to the Sitka board. The deeper braces, inner
    // lamination, crossblock and bell form a separate supporting structure.
    if(o.name==='Sitka board'||data.sawn&&!data.brace)return 'spruce';
    return 'base';
  }
  if(find(o,'Scale and plate')){
    if(['Guide rail','Guide support','Guide stub','Wire guide bush'].includes(o.name))return 'guide';
    if(data.bridgePin||['bridgeWood','graphite','oak'].includes(o.material.userData?.kind))return 'spruce';
    const c=new T.Box3().setFromObject(o);
    if(c.max.x<.625)return c.max.z<0?'wrest-left':'wrest-right';
    if(c.min.x>.63)return c.max.x<1.58?'bridge':'tail';
    return 'cast';
  }
  return 'case';
}
function motion(o,batch) {
  if(o.userData.motion)return o.userData.motion;
  // Static slot orientation shares the same byte as an animated note ID.
  if(o.userData.countersink||o.userData.brace||o.userData.coverFor||o.userData.tie)
    return [0,Math.round(128*o.rotation.y/Math.PI+128)%128];
  if(batch==='keys')return [1,o.userData.key?.midi||Number(o.name.slice(8))];
  if(batch==='dampers')return [2,family(o)];
  // Both the fallboard and lid use rigid model matrices. Their reflection
  // and clip tests must use world positions rather than the baked pose.
  if(batch==='board')return [coverMode,0];
  if(lidParts.includes(batch))return [15,0];
  return [0,0];
}
function finish(m,o,batch) {
  const {kind,family}=m.userData;
  const {base,arm}=o.userData.cove||{};
  const field=base==='Plate base'?63:
    base==='Main pin bed'||base==='Raised bass bed'?65:
    base==='Tail vault'||arm==='Hitch bed 21'||base==='Bass web'?80:0;
  const type=field?field:batch==='mirror'?61:batch==='board'&&o.name==='Nameboard'?62:
    o.userData.recesses?65:o.name==='Plate base'?63:o.name==='Sitka board'?64:
    o.userData.rib?66:o.name==='Case'?67:o.userData.countersink?68:
    o.userData.pin?69:
    o.name==='Rolled aperture'?72:o.userData.brace||o.userData.coverFor||o.userData.tie?73:o.name==='Desk panel'?74:
    o.name.startsWith('Crossblock')||o.name.startsWith('Belly rail')||o.name==='Keyslip seating'?75:
    o.name.startsWith('Lining ')||o.name==='Laminated lining'||o.name==='Inner lamination'||o.name==='Glue ledge'?76:
    o.name.startsWith('Spruce keybed rail ')?77:o.name==='Guide rail'?79:
    o.name==='Bass web'||o.name==='Tail vault'||o.name.startsWith('Hitch bed ')?80:family;
  const properties=[m.color.getHex(),m.roughness,m.metalness,type,kind];
  const i=materials.findIndex(a=>a.every((value,k)=>value===properties[k]));
  return i===-1?materials.push(properties)-1:i;
}
g.traverse(o=>{
  if(!o.isMesh)return;
  const name=piece(o),[mode,midi]=motion(o,name);
  if(!batches.has(name))batches.set(name,{p:[],tags:[],indices:[],felts:[]});
  const {p,tags,indices}=batches.get(name);
  iron.record(o,name,indices);
  const geometry=o.geometry;
  if(o.name==='Sitka board'){
    if(name!=='spruce'||indices.length)throw Error('Board must be first in spruce');
    panelFaces=geometry.index.count/3;
  }
  const {position,normal}=geometry.attributes;
  const mat=new T.Matrix3().getNormalMatrix(o.matrixWorld);
  const slices=Array.isArray(o.material)?geometry.groups:[{start:0,count:geometry.index?.count??position.count}];
  if(o.userData.key){
    const box=new T.Box3().setFromObject(o);
    keys.push([midi,(box.min.z+box.max.z)/2,+o.userData.key.black]);
  }
  for(const slice of slices){
    const id=finish(Array.isArray(o.material)?o.material[slice.materialIndex]:o.material,o,name);
    const liner=materials[id][3]===76;
    if(materials[id][3]===36&&find(o,'Scale and plate')&&!family(o))
      batches.get(name).felts.push([indices.length,slice.count]);
    const cache=new Map();
    for(let j=slice.start;j<slice.start+slice.count;j++) {
      const k=geometry.index?geometry.index.getX(j):j;
      V.fromBufferAttribute(position,k).applyMatrix4(o.matrixWorld);
      N.fromBufferAttribute(normal,k).applyNormalMatrix(mat);
      const key=geometry.index?k:[...V,...N].map(v=>Math.round(v*1e7)).join('/');
      let next=cache.get(key);
      if(next===undefined){
        next=p.length/6;
        // For stationary maple, store distance across the laminations
        // in place of the note number so the grain bends with the rim.
        const track=liner?Math.round((rimClearance(V.x,V.z)-.065)/.000375):midi;
        if(liner&&(track<0||track>=128))throw Error('Lining outside the bending form');
        p.push(...V,...N);tags.push(id,mode,track);cache.set(key,next);
      }
      indices.push(next);
    }
  }
});
if(keys.length!==88||materials.length>=256)throw Error('Unexpected piano layout');
const raw=[],tri=[],ranges=[],raised=[],cloth=clothLight();
// Keep the nested lighting scenes contiguous. This lets Embree reuse
// the triangle arrays for the panel, the frame and the open keybed.
const bare=['spruce','base','bed','case','backaction','pedals'];
// The moving music desk has its own visibility volume. Its fixed slides
// stay in the case when the player lifts out the carriage.
const order=[...bare,...Array.from(batches.keys()).filter(name=>!bare.includes(name)&&name!=='rest'),'rest'];
let nv=0,nt=0;
for(const name of order){
  const {p,indices,felts,tags}=batches.get(name);
  for(const [start,n] of felts)
    cloth.add({p,indices},start,n,nv);
  const count=p.length/6,idx=new Uint32Array(indices);
  raw.push(bytes(new Float32Array(p)));tri.push(bytes(idx.map(x=>x+nv)));
  // Receiver triangles only. The visible plate remains a single copy.
  for(let i=0;i<idx.length;i+=3)if(materials[tags[3*idx[i]]][3]===80)
    raised.push(nv+idx[i],nv+idx[i+1],nv+idx[i+2]);
  ranges.push({name,nv,nt,count,faces:idx.length/3});
  nv+=count;nt+=idx.length/3;
}
console.log('Vertices',nv,'triangles',nt,'finishes',materials.length);
const path='private/instrument/';
const {a,b,jacket}=paths(),rows=a.length/4,spans=[];
for(let i=0;i<rows;i++)spans.push(...a.slice(i*4,i*4+3),...b.slice(i*4,i*4+4),jacket[i*3]);
const firstIron=nv+cloth.probes.length/6;
const probes=iron.prepare(batches,ranges);
const receivers=firstIron+probes.length/6;
raw.push(bytes(new Float32Array(cloth.probes)),bytes(new Float32Array(probes)));
writeFileSync(path+'bake.in',Buffer.concat([bytes(new Uint32Array([receivers,nt])),...raw,...tri,
  bytes(new Uint32Array([raised.length/3])),bytes(new Uint32Array(raised)),
  bytes(new Uint32Array([wireSamples,rows])),bytes(new Float32Array([windingFront,windingBack,...spans]))]));
const [panel,timber]=ranges;
const benchFaces=ranges[bare.length].nt;
if(!process.env.REUSE){
  const samples=Number(process.env.SAMPLES||320);
  if(!Number.isInteger(samples)||samples<1)throw Error('Use a positive ray count');
  const source=openSync(path+'bake.in','r'),target=openSync(path+'bake.out','w');
  try{
    const desk=ranges.at(-1);
    execFileSync(path+'light',[samples,panel.faces,panel.count,panel.faces+timber.faces,benchFaces,panelFaces,firstIron,
      desk.nt,desk.nv,nv].map(String),
      {stdio:[source,target,'inherit']});
  }finally{closeSync(source);closeSync(target);}
}
const ambient=readFileSync(path+'bake.out');
const start=receivers+panel.count;
const deskSize=[128,256,12];
if(ambient.length!==start+1536*896*8+wireSamples*rows+deskSize.reduce((v,n)=>v*n,1))throw Error('Unexpected light bake size');
cloth.resolve(ambient,nv);
iron.resolve(ambient,firstIron);
const isolated=ambient.subarray(receivers,start);
const plugs=dowels(g).flatMap(({x,z})=>[x,z].map(v=>Math.round(v*1e5)/1e5));
if(plugs.length!==plugCount*2)throw Error('Review the bridge dowel layout');
const chunks=[],description={materials,keys,plugs,parts:[],wireSize:[wireSamples,rows],deskSize};
for(const {name,nv,count,faces} of ranges){
  if(name==='wire')continue;
  const {p,tags,indices}=batches.get(name);
  const idx=new Uint32Array(indices);
  const [remap,n]=codec.reorderMesh(idx,true,true);
  const positions=new Int32Array(n*3),normals=new Int16Array(n*2),attributes=new Uint8Array(n*4);
  for(let i=0;i<count;i++){
    const j=remap[i];if(j>=n)continue;
    for(let k=0;k<3;k++){
      positions[3*j+k]=Math.round(p[6*i+k]*1e5);
      attributes[j*4+k]=tags[i*3+k];
    }
    // The board never animates by note. Its free seven bits hold the
    // lighting with the braces removed, alongside its assembled light.
    if(name==='spruce'){attributes[j*4+1]=7;attributes[j*4+2]=isolated[i]>>1;}
    attributes[j*4+3]=ambient[nv+i];
    const x=p[6*i+3],y=p[6*i+4],z=p[6*i+5];
    const a=1/Math.max(Math.abs(x)+Math.abs(y)+Math.abs(z),1e-8);
    normals[2*j]=Math.round(2047*(z<0?(1-Math.abs(y*a))*(x<0?-1:1):x*a));
    normals[2*j+1]=Math.round(2047*(z<0?(1-Math.abs(x*a))*(y<0?-1:1):y*a));
  }
  const streams=[codec.encodeVertexBuffer(bytes(positions),n,12),codec.encodeVertexBuffer(bytes(normals),n,4),
    codec.encodeVertexBuffer(attributes,n,4),codec.encodeIndexBuffer(bytes(idx),idx.length,4)];
  chunks.push(...streams);description.parts.push({name,n,faces,lengths:streams.map(v=>v.byteLength)});
}
const header=Buffer.from(JSON.stringify(description));
const file=gzipSync(Buffer.concat([bytes(new Uint32Array([header.length])),header,...chunks]),{level:9});
const bounce=gzipSync(ambient.subarray(start),{level:9});
console.log('Packed model',file.length,'light',bounce.length);
writeFileSync('assets/instrument/grand.bin',file);
writeFileSync('assets/instrument/light.bin',bounce);
