import * as T from 'three';
import assert from 'node:assert/strict';
import {buildPiano} from '../src/instrument/piano.mjs';
import {bearings} from '../src/instrument/rank.mjs';
import {register} from '../src/instrument/register.mjs';
import {createStackCompanion} from '../src/action/scene.mjs';
import {stateAt, strike} from '../src/action/action.mjs';
import {execFileSync} from 'node:child_process';
const fixed=buildPiano(),template=createStackCompanion();
const rails=bearings(Array.from({length:88},(_,i)=>register(i)),new T.MeshBasicMaterial());
const shift=Number(process.env.SHIFT_MM||0)*.001;
rails.name='Action rails';rails.position.z=shift;
fixed.add(rails);
const packets=[];
function packet(data,width=1){
  packets.push(Buffer.from(new Uint32Array([data.length/width]).buffer),Buffer.from(data.buffer));
}
const labels=[],P=[],F=[],N=[],V=new T.Vector3();
fixed.updateMatrixWorld(true);
fixed.traverse(o=>{
  if(!o.isMesh||o.userData.string||o.userData.winding)return;
  const geo=o.geometry,p=geo.attributes.position;
  const label=o.name||o.parent.name+o.position.toArray().map(n=>Math.round(n*1000)).join(",");
  const n=labels.indexOf(label)<0?labels.push(label)-1:labels.indexOf(label);
  const first=P.length/3;
  for(let i=0;i<p.count;i++)P.push(...V.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld));
  for(let i=0;i<(geo.index?.count||p.count);i++) {
    F.push(first+(geo.index?geo.index.getX(i):i));
    if(i%3===0)N.push(n);
  }
});
packet(new Float32Array(P),3);packet(new Uint32Array(F),3);packet(new Uint32Array(N));
const action=[];
template.root.traverse(o=>{if(o.isMesh)action.push(o)});
packet(new Uint32Array([action.length]));
let edges=0;
for(const midi of [60,21]){
  template.update(midi,stateAt(midi,64,-1));
  for(const item of action) {
    const geo=item.geometry,p=geo.attributes.position;
    const positions=[],map=new Map(),unique=new Set(),index=[],lines=[];
    for(let i=0;i<p.count;i++){
      const v=V.fromBufferAttribute(p,i),key=v.toArray().map(x=>Math.round(x*1e4)).join(',');
      if(!map.has(key)){map.set(key,map.size);positions.push(...v)}
      index.push(map.get(key));
    }
    const get=i=>index[geo.index?geo.index.getX(i):i];
    const count=geo.index?.count||p.count;
    for(let j=0;j<count;j+=3)for(let k=0;k<3;k++){
      const a=get(j+k),b=get(j+(k+1)%3),key=Math.min(a,b)*map.size+Math.max(a,b);
      if(a===b||unique.has(key))continue;
      unique.add(key);lines.push(a,b);
    }
    edges+=lines.length/2*(midi===60?68:20);
    packet(new Float32Array(positions),3);packet(new Uint32Array(lines),2);
    geo.computeBoundingBox();
  }
}
const M=new T.Matrix4(),poses=[];
const bands=Array.from({length:88},()=>[Infinity,-Infinity]);
const box=new T.Box3();
const samples=[0,.25,.5,.75,.94,.98,1,1.006,1.016,1.032,1.064,1.091];
for(const f of samples)for(let i=0;i<88;i++) {
  const {transform,headWidth}=register(i),m=i+21;template.head.scale.x=headWidth;
  transform.elements[14]+=shift;
  const {delay}=strike(m,80);
  template.update(m,stateAt(m,80,f<=1?f*delay:delay+f-1,delay+.028));
  for(const obj of action) {
    M.multiplyMatrices(transform,obj.matrixWorld);
    poses.push(...M.elements);
    box.copy(obj.geometry.boundingBox).applyMatrix4(M);
    bands[i][0]=Math.min(bands[i][0],box.min.z);
    bands[i][1]=Math.max(bands[i][1],box.max.z);
  }
}
const gap=Math.min(...bands.slice(1).map(([z],i)=>z-bands[i][1]));
console.log('Minimum gap between adjacent moving stacks',gap*1000,'mm.');
assert(gap>0);
packet(new Float32Array(poses),16);
const input=Buffer.concat(packets);
const result=execFileSync('private/instrument/clearance',[],{input,encoding:'utf8',maxBuffer:4e6});
const report={};
for(const line of result.trim().split('\n').filter(Boolean)){
  const [midi,obj,label,n]=line.split(' ').map(Number);
  let parent=action[obj];while(parent.parent!==template.root)parent=parent.parent;
  const pair=parent.name+' / '+action[obj].material.name+' vs '+labels[label];
  const bucket=report[pair]??={};bucket[midi]=(bucket[midi]||0)+n;
}
console.log(edges*samples.length,'edge casts,',samples.length,'poses.',JSON.stringify(report));
process.exitCode=Object.keys(report).length?1:0;
