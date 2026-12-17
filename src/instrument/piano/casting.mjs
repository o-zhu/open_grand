// The edge by the wrestplank is low while the broad end rises to the
// hitch ledges. Split long triangles at each station before forming the
// casting. Interpolating only the corners would tilt the whole top plane.
import * as T from 'three';
import {sweepGeometry} from './web.mjs';
export const rise=.0468;
// Flat field between the raised ledges, measured normal to the board.
// Keep every bridge, hitch and upper bearing on its surveyed plane.
export const webThickness=.011;
export const fieldHeight=.7851+rise;
export const hitchBase=fieldHeight-webThickness+.0006;
export const landingHeight=fieldHeight-webThickness-.0035;
const start=.484,width=.188;
const t=x=>Math.min(1,Math.max(0,(x-start)/width));
export const level=x=>rise*t(x)*t(x)*(3-2*t(x));

// Extrusion gives every facet of a rolled edge a separate normal.
// Join the normals at matching vertices, leaving the flat face planar
// all the way to the tangent. Work in metres, before bending the web.
export function castEdges(geo){
  const {position:p,normal:n}=geo.attributes;
  const shared=new Map(),groups=[];
  for(let i=0;i<p.count;i++){
    const key=p.getX(i)+' '+p.getY(i)+' '+p.getZ(i);
    if(!shared.has(key))shared.set(key,[]);
    const normal=new T.Vector3().fromBufferAttribute(n,i);
    groups[i]=shared.get(key);
    groups[i].push(normal);
  }
  for(const [i,group] of groups.entries()){
    const face=new T.Vector3().fromBufferAttribute(n,i);
    const v=new T.Vector3();
    for(const a of group)if(face.dot(a)>.63)v.add(a);
    const cap=group.find(a=>Math.abs(a.y)>.99999);
    if(cap&&face.dot(cap)>.85)v.copy(cap);
    if(v.lengthSq())n.setXYZ(i,...v.normalize());
  }
  return geo;
}

export function plateLevel(geo){
  const {position:p,normal:n}=geo.attributes;
  const xyz=[],norm=[];
  const vertex=i=>[p.getX(i),p.getY(i),p.getZ(i),n.getX(i),n.getY(i),n.getZ(i)];
  function write(a){
    const [x,y,z,nx,ny,nz]=a,dx=6*rise/width*t(x)*(1-t(x));
    xyz.push(x,y+level(x),z);
    const u=nx-ny*dx,k=1/Math.hypot(u,ny,nz);
    norm.push(k*u,k*ny,k*nz);
  }
  function face(poly,i){
    if(poly.length<3)return;
    if(i>8){
      for(let j=1;j+1<poly.length;j++){write(poly[0]);write(poly[j]);write(poly[j+1]);}
      return;
    }
    const x=start+width*i/8;
    if(poly.every(a=>a[0]>=x))return face(poly,i+1);
    if(poly.every(a=>a[0]<=x))return face(poly,9);
    const before=[],after=[];
    let a=poly.at(-1);
    for(const b of poly){
      if((a[0]-x)*(b[0]-x)<0){
        const q=(x-a[0])/(b[0]-a[0]);
        const v=a.map((s,k)=>k===0?x:s+q*(b[k]-s));
        before.push(v);after.push(v);
      }
      if(b[0]<=x)before.push(b);
      if(b[0]>=x)after.push(b);
      a=b;
    }
    face(before,9);face(after,i+1);
  }
  if(geo.index)throw Error('Expect an unindexed plate');
  for(let i=0;i<p.count;i+=3)face([0,1,2].map(k=>vertex(i+k)),0);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(norm,3));
  return g;
}

// Rolled edge and a flared root where a raised hitch shelf meets the
// thinner part of the plate. Keep the contact plane under the wire fixed.
export function ledge(rows,id){
  // Match position and tangent across the breaks under both ribs.
  // The last run continues into the rim flange at C8. The opposite
  // end rolls down into the field under the tenor cloth.
  const seat=(z,x,a,u,b)=>[[x,a,z],[u,b,z]].map(p=>p.map(q=>q*.001));
  const lower=d=>seat(147+d,912-d,836.49,988-d,834.96);
  const upper=d=>seat(435+d,730,836.27,824-d*.3,833.86);
  const turn=20;
  if(id===24){
    // At A2 let the end die into the plate on a tangent, then
    // regain the full ledge before the first hitch. The lip starts
    // to turn a little sooner on the inside of the bend.
    const roll=Array.from({length:turn},(_,i)=>{
      const s=7.4*(i/(turn-1)-1);
      const rise=(h,span)=>T.MathUtils.lerp(831.87,h,T.MathUtils.smootherstep(s,-span,0));
      return seat(-425+s,2144-3.21*s+.004*s**4,rise(836.72,7.12),
        2207-.18*s-.23*s*s,rise(836.04,6.63));
    });
    rows.unshift(...roll);
  }else{
    const joint=id===53?lower:upper;
    rows.unshift(joint(0),joint(2));
  }
  if(id===71)rows.push(seat(695,637,836.35,704,834.27));
  else{
    const joint=id===24?lower:upper;
    rows.push(joint(-2),joint(0));
  }
  // Fair the two edges between the end sections. The leading edge can
  // only move towards the bridge so that it stays under the bar.
  function fair(side){
    const edge=rows.map(r=>r[side][0]);
    for(let k=0;k<9;k++){
      const prev=edge.slice();
      for(let i=id===24?turn:2;i<edge.length-2;i++){
        const [x,,z]=rows[i][side];
        const u=(z-rows[i-1][side][2])/(rows[i+1][side][2]-rows[i-1][side][2]);
        const projected=T.MathUtils.lerp(prev[i-1],prev[i+1],u);
        const next=T.MathUtils.lerp(prev[i],projected,.7);
        edge[i]=side?Math.max(x-.003,next):T.MathUtils.clamp(next,x-.012,x);
      }
    }
    return edge;
  }
  const lead=fair(0),edge=fair(1);
  // Ease the outboard shoulder into the web. A fixed-depth bevel
  // would leave a sharp crease wherever the ledge is shallow.
  const outer=[[.5,0],[2.25,.033],[4.08,.149],[5.49,.342],[7.08,.661],
    [8.62,.921],[9.58,.98],[9.82,.995]];
  const profiles=rows.map(([start,b],i)=>{
    const at=(p,x,y)=>new T.Vector3(p[0]+x,p[1]+y,p[2]);
    const slope=(b[1]-start[1])/(b[0]-start[0]);
    const plane=x=>[x,b[1]+slope*(x-b[0]),b[2]];
    const a=plane(lead[i]),end=plane(edge[i]);
    const foot=at(a,0,hitchBase-a[1]);
    const heel=at(end,.01211,hitchBase-end[1]);
    const depth=Math.max(.00016,end[1]-fieldHeight);
    return [foot,at(a,0,-.0043),at(a,.00051,-.0019),at(a,.00191,-.00052),
      at(a,.00397,0),...outer.map(([dx,t])=>at(end,.001*dx,-depth*t)),
      // Ease into the field with the same shallow draft on the high
      // and low shelves, including where the ledge crosses obliquely.
      ...[[10.06,.01],[11.59,-.01],[11.82,-.014],[11.97,-.072],[12.11,-.43]]
        .map(([dx,h])=>at(end,.001*dx,Math.min(.001*h,depth*.018)-depth)),heel,foot].reverse();
  });
  return sweepGeometry(profiles,true);
}
