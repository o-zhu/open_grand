// Workshop coordinates in mm, prior to the plate lift. Follow the
// intersection of two triangulated patterns, including the draft on a
// curved rib and any rise or fall of the bed below it.
import {Box3,Vector3,Matrix3,Triangle,Ray} from 'three';

function tree(rows){
  const box=new Box3();
  for(const q of rows)box.union(q.box);
  if(rows.length<=10)return {box,rows};
  const size=box.getSize(new Vector3());
  const axis=size.x>=size.y&&size.x>=size.z?'x':size.y>=size.z?'y':'z';
  rows.sort((a,b)=>a.mid[axis]-b.mid[axis]);
  const half=rows.length>>1;
  return {box,left:tree(rows.slice(0,half)),right:tree(rows.slice(half))};
}
export function facets(mesh,grid=0,skin=Infinity){
  mesh.updateMatrix();
  const {index,attributes:{position,normal}}=mesh.geometry;
  const points=[],normals=[],triangles=[];
  const basis=new Matrix3().getNormalMatrix(mesh.matrix);
  for(let j=0;j<position.count;j++){
    points.push(new Vector3().fromBufferAttribute(position,j).applyMatrix4(mesh.matrix).multiplyScalar(1000));
    if(grid)points[j].multiplyScalar(1/grid).round().multiplyScalar(grid);
    normals.push(new Vector3().fromBufferAttribute(normal,j).applyMatrix3(basis).normalize());
  }
  for(let j=0;j<(index?.count??position.count);j+=3){
    const ids=[j,j+1,j+2].map(i=>index?index.getX(i):i);
    if(ids[0]>=skin)continue;
    const v=ids.map(i=>points[i]),n=ids.map(i=>normals[i]);
    const tri=new Triangle(...v),dir=tri.getNormal(new Vector3());
    const box=new Box3().setFromPoints(v);
    triangles.push({mesh,tri,v,n,dir,box,offset:j,mid:box.getCenter(new Vector3())});
  }
  return tree(triangles);
}

// The drilled flats and the outside roll are a single surface.
// Trace their shared contours without adding another internal seam.
export function joinSkins(a,b){
  return {left:a,right:b,box:a.box.clone().union(b.box)};
}

export function normalAt(face,p){
  const b=face.tri.getBarycoord(p,new Vector3());
  const [u,v,w]=face.n;
  return u.clone().multiplyScalar(b.x).addScaledVector(v,b.y).addScaledVector(w,b.z).normalize();
}

// Look for the skin containing a proposed point of tangency. Test
// both directions over a short distance to follow a nearby bevel.
export function project(root,p,n,reach){
  const origin=p.clone().addScaledVector(n,reach);
  const ray=new Ray(origin,n.clone().negate()),q=new Vector3();
  let depth=reach*2,out;
  const range=new Box3().setFromPoints([origin,p.clone().addScaledVector(n,-reach)]);
  function visit(node){
    if(!node.box.intersectsBox(range))return;
    if(!node.rows){visit(node.left);visit(node.right);return;}
    for(const face of node.rows){
      if(n.dot(face.dir)<.40||!ray.intersectTriangle(...face.v,true,q))continue;
      const d=origin.distanceTo(q);
      if(d<=depth){depth=d;out={p:q.clone(),n:normalAt(face,q),
        mesh:face.mesh,offset:face.offset,weights:face.tri.getBarycoord(q,new Vector3()).toArray()};}
    }
  }
  visit(root);
  return out;
}

// Clip a triangle to the other's plane. An edge shared by adjacent
// sweeps is already continuous and needs no additional iron.
function cut(face,plane,t){
  const d=face.v.map(p=>{
    const s=p.clone().sub(plane.v[0]).dot(plane.dir);
    return Math.abs(s)<1e-8?0:s;
  });
  if(Math.min(...d)>=0||Math.max(...d)<=0)return;
  const points=[];
  for(let i=0;i<3;i++){
    const j=(i+1)%3;
    if(!d[i])points.push(face.v[i]);
    else if(d[i]*d[j]<0)points.push(face.v[i].clone().lerp(face.v[j],d[i]/(d[i]-d[j])));
  }
  return points[0].dot(t)<points[1].dot(t)?points:points.reverse();
}
function contact(a,b,limit){
  const t=a.dir.clone().cross(b.dir);
  if(t.lengthSq()<limit)return;
  t.normalize();
  const u=cut(a,b,t);
  if(!u)return;
  const v=cut(b,a,t);
  if(!v)return;
  const p=u[0].dot(t)>v[0].dot(t)?u[0]:v[0],q=u[1].dot(t)<v[1].dot(t)?u[1]:v[1];
  if(q.dot(t)-p.dot(t)>1e-6)return {a,b,p,q,t,length:p.distanceTo(q)};
}
export function intersections(A,B,limit,accept){
  function visit(a,b){
    if(!a.box.intersectsBox(b.box))return;
    if(!a.rows){visit(a.left,b);visit(a.right,b);return;}
    if(!b.rows){visit(a,b.left);visit(a,b.right);return;}
    for(const f of a.rows)for(const g of b.rows)if(f.box.intersectsBox(g.box)){
      const e=contact(f,g,limit);
      if(e)accept(e);
    }
  }
  visit(A,B);
}
export function paths(A,B){
  const segments=[];
  intersections(A,B,.055,e=>segments.push(e));
  const keys=new Map();
  const vertex=p=>{
    const key=p.clone().multiplyScalar(1e5).round().toArray().join();
    if(!keys.has(key))keys.set(key,{head:[],tail:[]});
    return keys.get(key);
  };
  for(const e of segments){
    e.start=vertex(e.p);e.start.head.push(e);
    e.end=vertex(e.q);e.end.tail.push(e);
  }
  // Each isolated loop has an arbitrary start. Open runs must be
  // traced first, or a short segment can be left out near a junction.
  const runs=[];
  for(const e of segments){
    const h=e.end.head;
    if(h.length!==1||e.end.tail.length!==1||h[0].t.dot(e.t)<.47)continue;
    e.next=h[0];e.next.prev=e;
  }
  for(const first of segments.toSorted((a,b)=>Number(!!a.prev)-Number(!!b.prev))){
    if(first.used)continue;
    const path=[];
    let length=0;
    for(let e=first;e&&!e.used;e=e.next){
      e.used=true;path.push(e);e.arc=length;length+=e.length;
    }
    if(length>1)runs.push({path,length,loop:path.at(-1).next===first});
  }
  return runs;
}

export function at(run,distance){
  const {path,length,loop}=run;
  const d=loop?(distance%length+length)%length:Math.max(0,Math.min(length,distance));
  let l=0,h=path.length;
  while(l+1<h){
    const j=(l+h)>>1;
    if(path[j].arc<=d)l=j;else h=j;
  }
  const e=path[l],p=e.p.clone().lerp(e.q,(d-e.arc)/e.length);
  return {p,n:normalAt(e.a,p),m:normalAt(e.b,p),a:e.a.dir,b:e.b.dir};
}
