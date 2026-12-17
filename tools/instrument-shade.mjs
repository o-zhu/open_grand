// At rest, all 88 mechanisms, the keyboard and the entire frame cast
// shadows. Moving instanced parts sample the central rank as before.
// The rails, frame and jogged key sticks retain their individual samples.
import * as T from 'three';
import {rank,drawer} from '../src/instrument/rank.mjs';
import {keyboard} from '../src/instrument/piano/keyboard.mjs';
import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';

const scene=new T.Scene(),blocks=new T.Group(),surface=new T.MeshBasicMaterial();
keyboard(blocks);
blocks.position.y=.009;
blocks.updateMatrixWorld(true);
const keys=blocks.children.filter(o=>o.userData.key).map(o=>{
  const {midi,black}=o.userData.key;
  const box=new T.Box3().setFromObject(o);
  return [midi,(box.min.z+box.max.z)*.5,+black];
});
const row=rank(scene,surface,keys);
const moving=scene.children.filter(o=>o.isInstancedMesh);
const fixed=[scene.getObjectByName('Key sticks'),scene.getObjectByName('Rails'),drawer(keys,surface)];
const items=[];
function add(o,i){
  const m=new T.Matrix4();
  if(o.isInstancedMesh)o.getMatrixAt(i,m);
  else m.copy(o.matrixWorld);
  items.push({geometry:o.geometry,m});
}
const representative=o=>o.count===20?8:40-o.userData.first;
for(const o of moving)add(o,representative(o));
for(const o of fixed)add(o);
const vertices=({geometry:g})=>g.attributes.position.count;
const faces=({geometry:g})=>g.index?.count??g.attributes.position.count;
const sum=(list,get)=>list.reduce((n,o)=>n+get(o),0);
const counts=[sum(moving,vertices),...fixed.map(vertices)];
const receivers=sum(items,vertices);
for(const o of moving)for(let i=0;i<o.count;i++)if(i!==representative(o))add(o,i);
for(const o of blocks.children)add(o);
const nv=sum(items,vertices),ni=sum(items,faces);
const data=new ArrayBuffer(8+24*nv+ni*4);
new Uint32Array(data,0,2).set([nv,ni/3]);
const p=new Float32Array(data,8,nv*6),index=new Uint32Array(data,8+24*nv,ni);
const n=new T.Matrix3(),q=new T.Vector3();
let v=0,k=0;
for(const {geometry,m}of items){
  const {position,normal}=geometry.attributes,first=v;
  n.getNormalMatrix(m);
  for(let j=0;j<position.count;j++,v++){
    q.fromBufferAttribute(position,j).applyMatrix4(m).toArray(p,v*6);
    if(v<receivers)q.fromBufferAttribute(normal,j).applyNormalMatrix(n).toArray(p,v*6+3);
  }
  for(let j=0;j<(geometry.index?.count??position.count);j++)
    index[k++]=first+(geometry.index?geometry.index.getX(j):j);
}
const result=execFileSync('private/instrument/light',['144',String(receivers)],{input:Buffer.from(data),maxBuffer:receivers+4096});
if(result.length!==receivers)throw Error('Unexpected action light bake size');
const header=Buffer.from(new Uint32Array(counts).buffer);
writeFileSync('assets/instrument/rank.bin',gzipSync(Buffer.concat([header,result]),{level:9}));
console.log('Rest-pose ambient samples (stack, keysticks, rails, frame)',counts);
row.dispose();
