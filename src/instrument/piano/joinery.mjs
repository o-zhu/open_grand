// Lay out the belly rail and the bearing faces against the inner wall
// of the actual bending form. All plan vectors below are (X, Z).
import * as T from 'three';
import {glue,boardFront} from './board-plan.mjs';
import {offsetRim} from './case-plan.mjs';
import {mat} from '../materials.mjs';
import {part,filled} from './parts.mjs';
import {rib} from './ribs.mjs';

export const shoulder=.897,soffit=.652;
const fore=.747,step=.815,seat=glue-.03,cheek=.066,wall=.111;
const maple=mat('spruce',0xe7bd92);
export const bearing=offsetRim(wall,fore);
const v=(x,z)=>new T.Vector2(x,z);

// Parameter k identifies an edge of the polyline plus its fraction.
// Include a closing edge only when a transverse cut is wanted.
export function cross(line,p,d,closed=false) {
  const hits=[];
  for(let i=0;i<line.length-(closed?0:1);i++){
    const a=line[i],b=line[(i+1)%line.length];
    const u=b.x-a.x,w=b.y-a.y,det=u*d.y-w*d.x;
    if(Math.abs(det)<1e-10)continue;
    const f=((p.x-a.x)*d.y-(p.y-a.y)*d.x)/det;
    if(f>=-1e-10&&f<1-1e-10){
      const q=a.clone().lerp(b,f);
      hits.push({k:i+f,q,t:d.dot(q)-d.dot(p)});
    }
  }
  return hits.sort((a,b)=>a.t-b.t);
}

function portion(path,lo,hi){
  const points=[lo.q];
  for(let i=Math.ceil(lo.k);i<hi.k;i++)
    if(path[i].distanceTo(lo.q)>.000045&&path[i].distanceTo(hi.q)>.000045)points.push(path[i]);
  points.push(hi.q);
  return points;
}
function section(path,x){
  if(x===fore)return [{q:path[0],k:0},{q:path.at(-1),k:path.length-1}];
  return cross(path,v(x,0),v(0,1));
}

// Make a band from a pair of corresponding arcs. Zipping the two
// polylines keeps even a very tight bend free of long fan triangles.
function band(parent,stock,name,paths,start,end,lo,hi) {
  const pos=[],norm=[],idx=[];
  const ends=paths.map((path,i)=>portion(path,start[i],end[i]));
  const data=ends.map(arc=>{
    let length=0;
    const s=arc.map((q,i)=>(length+=i?q.distanceTo(arc[i-1]):0));
    return s.map(u=>u/length);
  });
  const vertex=(p,y,n)=>{pos.push(p.x,y,p.y);norm.push(...n);return pos.length/3-1};
  const xyz=i=>new T.Vector3().fromArray(pos,3*i);
  function face(i,j,k){
    const d=xyz(i),N=new T.Vector3().fromArray(norm,3*i);
    if(xyz(j).sub(d).cross(xyz(k).sub(d)).dot(N)>0)idx.push(i,j,k);
    else idx.push(i,k,j);
  }
  for(const y of [lo,hi]){
    const N=[0,y===lo?-1:1,0];
    const [A,B]=ends.map(arc=>arc.map(p=>vertex(p,y,N)));
    let i=0,j=0;
    while(i+1<A.length||j+1<B.length){
      if((data[0][i+1]??Infinity)<(data[1][j+1]??Infinity))face(A[i],B[j],A[++i]);
      else face(A[i],B[j],B[++j]);
    }
  }
  function side(line,sign){
    let prev;
    for(const [i,p] of line.entries()){
      const D=v(0,0);
      if(i)D.add(p.clone().sub(line[i-1]).normalize());
      if(i+1<line.length)D.add(line[i+1].clone().sub(p).normalize());
      D.normalize().multiplyScalar(sign);
      const N=[D.y,0,-D.x],k=vertex(p,lo,N);
      vertex(p,hi,N);
      if(i){face(prev,prev+1,k);face(k,prev+1,k+1);}
      prev=k;
    }
  }
  side(ends[0],1);side(ends[1],-1);
  side(ends.map(arc=>arc[0]),-1);side(ends.map(arc=>arc.at(-1)),1);
  const geom=new T.BufferGeometry();
  geom.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geom.setAttribute('normal',new T.Float32BufferAttribute(norm,3));
  geom.setIndex(idx);
  const band=part(parent,geom,stock);band.name=name;
  return band;
}

function rail(parent,stock,name,a,b,x,lo,hi){
  const paths=[offsetRim(a,fore),offsetRim(b,fore)];
  const boundaries=paths.map(path=>section(path,x));
  return band(parent,stock,name,paths,boundaries.map(s=>s[0]),boundaries.map(s=>s[1]),lo,hi);
}

// From the front of the belly to the tail. The little straight on
// either cheek beds the board right into the corner of the case.
const lip=.0051,shelf=.026;
// Leave room for glue on the flanks. Each groove stops just beyond
// the sawn end, preserving the entire front face of the belly rail.
const allowance=.00028;
function front(d,half){
  const corner=z=>boardFront(z)+d;
  const points=[v(corner(-half),-half),v(corner(.382),.382)];
  for(let i=1;i<=40;i++){
    const z=.382+.272*i/40;points.push(v(corner(z),z));
  }
  points.push(v(corner(half),half));
  // Trim redundant stations at the inflection on the browser's grid.
  const result=[];
  for(const p of points){
    if(result.length>1){
      const a=result.at(-2).clone().multiplyScalar(1e5).round();
      const b=result.at(-1).clone().multiplyScalar(1e5).round().sub(a);
      const c=p.clone().multiplyScalar(1e5).round().sub(a);
      if(!b.cross(c))result.pop();
    }
    result.push(p);
  }
  return result;
}
function opening(d,cut){
  const edge=offsetRim(d,fore),half=edge.at(-1).y;
  return [...edge,...front(cut,half).reverse()];
}

// Fixed, parallel stations. Redistribute the pitch near the bell,
// the two nose bolts and the last two rim dowels. These are fitted
// estimates. The same 17 centre lines are passed to the modal solve.
const offsets=[558,688,824,958,1118,1279,1414,1554,1702,1863,2021,2156,2295,2434,2580,2717,2834];
function layout(parent){
  const path=opening(.096,.017);
  const d=v(.471,1).normalize(),n=v(-d.y,d.x);
  return offsets.map((mm,i)=>{
    const origin=v(mm*.001,0);
    const hits=cross(path,origin,d,true);
    if(hits.length!==2)throw Error('Ambiguous rib at '+mm);
    const width=.025;
    const ends=hits.map(h=>h.q);
    const mesh=rib(parent,mat('spruce',0xebc994),i+1,ends[0].toArray(),ends[1].toArray(),width,glue);
    return {d,n,origin,width,front:ends[0].x<fore,ends,mesh};
  });
}

// Cut each oblique rib housing in the lining. A narrow outer ledge
// stays intact all the way around. Its face stops short of every end.
function housing(parent,ribs){
  const land=.078;
  rail(parent,maple,'Glue ledge',cheek,land,fore,seat,glue);
  const paths=[offsetRim(land,fore),bearing];
  const gaps=[];
  for(const stock of ribs){
    const {origin,n,d,width,front}=stock;
    const cuts=[-1,1].map(s=>{
      const o=origin.clone().addScaledVector(n,s*(width*.5+allowance));
      return paths.map(path=>cross(path,o,d));
    });
    for(const side of (front?[-1]:[0,-1])){
      const [a,b]=cuts.map(rows=>rows.map(hits=>hits.at(side))).sort((a,b)=>a[0].k-b[0].k);
      pocket(parent,stock,side,{paths,a,b});
      gaps.push([a,b]);
    }
  }
  let left=paths.map(path=>({q:path[0],k:0}));
  function shoulderCut(right){
    if(right.some((p,i)=>p.k<=left[i].k))throw Error('Intersecting rib pockets');
    band(parent,maple,'Lining land',paths,left,right,seat,glue);
  }
  for(const [a,b] of gaps.sort(([a],[b])=>a[0].k-b[0].k)){
    shoulderCut(a);left=b;
  }
  shoulderCut(paths.map(path=>({q:path.at(-1),k:path.length-1})));
}

function face(x0,x1){
  const [a,b]=section(bearing,x0),[c,d]=section(bearing,x1);
  const wall=portion(bearing,d,b);
  // The last points at the tangent collapse onto one line when the
  // browser vertices are rounded to 10 micrometres.
  const row=p=>Math.round(p.y*1e5);
  return [...portion(bearing,a,c),...wall.filter((p,i)=>i===0||i===wall.length-1||
    row(p)!==row(wall[i-1])||row(p)!==row(wall[i+1]))];
}
function clip(points,f){
  const kept=[];
  let a=points.at(-1),da=f(a);
  for(const b of points){
    const db=f(b);
    if((da<0)!==(db<0))kept.push(a.clone().lerp(b,da/(da-db)));
    if(db>=0)kept.push(b);
    a=b;da=db;
  }
  return kept;
}

// Chisel the bottom of the notch to the rib running through it. The
// curved tail intercepts some ribs very obliquely. At those ends a
// flat cut to the depth of the tip would pass through the scallop.
function pocket(parent,{d,ends,mesh},side,{paths,a,b,polygon}){
  const from=ends.at(side),sign=side===0?1:-1;
  const along=p=>sign*(d.dot(p)-d.dot(from));
  const end=p=>along(p)+.00035;
  const {length,height}=mesh.userData.rib,p=mesh.geometry.attributes.position;
  const tip=height*.22+.00016;
  let stop,cut;
  if(paths){
    // Keep the arcs of the cut in register with the adjacent laminations
    // even where they are nearly straight on the 10 µm grid.
    const back=[a,b].map(([{q:r},{q:s}])=>r.clone().lerp(s,end(r)/(end(r)-end(s))));
    const [u,w]=back.map((q,k)=>({q,k}));
    stop=band(parent,maple,'Lining stop',[paths[0],back],[a[0],u],[b[0],w],seat,glue);
    cut=band(parent,maple,'Lining socket',[back,paths[1]],[u,a[1]],[w,b[1]],seat,glue-tip);
  }else{
    stop=filled(parent,maple,clip(polygon,p=>-end(p)),seat,glue-seat,0);
    cut=filled(parent,maple,clip(polygon,end),seat,glue-seat-tip,0);
    stop.name='Belly rail stop';cut.name='Belly rail socket';
  }
  for(const part of [stop,cut])part.userData.socket={rib:mesh.name,side};
  const pos=cut.geometry.attributes.position;
  const axial=i=>along(v(pos.getX(i),pos.getZ(i)));
  let run=0;
  for(let i=0;i<pos.count;i++)run=Math.max(run,axial(i));
  // Include the first station beyond the mouth. Between stations
  // the scallop is linear. Leave at least 0.12 mm below each facet.
  let slope=0,last=Infinity;
  for(let i=0;i<p.count;i++){
    const t=length/2+sign*p.getX(i);
    if(t>run)last=Math.min(last,t);
  }
  for(let i=0;i<p.count;i++){
    const t=length/2+sign*p.getX(i);
    if(t>1e-6&&t<=last)slope=Math.max(slope,(-p.getY(i)-tip+.00012)/t);
  }
  for(let i=0;i<pos.count;i++){
    if(pos.getY(i)+cut.position.y>seat+.001)pos.setY(i,pos.getY(i)-slope*axial(i));
  }
  cut.geometry.computeVertexNormals();
}

function railStock(parent,ribs){
  // Above the keybed's rear bearing is a full-width scarf. Below it
  // the rail steps back to allow withdrawal of the complete action.
  const broad=face(fore,shoulder);
  filled(parent,maple,broad,.679,seat-.679,0).name='Crossblock';
  filled(parent,mat('spruce',0xe1b88c),face(step,shoulder),.624,.055,0).name='Crossblock heel';
  // The front of the belly projects over the back action. Only the
  // narrow, rebated edge touches the board. The rest clears the ribs
  // so that even the short treble bridge has room to vibrate.
  const half=.7735-cheek,edge=front(lip,half);
  const block=[...edge,v(fore,half),v(fore,-half)];
  filled(parent,maple,block,.763,seat-.763,0).name='Belly rail';
  const top=[...edge,v(fore,half),v(fore,.7735-wall),
    ...front(shelf,.7735-wall).reverse(),v(fore,-.7735+wall),v(fore,-half)];
  let lands=[top];
  for(const stock of ribs.filter(r=>r.front)){
    const {origin,n,width}=stock;
    const side=sign=>p=>sign*(n.dot(p)-n.dot(origin))-width*.5-allowance;
    const left=side(1),right=side(-1);
    const polygon=clip(clip(top,p=>-left(p)),p=>-right(p));
    pocket(parent,stock,0,{polygon});
    lands=lands.flatMap(p=>[clip(p,left),clip(p,right)]).filter(p=>p.length>=3);
  }
  for(const p of lands)filled(parent,maple,p,seat,glue-seat,0).name='Belly rail land';
}
export function joinery(parent){
  const ribs=layout(parent);
  parent.userData.opening=opening(wall,shelf).map(p=>p.toArray());
  rail(parent,maple,'Inner lamination',cheek,wall,fore,.679,seat);
  // Subtle longitudinal glue lines on the exposed underside divide the
  // stock and share its datum.
  const lines=[cheek,.0709,.07126,.07635,.07671,.0875,.08788,.0992,.09958,wall];
  const joint=mat('spruce',0xb87e50);
  const hues=[0xf1d1af,0xe8c198,0xf1caa1,0xe3b88d,0xecc89f];
  for(let i=1;i<lines.length;i++){
    rail(parent,i%2?mat('spruce',hues[(i-1)/2]):joint,i%2?'Laminated lining':'Lining joint',
      lines[i-1],lines[i],step,soffit,.679);
  }
  housing(parent,ribs);
  railStock(parent,ribs);
}
