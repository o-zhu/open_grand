// Authoring only. Triangulate a fitted, tapered board with real rim and
// bell holes. The small, rolled perimeter is continuous through the turns.
import * as T from 'three';
import Delaunator from 'delaunator';
import {part} from './parts.mjs';
import {mat} from '../materials.mjs';
import {plateBores} from './plate-bores.mjs';
import {glue,boardTop,perimeter,crown,inPanel,edgeDistance} from './board-plan.mjs';
const {sin,cos,PI}=Math;
const bottom=(x,z)=>glue+crown(x,z);
const up=new T.Vector3(0,1,0);

function shapedPanel(){
  const p=[],n=[],f=[],flat=[],skins=[[],[]],edges=[];
  const v=i=>new T.Vector3().fromArray(p,3*i);
  function point(x,y,z,N){
    p.push(x,y,z);n.push(...N);
    return p.length/3-1;
  }
  function triangle(a,b,c,normal){
    const u=v(a);
    const dir=v(b).sub(u).cross(v(c).sub(u));
    if(dir.dot(normal)<0)f.push(a,c,b);else f.push(a,b,c);
  }
  function quad(a,b,c,d){
    const normal=new T.Vector3().fromArray(n,3*a).add(new T.Vector3().fromArray(n,3*c));
    triangle(a,b,c,normal);triangle(a,c,d,normal);
  }
  function surface(x,z,fn){
    const h=.00075;
    const X=fn(x+h,z)-fn(x-h,z),Z=fn(x,z+h)-fn(x,z-h);
    return new T.Vector3(-X,2*h,-Z).normalize().multiplyScalar(fn===bottom?-1:1);
  }
  function add(pos,normal,r){
    const start=pos.clone().addScaledVector(normal,r);
    flat.push(start);
    const column=[];
    for(const [side,fn] of [boardTop,bottom].entries()){
      const N=surface(start.x,start.y,fn);
      const dir=side?-1:1;
      const row=[];
      for(let j=0;j<=(r?4:0);j++){
        const a=PI*j/8;
        const P=pos.clone().addScaledVector(normal,r*(1-sin(a)));
        const m=N.clone().multiplyScalar(cos(a));
        m.x-=normal.x*sin(a);m.z-=normal.y*sin(a);
        const y=fn(P.x,P.y)-dir*r*(1-cos(a));
        row.push(point(P.x,y,P.y,m.normalize()));
      }
      skins[side].push(row[0]);
      column.push(...(side?row.reverse():row));
    }
    return column;
  }
  function turn(ring,r){
    const columns=ring.map((q,i)=>{
      const a=ring[(i+ring.length-1)%ring.length],b=ring[(i+1)%ring.length];
      const d=q.clone().sub(a).normalize().add(b.clone().sub(q).normalize()).normalize();
      return add(q,new T.Vector2(-d.y,d.x),r);
    });
    for(const [i,row] of columns.entries()){
      const next=columns[(i+1)%ring.length];
      for(let j=1;j<row.length;j++)quad(row[j-1],row[j],next[j],next[j-1]);
    }
    edges.push(flat.length);
  }
  turn(perimeter,.00074);
  for(const {x,z,r} of plateBores){
    turn(Array.from({length:36},(_,i)=>{
      const a=-2*PI*i/36;
      return new T.Vector2(x+r*cos(a),z+r*sin(a));
    }),.00033);
  }
  function clear(x,z,margin){
    return inPanel(x,z)&&!plateBores.some(b=>(x-b.x)**2+(z-b.z)**2<(b.r+margin)**2);
  }
  // Keep the extremities of the edge segments clear of the inner grid.
  // Every rolled edge must be present in the triangulation. Check before
  // accepting a new board outline or drill pattern.
  for(let i=0;i<96;i++)for(let j=0;j<137;j++){
    const x=.564+.016*(j+.5*(i%2)),z=-.6984+.0148*i;
    if(clear(x,z,.005)&&edgeDistance(x,z)>.0102)add(new T.Vector2(x,z),new T.Vector2(),0);
  }
  // Flood the triangulation from inside. A centroid test against the
  // unrolled board would admit slivers across the concave return.
  const {triangles,halfedges}=Delaunator.from(flat,q=>q.x,q=>q.y);
  const boundary=new Set(),key=(a,b)=>Math.min(a,b)*flat.length+Math.max(a,b);
  let first=0;
  for(const end of edges){
    for(let i=first;i<end;i++)boundary.add(key(i,i===end-1?first:i+1));
    first=end;
  }
  const stack=[Math.floor(triangles.indexOf(first)/3)];
  const visited=new Uint8Array(triangles.length/3);
  while(stack.length){
    const next=stack.pop(),i=next*3;
    if(visited[next])continue;
    visited[next]=1;
    const a=triangles[i],b=triangles[i+1],c=triangles[i+2];
    for(const [side,s] of skins.entries())triangle(s[a],s[b],s[c],side?up.clone().negate():up);
    for(let j=0;j<3;j++){
      const k=key(triangles[i+j],triangles[i+(j+1)%3]);
      if(boundary.delete(k))continue;
      const opposite=halfedges[i+j];
      if(opposite<0)throw Error('Missing panel perimeter edge');
      stack.push(Math.floor(opposite/3));
    }
  }
  if(boundary.size)throw Error('Missing panel bore edge');
  const geom=new T.BufferGeometry();
  geom.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geom.setAttribute('normal',new T.Float32BufferAttribute(n,3));
  geom.setIndex(f);
  return geom;
}

export function soundboard(timber){
  const panel=part(timber,shapedPanel(),mat('spruce',0xdec08d));
  panel.name='Sitka board';
  panel.userData.panel={outline:perimeter.map(q=>q.toArray()),holes:plateBores};
  moulding(timber);
  return panel;
}

// A 12.5 by 16 mm quarter-round closes the straight seam. Plant its
// sole on the tapered spruce instead of on the old constant-height slab.
function moulding(parent){
  const w=.016,h=.0125,spine=-.7075;
  const p=[],n=[],f=[];
  const arc=Array.from({length:17},(_,i)=>{
    const a=i*PI/32;
    return [h*cos(a),w*sin(a)];
  });
  const step=(y,z,t)=>{
    const x=T.MathUtils.lerp(.716+.165*z,2.443-.94*z,t);
    const level=boardTop(x,Math.max(-.7055,spine+z));
    return [x,level+y-.00008,spine+z];
  };
  function vertex(xyz,N){
    p.push(...xyz);n.push(...N);return p.length/3-1;
  }
  const path=[...arc,[0,0]];
  for(let i=0;i<path.length;i++){
    let prev;
    for(let j=0;j<=36;j++){
      for(const [y,z] of [path[i],path[(i+1)%path.length]]){
        const normal=i===16?[0,-1,0]:i===17?[0,0,-1]:
          new T.Vector3(0,y/(h*h),z/(w*w)).normalize();
        vertex(step(y,z,j/36),normal);
      }
      const k=p.length/3-2;
      if(j)f.push(prev,prev+1,k,k,prev+1,k+1);
      prev=k;
    }
  }
  for(const t of [0,1]){
    const N=new T.Vector3(t?1:-1,0,t?.94:.165).normalize();
    const a=vertex(step(0,0,t),N);
    for(const [y,z] of arc)vertex(step(y,z,t),N);
    for(let i=1;i<arc.length;i++)f.push(a,a+i+1-t,a+i+t);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(n,3));
  geo.setIndex(f);
  const edge=part(parent,geo,mat('spruce',0xefd09c));
  edge.name='Quarter-round spruce moulding';
  edge.userData.sawn=true;
}
