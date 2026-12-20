import * as T from 'three';
import {createStackCompanion} from '../action/scene.mjs';
import {register} from './register.mjs';
import {hammerFrame} from './hammer-frame.mjs';
import {sticks as stickFrame,keyframe} from './keyframe.mjs';

const rest={key:0,hammer:0,damper:0,jackHold:-1};
const base=new T.Vector3(),unit=new T.Vector3();

// Only the fixed geometry needs a palette. Match the complete material
// once per mesh so every vertex shares the same full-precision finish.
function swatch(table,{color:{r,g,b},roughness,metalness}){
  const found=table.findIndex(c=>c[0]===r&&c[1]===g&&c[2]===b&&c[3]===roughness&&c[4]===metalness);
  if(found!==-1)return found;
  return table.push([r,g,b,roughness,metalness])-1;
}

// Merge the meshes in the local frame of each pivot. The two extensible
// spring segments and the tapered hammer heads keep their own transforms.
function batch(anchor,skip,swatches) {
  const frame=new T.Matrix4().copy(anchor.matrixWorld).invert();
  const matrix=new T.Matrix4(),nm=new T.Matrix3();
  let size=0,faces=0;
  const meshes=[];
  function collect(o) {
    if(o===skip)return;
    if(o.isMesh){
      size+=o.geometry.attributes.position.count;
      faces+=o.geometry.index?.count??o.geometry.attributes.position.count;
      meshes.push(o);
    }
    for(const child of o.children)collect(child);
  }
  collect(anchor);
  const p=new Float32Array(size*3),n=new Float32Array(size*3);
  const f=swatches?null:new Float32Array(size*4);
  const a=swatches?new Uint16Array(size*4):new Float32Array(size*4);
  const indices=size>65535?new Uint32Array(faces):new Uint16Array(faces);
  let j=0,k=0;
  for(const o of meshes){
    matrix.multiplyMatrices(frame,o.matrixWorld);nm.getNormalMatrix(matrix);
    const g=o.geometry,{position,normal}=g.attributes;
    const m=o.material;
    const {period,grain}=m.userData;
    const slot=swatches?512+swatch(swatches,m):0;
    // Mark action parts that move through the installed plate's shadow.
    // This bit belongs only to the runtime batches. No extra draw pass.
    const family=128+(period===39?(grain===Math.PI/2?78:16):period===28?41:2);
    const id=j,tag=o.userData.note?128+o.userData.note:0;
    const {r,g:green,b}=m.color;
    for(let i=0;i<position.count;i++,j++){
      base.fromBufferAttribute(position,i).applyMatrix4(matrix);
      unit.fromBufferAttribute(normal,i).applyNormalMatrix(nm);
      const v=3*j,t=4*j;
      p[v]=base.x;p[v+1]=base.y;p[v+2]=base.z;
      n[v]=unit.x;n[v+1]=unit.y;n[v+2]=unit.z;
      if(swatches){
        a[t]=slot;a[t+1]=family;a[t+3]=tag;
        continue;
      }
      f[t]=r;f[t+1]=green;f[t+2]=b;f[t+3]=m.roughness;
      a[t]=m.metalness;a[t+1]=family;
      a[t+2]=.77+.18*unit.y;a[t+3]=tag;
    }
    for(let i=0;i<(g.index?.count??position.count);i++)indices[k++]=id+(g.index?g.index.getX(i):i);
  }
  const g=new T.BufferGeometry();
  for(const [name,values,width]of [['position',p,3],['normal',n,3],['tags',a,4]]){
    g.setAttribute(name,new T.BufferAttribute(values,width));
  }
  g.setAttribute('finish',swatches?g.attributes.tags:new T.BufferAttribute(f,4));
  g.setIndex(new T.BufferAttribute(indices,1));
  return g;
}

function frameMesh(root,surface,swatches) {
  root.updateMatrixWorld(true);
  const g=batch(root,null,swatches),parts=new Set();
  root.traverse(o=>{if(o.geometry)parts.add(o.geometry);});
  for(const geo of parts)geo.dispose();
  return new T.Mesh(g,surface);
}
export function bearings(frames,surface) {
  return frameMesh(hammerFrame(frames),surface);
}
// The bake stores the central moving stack once, then individual samples
// for sticks, rails and keyframe. Validate each range before using it.
export const fixedLight=b=>.29+.68*(b/255)**.66;
function lightPass(shade) {
  if(!shade)return ()=>{};
  const sizes=new DataView(shade.buffer,shade.byteOffset,16);
  const ends=[16];
  for(let i=0;i<4;i++)ends.push(ends[i]+sizes.getUint32(i*4,true));
  if(ends[4]!==shade.length)throw Error('Mismatched action asset');
  const levels=[b=>.18+.72*(b/255)**.65,fixedLight].map(curve=>Float32Array.from({length:256},(_,b)=>curve(b)));
  return (group,geometries)=>{
    const light=levels[group?1:0];
    let offset=ends[group];
    for(const {attributes:{tags}}of geometries){
      if(tags.array instanceof Uint16Array){
        for(let i=2;i<tags.array.length;i+=4)tags.array[i]=256+shade[offset++];
      }else for(let i=2;i<tags.array.length;i+=4)tags.array[i]=light[shade[offset++]];
    }
    if(offset!==ends[group+1])throw Error('Mismatched action light group '+group);
  };
}
// The procedural action has many unindexed faces. Share the GPU's
// transformed vertex only when position, normal, finish AND baked light
// are identical. Keep all original slots and triangle order so the bake,
// picking data and the separate motion fixture stay compatible.
function reuseVertices(geometry){
  const attrs=Object.values(geometry.attributes).map(({array,itemSize})=>
    ({bits:new Uint32Array(array.buffer,array.byteOffset,array.length),itemSize}));
  const count=geometry.attributes.position.count;
  const slots=new Int32Array(2*count).fill(-1),remap=new Uint32Array(count);
  function same(a,b){
    for(const {bits,itemSize:n} of attrs){
      for(let k=0;k<n;k++)if(bits[a*n+k]!==bits[b*n+k])return false;
    }
    return true;
  }
  for(let i=0;i<count;i++){
    let hash=0;
    for(const {bits,itemSize:n} of attrs){
      for(let k=0;k<n;k++)hash=Math.imul(hash^bits[i*n+k],16777619);
    }
    let slot=((hash^(hash>>>16))>>>0)%slots.length;
    while(slots[slot]!==-1&&!same(i,slots[slot]))slot=(slot+1)%slots.length;
    if(slots[slot]===-1)slots[slot]=i;
    remap[i]=slots[slot];
  }
  const {array}=geometry.index;
  for(let i=0;i<array.length;i++)array[i]=remap[array[i]];
}

// Instancing is local to a geometry. Only the hammer heads have two
// ranges. Keep the first key with each draw for picking and baking.
export function headBank(scene,i){
  return scene.getObjectByName(i<20?'action Bass head':'action Hammer head');
}
export function fixedAction(keys,swatches){
  const frames=Array.from({length:88},(_,i)=>register(i));
  return {sticks:frameMesh(stickFrame(keys,frames),null,swatches).geometry,
    rails:frameMesh(hammerFrame(frames),null,swatches).geometry,drawer:frameMesh(keyframe(keys),null,swatches).geometry};
}

export function rank(scene,surface,keys,shade,action,donor=createStackCompanion()){
  const light=lightPass(shade);
  const frames=Array.from({length:88},(_,i)=>register(i));
  function part(anchor,first=0,count=88){
    const geom=batch(anchor,anchor===donor.shank?donor.head:null);
    const m=new T.InstancedMesh(geom,surface,count);
    m.userData.first=first;
    m.instanceMatrix.setUsage(T.DynamicDrawUsage);
    m.name='action '+(anchor===donor.head&&!first?'Bass head':anchor.name);m.frustumCulled=false;
    scene.add(m);
    return {anchor,m,first};
  }
  const parts=donor.root.children.map(o=>part(o));
  parts.push(part(donor.head,20,68));
  donor.update(21,rest);
  parts.push(part(donor.head,0,20));
  const sticks=action?new T.Mesh(action.sticks,surface):frameMesh(stickFrame(keys,frames),surface);
  const rails=action?new T.Mesh(action.rails,surface):bearings(frames,surface);
  light(0,parts.map(({m})=>m.geometry));
  if(shade)for(const {m} of parts)reuseVertices(m.geometry);
  light(1,[sticks.geometry]);light(2,[rails.geometry]);
  sticks.name='Key sticks';rails.name='Rails';scene.add(sticks,rails);
  const current=Array(88),temp=new T.Matrix4(),poses=new Uint32Array(88);
  function update(sounding) {
    let changed=false;
    for(let i=0;i<88;i++){
      const voice=sounding.get(i+21)||rest;
      const previous=current[i];
      if(previous&&previous.hammer===voice.hammer&&previous.key===voice.key&&previous.jackHold===voice.jackHold)continue;
      poses[i]++;changed=true;current[i]={hammer:voice.hammer,key:voice.key,jackHold:voice.jackHold};
      const {transform,headWidth}=frames[i];
      donor.head.scale.x=headWidth;
      donor.update(i+21,{...rest,...voice},true);
      for(const {anchor,m,first} of parts)if(i>=first&&i<first+m.count)
        m.setMatrixAt(i-first,temp.multiplyMatrices(transform,anchor.matrixWorld));
    }
    if(changed)for(const {m}of parts)m.instanceMatrix.needsUpdate=true;
  }
  function show(section){
    for(const {anchor,m}of parts)m.visible=section||anchor===donor.head||anchor===donor.shank;
    // Hammer flange screws and tongues remain visible through the
    // slots between the agraffes and the transverse bar when assembled.
    sticks.visible=section;rails.visible=true;
  }
  function dispose(){donor.dispose();for(const {m}of parts)m.dispose();}
  update(new Map());show(false);
  return {show,update,dispose,poses};
}

export function drawer(keys,surface,shade,action) {
  const mesh=action?new T.Mesh(action.drawer,surface):frameMesh(keyframe(keys),surface);
  lightPass(shade)(3,[mesh.geometry]);
  mesh.name='Action frame';mesh.visible=false;
  return mesh;
}
