// The top and foot of a strut follow different splines. At a crossing
// stop each spline short of the common centre. Pair the two sides of
// adjacent struts, then sweep the corner between them with the very same
// section. This leaves a continuous arris, including in the acute forks.
import * as T from 'three';
import {part} from './parts.mjs';
import {relaxTriangles} from './triangulation.mjs';

const {hypot,atan2}=Math;

// Cubic with zero slope at a change of direction. The shoulders of
// the casting roll softly down to the flat portion of the hitch plate.
function path(points,waisted){
  const n=points.length,arc=[0];
  for(let i=1;i<n;i++){
    const [x,z]=points[i],p=points[i-1];
    arc.push(arc[i-1]+Math.hypot(x-p[0],z-p[1]));
  }
  function tangent(i,c){
    const lo=Math.max(i-1,0),hi=Math.min(i+1,n-1);
    const slope=(a,b)=>(points[b][c]-points[a][c])/(arc[b]-arc[a]);
    if(i===lo||i===hi)return slope(lo,hi);
    const a=slope(lo,i),b=slope(i,hi);
    return a*b<=0?0:2*a*b/(a+b);
  }
  const trail=[points[0]];
  for(let i=1;i<n;i++){
    const span=arc[i]-arc[i-1],a=points[i-1],b=points[i];
    // A short run in plan can still rise almost vertically. Refine
    // where the tangent turns, including the last few mm into a fork.
    const lo=a.map((_,k)=>span*tangent(i-1,k)),hi=a.map((_,k)=>span*tangent(i,k));
    const at=t=>a.map((q,k)=>q+(b[k]-q)*t*t*(3-2*t)+t*(1-t)*((1-t)*lo[k]-t*hi[k]));
    function refine(l,r,p,q){
      const t=(l+r)/2,mid=at(t);
      const d=Math.hypot(q[0]-p[0],q[1]-p[1]);
      const deflection=Math.hypot(...mid.slice(0,3).map((c,k)=>c-.5*(p[k]+q[k])));
      const lower=Math.abs(mid[3]-.5*(p[3]+q[3]));
      const steep=d>.00029&&(lower>.000031||waisted&&Math.abs(q[3]-p[3])>.00081);
      if(steep||(Math.hypot(d,q[2]-p[2])>.00022&&deflection>Math.min(.00004,.009*d))){
        refine(l,t,p,mid);
        refine(t,r,mid,q);
      }else trail.push(q);
    }
    const count=span<.005?1:Math.max(6,Math.ceil(span/.05));
    for(let j=1;j<=count;j++)refine((j-1)/count,j/count,trail.at(-1),j===count?b:at(j/count));
  }
  return trail;
}

// Compute the shading frame from the two surface tangents. Area-weighted
// normals pull a highlight toward the long triangles on either side of a
// tight bend, especially where two different radii meet.
export function sweep(g,material,rows,name,closed=false,ends){
  const model=part(g,sweepGeometry(rows,closed,ends),material);
  model.name=name;
  return model;
}

// Turn the free rim of a rail onto its end plane. Scale a succession
// of profiles around a point inside the web. Keep the rake in plan
// (the bearing below the cloth is oblique) and leave the working face
// between the rolls untouched. Distances in metres.
export function rolledStock(rows,radius,{height=.5,fan=true}={}){
  function end(a,b){
    const box=new T.Box3().setFromPoints(a);
    const span=box.getSize(new T.Vector3());
    // A tall section can have its furthest point directly above
    // the first one. Measure across the section in plan.
    const reach=v=>Math.hypot(v.x-a[0].x,v.z-a[0].z);
    const wide=a.reduce((q,v)=>reach(v)>reach(q)?v:q);
    const across=wide.clone().sub(a[0]).setY(0).normalize();
    const depths=a.map(v=>v.dot(across));
    const lo=Math.min(...depths),hi=Math.max(...depths);
    const x0=(lo+hi)*.5,y0=box.min.y+span.y*height;
    const into=new T.Vector3(across.z,0,-across.x);
    const length=Math.abs(into.dot(b[0].clone().sub(a[0])));
    const r=Math.min(.84*length,radius);
    const sx=Math.min(.31,2*r/(hi-lo)),sy=Math.min(.31,2*r/span.y);
    return Array.from({length:7},(_,j)=>{
      const angle=j*Math.PI/12;
      const t=r*(1-Math.cos(angle))/length;
      return a.map((p,i)=>{
        const d=across.clone().multiplyScalar((x0-depths[i])*sx);
        d.y=(y0-p.y)*sy;
        return p.clone().lerp(b[i],t).addScaledVector(d,1-Math.sin(angle));
      });
    });
  }
  const rings=[...end(rows[0],rows[1]),...rows.slice(1,-1),...end(rows.at(-1),rows.at(-2)).reverse()];
  return stockGeometry(rings,fan);
}

export function stockGeometry(rows,fan=true){
  const geo=sweepGeometry(rows,true,[0,rows.length-1],fan);
  // Carry the planar cap normal onto its coincident last ring.
  const n=rows[0].length,normal=geo.attributes.normal,offset=n*rows.length;
  for(const [end,cap] of [[0,offset],[offset-n,offset+n-Number(!fan)]]){
    for(let j=0;j<n;j++)normal.setXYZ(end+j,normal.getX(cap),normal.getY(cap),normal.getZ(cap));
  }
  return geo;
}
export function sweepGeometry(rows,closed=false,ends=closed?[0,rows.length-1]:[],ribEnds=false){
  const pos=[],norm=[],ids=[],n=rows[0].length;
  const direction=(p,q)=>new T.Vector3().subVectors(q,p).normalize();
  const tangent=(p,q,r)=>direction(p,q).add(direction(q,r)).normalize();
  for(const [i,row] of rows.entries()){
    const before=rows[Math.max(0,i-1)],after=rows[Math.min(rows.length-1,i+1)];
    for(const [j,v] of row.entries()){
      const along=tangent(before[j],v,after[j]);
      const across=tangent(row[j-1]??(closed?row[n-2]:v),v,row[j+1]??(closed?row[1]:v));
      const normal=across.cross(along).normalize();
      pos.push(...v);norm.push(...normal);
      const k=i*n+j;
      if(i&&j)ids.push(k-n-1,k-n,k,k-n-1,k,k-1);
    }
  }
  // Close only the free ends. A cap keeps its planar normal along the
  // break. Project each section onto its own plane before triangulation
  // so a concave profile does not acquire a fan across the recess.
  for(const end of ends){
    const row=rows[end].slice(0,-1),offset=pos.length/3;
    const normal=new T.Vector3();
    for(const [i,a] of row.entries()){
      const b=row[(i+1)%row.length];
      normal.add(a.clone().sub(row[0]).cross(b.clone().sub(row[0])));
    }
    normal.normalize().multiplyScalar(end?1:-1);
    const u=normal.clone().cross(new T.Vector3(0,1,0)).normalize();
    const v=normal.clone().cross(u);
    const outline=row.map(q=>{
      pos.push(...q);norm.push(...normal);
      return new T.Vector2(u.dot(q),v.dot(q));
    });
    if(ribEnds){
      // The draft of a bar changes very slowly. Long ear triangles
      // between three almost collinear points on its flank can flip
      // after packing. Look out from the core of the section instead.
      const center=row.reduce((p,q)=>p.add(q),new T.Vector3()).divideScalar(row.length);
      const k=pos.length/3;
      pos.push(...center);norm.push(...normal);
      for(let i=0;i<row.length;i++){
        const a=offset+i,b=offset+(i+1)%row.length;
        ids.push(k,end?a:b,end?b:a);
      }
    }else{
      const faces=T.ShapeUtils.triangulateShape(outline,[]);
      // Long collinear rails and shallow returns produce slivers at
      // the end of the sweep. Keep every boundary point on the roll.
      relaxTriangles(outline,faces);
      for(const face of faces)for(const j of face)ids.push(offset+j);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(norm,3));
  geo.setIndex(ids);
  return geo;
}

// One side of the dressed top, slight draft, flared foot and round
// underside. Fractions across the section and millimetres below/above
// the two moving surfaces. Keep the arris thin even on a wide branch.
const section=[
  [.43,0],[.596,0],[.704,-.163],[.793,-.68],[.841,-1.57],
  [.85,-3.4],[.876,9.2],[.912,6.1],[.984,4.06],[1,2.72],
  [1,2.11],[.987,1.58],[.945,1.02],[.834,.31],[.656,.018],[.49,0]
];
function side([x,z,h,b,w],dx,dz){
  const scale=.001*Math.min(1,(h-b)/.017);
  return section.map(([f,d],i)=>new T.Vector3(x-w*f*dz,(i<6?h:b)+d*scale,z+w*f*dx));
}

// Give the foot of a raised bolt its own lighting samples. A single
// fan from below the bolt would interpolate the shadow of the shank
// out to the tips of all four arms. Retain the port edges exactly.
function seatFaces(flat,normal,seat){
  const faces=[],length=flat.length/3;
  for(const level of [0,1]){
    const outer=[],ids=[],ring=[];
    const [x,y,z]=flat.slice(3*level,3*level+3);
    for(let j=level+2;j<length;j+=2){
      outer.push(new T.Vector2(flat[3*j],flat[3*j+2]));
      ids.push(j);
    }
    const next=v=>{
      ids.push(flat.length/3);
      flat.push(v.x,y,v.y);
      normal.push(0,level?-1:1,0);
      return ids.length-1;
    };
    for(let i=0;i<72;i++){
      const a=i*Math.PI/36,r=level?.0123:seat-.00072;
      const v=new T.Vector2(x+r*Math.cos(a),z+r*Math.sin(a));
      next(v);ring.push(v);
    }
    const tris=T.ShapeUtils.triangulateShape(outer,[ring]);
    const plan=[...outer,...ring];
    // The two long arms pick up light again clear of the washer.
    // Insert receivers only in the flat, always inside its boundary.
    for(const sign of [-1,1])for(const d of [20,24,30,39,52,70]){
      const v=new T.Vector2(x+sign*d*.001,z);
      const side=(a,b)=>plan[a].clone().sub(v).cross(plan[b].clone().sub(v));
      const k=tris.findIndex(([a,b,c])=>side(a,b)>=0&&side(b,c)>=0&&side(c,a)>=0);
      if(k<0)continue;
      const [a,b,c]=tris[k],j=next(v);
      plan.push(v);
      tris.splice(k,1,[a,b,j],[b,c,j],[c,a,j]);
    }
    relaxTriangles(plan,tris);
    for(const [a,b,c] of tris)faces.push(ids[a],ids[level?b:c],ids[level?c:b]);
    for(let i=0;i<ring.length;i++){
      const a=ids[outer.length+i],b=ids[outer.length+(i+1)%ring.length];
      faces.push(level,level?a:b,level?b:a);
    }
  }
  return faces;
}

// Spokes point outwards and are specified in plan. Use the two rim
// tangents as a quadratic control polygon for each fillet. For a through
// run there is no corner, and a single straight segment suffices.
export function junction(g,mat,x,z,h,b,rays,name,seat=0,bearing){
  const ports=rays.map(([dx,dz,width,trim])=>{
    const d=hypot(dx,dz),u=dx/d,v=dz/d;
    const end=[x+u*trim,z+v*trim,h,b,width];
    const guide=[end[0]+u*.004,end[1]+v*.004,h,b,width];
    return {u,v,trim,end,guide,angle:atan2(v,u)};
  });
  const ordered=ports.toSorted((a,b)=>a.angle-b.angle);
  const flat=[x,h,z,x,b,z],normal=[0,1,0,0,-1,0];
  let idx=[];
  for(const [i,p] of ordered.entries()){
    const q=ordered[(i+1)%ordered.length];
    const A=side(p.end,p.u,p.v),B=side(q.end,-q.u,-q.v);
    const den=p.u*q.v-p.v*q.u;
    const cross=Math.abs(den)>.065;
    const mid=A.map((a,j)=>{
      const d=B[j].clone().sub(a);
      // Distance back along the first strut to the intersection.
      return cross?a.clone().addScaledVector(new T.Vector3(p.u,0,p.v),(d.x*q.v-d.z*q.u)/den):
        a.clone().lerp(B[j],.5);
    });
    // On the outside of an elbow shorten the blend, so the return
    // rounds the outside corner without cutting across the joint.
    const bend=den<-.065?.82:0;
    const through=seat>0&&p.u*q.u<0;
    // The inside of a narrow Y can turn through most of its angle in
    // the middle tenth of the run. Put extra rings across that turn.
    const narrow=cross&&p.u*q.u+p.v*q.v>.72;
    const extend=bearing&&Math.max(p.v,q.v)>.85;
    const n=extend?(cross?52:112):through?96:narrow?36:cross?10:1;
    const arc=Array.from({length:n+1},(_,k)=>A.map((a,j)=>{
      const u=2*k/n-1;
      const t=narrow&&!through?.5+.25*u*(1+u*u):k/n;
      return a.clone().lerp(mid[j],bend).multiplyScalar((1-t)**2)
        .addScaledVector(mid[j],2*t*(1-t)).addScaledVector(B[j].clone().lerp(mid[j],bend),t*t);
    }));
    if(bend){arc.unshift(A);arc.push(B)}
    // Flare both cheeks around the nose bolt and carry the
    // draft of the knuckle all the way to the foot.
    if(through){
      const centre=arc[n/2][0].z-z;
      for(const row of arc){
        const top=row[0].z;
        const r=(row[0].x-x)/.054;
        const w=Math.max(0,1-r*r)**4;
        for(const point of row)
          point.z+=w*(Math.sign(centre)*seat-centre-.29*(point.z-top));
      }
    }
    // Swell both flanks of the bass junction around the pivot.
    // A quartic blend between the rail and a circular seat has
    // zero curvature at the two limits. Preserve the draft across
    // each row and fade the displacement to zero at the ports.
    if(extend)for(const [i,row] of arc.entries()){
      const [a,b]=bearing,crest=row[0].clone();
      const taper=T.MathUtils.smootherstep(Math.min(i,n-i)/n,0,.22);
      for(const v of row){
        const dx=v.x-a,dz=v.z-b,r=hypot(dx,dz);
        const reach=.01422+.89*hypot(v.x-crest.x,v.z-crest.z);
        const gap=reach-r;
        const roll=cross?.0096:.0148;
        if(gap<=-roll)continue;
        const t=(gap+roll)/(2*roll);
        const out=gap>=roll?gap:roll*t**3*(2-t);
        v.x+=dx*out/r*taper;
        v.z+=dz*out/r*taper;
      }
    }
    // The side runs inward along p, then outward on q.
    sweep(g,mat,arc.toReversed(),name+' fillet');
    // Match the rib's unbroken top and bottom edges across each port.
    // A redundant midpoint here used to leave a T junction at each end.
    for(const row of arc){
      const j=flat.length/3;
      flat.push(...row[0],...row.at(-1));normal.push(0,1,0,0,-1,0);
      if(!seat&&j>2)idx.push(0,j,j-2,1,j-1,j+1);
    }
  }
  if(seat)idx=seatFaces(flat,normal,seat);
  else idx.push(0,2,flat.length/3-2,1,flat.length/3-1,3);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(flat,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(normal,3));
  geo.setIndex(idx);
  part(g,geo,mat).name=name+' joint';
  return ports;
}

export function rib(g,mat,name,rows,start,end,dress){
  const line=path([...(start?[start.end,start.guide]:[]),...rows,...(end?[end.guide,end.end]:[])],!!dress);
  const rings=line.map((row,i)=>{
    const a=line[Math.max(0,i-1)],c=line[Math.min(i+1,line.length-1)];
    const x=c[0]-a[0],z=c[1]-a[1],d=hypot(x,z);
    const [u,v]=i===0&&start?[start.u,start.v]:i===line.length-1&&end?[-end.u,-end.v]:[x/d,z/d];
    const half=side(row,u,v),other=side(row,-u,-v);
    if(dress)for(const edge of [half,other])dress(edge,row);
    return [...half,...other.reverse(),half[0]];
  });
  const ends=[];
  if(!start)ends.push(0);
  if(!end)ends.push(rings.length-1);
  part(g,sweepGeometry(rings,true,ends,true),mat).name=name+' rib';
}
