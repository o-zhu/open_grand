import {Vector2} from 'three';

// An ear almost tangent to a bore can turn inside out on the 10 µm
// grid. Triangulating the snapped plan alone can do the same to the
// original. Swap only interior diagonals, keeping both windings valid
// without moving any point on the perimeter or the drilled rims.
export function repairTriangulation(raw,faces){
  const grid=raw.map(p=>p.clone().multiplyScalar(1e5).round());
  const positive=(a,b,c)=>(b.x-a.x)*(c.y-a.y)>(b.y-a.y)*(c.x-a.x);
  const valid=([i,j,k])=>positive(raw[i],raw[j],raw[k])&&positive(grid[i],grid[j],grid[k]);
  for(const [i,face] of faces.entries()){
    if(valid(face))continue;
    for(let j=0;j<3;j++){
      const a=face[j],b=face[(j+1)%3],c=face[(j+2)%3];
      const other=faces.findIndex(f=>f!==face&&f.includes(a)&&f.includes(b));
      if(other<0)continue;
      const d=faces[other].find(k=>k!==a&&k!==b);
      const left=[a,d,c],right=[b,c,d];
      if(!valid(left)||!valid(right))continue;
      faces[i]=left;
      faces[other]=right;
      break;
    }
    if(!valid(faces[i]))throw Error('Plane folds at triangle '+i);
  }
}

// A fan of long, thin triangles on a broad flat panel is sensitive
// to a few micrometres of rounding, particularly on a tilted desk.
// Swap internal diagonals if the poorest triangle improves. Locked
// boundary edges and holes have no neighbour to swap with.
export function relaxTriangles(points,faces){
  const score=(a,b,c)=>{
    const p=points[a],q=points[b],r=points[c];
    const cross=(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x);
    return cross/(p.distanceToSquared(q)+q.distanceToSquared(r)+r.distanceToSquared(p));
  };
  const count=points.length;
  for(let pass=0;pass<faces.length;pass++){
    let changes=0;
    const next=new Map();
    for(const [i,q] of faces.entries()){
      for(let j=0;j<3;j++){
        const a=q[j],b=q[(j+1)%3],c=q[(j+2)%3];
        const k=next.get(b*count+a);
        if(k===undefined)continue;
        const f=faces[k],d=f.find(p=>p!==a&&p!==b);
        const prior=Math.min(score(a,b,c),score(b,a,d));
        if(Math.min(score(a,d,c),score(b,c,d))>prior+1e-10){
          for(let t=0;t<3;t++)next.delete(f[t]*count+f[(t+1)%3]);
          faces[i]=[a,d,c];faces[k]=[b,c,d];changes++;
          break;
        }
      }
      if(faces[i]===q)for(let j=0;j<3;j++)next.set(q[j]*count+q[(j+1)%3],i);
    }
    if(!changes)return;
  }
  throw Error('Could not regularise panel faces');
}

// Extrusions duplicate each cap vertex. Weld in XY only for the first
// draw group so the rolled sides keep their own normals and UVs.
export function repairCaps(geo){
  const {position:p,normal:n,uv}=geo.attributes,limit=geo.groups[0].count;
  const ids=new Map(),sources=[],raw=[],faces=[];
  const id=i=>{
    const x=p.getX(i),y=p.getY(i),key=x+' '+y;
    if(!ids.has(key)){
      ids.set(key,raw.length);raw.push(new Vector2(x,y));
      sources.push([x,y,uv.getX(i),uv.getY(i)]);
    }
    return ids.get(key);
  };
  for(let i=0;i<limit;i+=3)if(n.getZ(i)>.9999){
    faces.push([id(i),id(i+1),id(i+2)]);
  }
  relaxTriangles(raw,faces);
  // Apply the same diagonals, in reverse order, to the other cap.
  let j=0,kPositive=0;
  for(let i=0;i<limit;i+=3){
    const dir=n.getZ(i);
    if(Math.abs(dir)<.9999)continue;
    const tri=faces[dir>0?kPositive++:j++];
    for(let k=0;k<3;k++){
      const [x,y,u,v]=sources[tri[dir>0?k:2-k]];
      p.setXY(i+k,x,y);uv.setXY(i+k,u,v);
    }
  }
  return geo;
}
