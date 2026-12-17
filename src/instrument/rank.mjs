import * as T from 'three';
import {createStackCompanion} from '../action/scene.mjs';
import {register} from './register.mjs';
import {hammerFrame} from './hammer-frame.mjs';
import {sticks as stickFrame,keyframe} from './keyframe.mjs';

const rest={key:0,hammer:0,damper:0,jackHold:-1};
const base=new T.Vector3(),unit=new T.Vector3();

// Merge the meshes in the local frame of each pivot. The two extensible
// spring segments and the tapered hammer heads keep their own transforms.
function batch(anchor,skip) {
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
  const p=new Float32Array(size*3),n=new Float32Array(size*3),f=new Float32Array(size*4),a=new Float32Array(size*4);
  const indices=size>65535?new Uint32Array(faces):new Uint16Array(faces);
  let j=0,k=0;
  for(const o of meshes){
    matrix.multiplyMatrices(frame,o.matrixWorld);nm.getNormalMatrix(matrix);
    const g=o.geometry,{position,normal}=g.attributes;
    const m=o.material;
    const {period,grain}=m.userData;
    // Mark action parts that move through the installed plate's shadow.
    // This bit belongs only to the runtime batches. No extra draw pass.
    const family=128+(period===39?(grain===Math.PI/2?78:16):period===28?41:2);
    const id=j;
    for(let i=0;i<position.count;i++,j++){
      base.fromBufferAttribute(position,i).applyMatrix4(matrix).toArray(p,j*3);
      unit.fromBufferAttribute(normal,i).applyNormalMatrix(nm).toArray(n,j*3);
      m.color.toArray(f,4*j);f[4*j+3]=m.roughness;
      a[4*j]=m.metalness;a[4*j+1]=family;
      a[4*j+2]=.77+.18*unit.y;a[4*j+3]=o.userData.note?128+o.userData.note:0;
    }
    for(let i=0;i<(g.index?.count??position.count);i++)indices[k++]=id+(g.index?g.index.getX(i):i);
  }
  const g=new T.BufferGeometry();
  for(const [name,values,width]of [['position',p,3],['normal',n,3],['tags',a,4],['finish',f,4]]){
    g.setAttribute(name,new T.BufferAttribute(values,width));
  }
  g.setIndex(new T.BufferAttribute(indices,1));
  return g;
}

function frameMesh(root,surface) {
  root.updateMatrixWorld(true);
  const g=batch(root),parts=new Set();
  root.traverse(o=>{if(o.geometry)parts.add(o.geometry);});
  for(const geo of parts)geo.dispose();
  return new T.Mesh(g,surface);
}
export function bearings(frames,surface) {
  return frameMesh(hammerFrame(frames),surface);
}
// The bake stores the central moving stack once, then individual samples
// for sticks, rails and keyframe. Validate each range before using it.
function lightPass(shade) {
  if(!shade)return ()=>{};
  const sizes=new DataView(shade.buffer,shade.byteOffset,16);
  const ends=[16];
  for(let i=0;i<4;i++)ends.push(ends[i]+sizes.getUint32(i*4,true));
  if(ends[4]!==shade.length)throw Error('Mismatched action asset');
  return (group,geometries)=>{
    let offset=ends[group];
    for(const {attributes:{tags}}of geometries){
      for(let i=0;i<tags.count;i++){
        const visibility=shade[offset++]/255;
        tags.setZ(i,group ? .29+.68*visibility**.66 : .18+.72*visibility**.65);
      }
    }
    if(offset!==ends[group+1])throw Error('Mismatched action light group '+group);
  };
}
// Instancing is local to a geometry. Only the hammer heads have two
// ranges. Keep the first key with each draw for picking and baking.
export function headBank(scene,i){
  return scene.getObjectByName(i<20?'action Bass head':'action Hammer head');
}
export function rank(scene,surface,keys,shade){
  const light=lightPass(shade);
  const donor=createStackCompanion();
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
  const sticks=frameMesh(stickFrame(keys,frames),surface),rails=bearings(frames,surface);
  light(0,parts.map(({m})=>m.geometry));
  light(1,[sticks.geometry]);light(2,[rails.geometry]);
  sticks.name='Key sticks';rails.name='Rails';scene.add(sticks,rails);
  const current=Array(88),temp=new T.Matrix4();
  function update(sounding) {
    let changed=false;
    for(let i=0;i<88;i++){
      const voice=sounding.get(i+21)||rest;
      const previous=current[i];
      if(previous&&previous.hammer===voice.hammer&&previous.key===voice.key&&previous.jackHold===voice.jackHold)continue;
      changed=true;current[i]={hammer:voice.hammer,key:voice.key,jackHold:voice.jackHold};
      const {transform,headWidth}=frames[i];
      donor.head.scale.x=headWidth;
      donor.update(i+21,{...rest,...voice});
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
  return {show,update,dispose};
}

export function drawer(keys,surface,shade) {
  const mesh=frameMesh(keyframe(keys),surface);
  lightPass(shade)(3,[mesh.geometry]);
  mesh.name='Action frame';mesh.visible=false;
  return mesh;
}
