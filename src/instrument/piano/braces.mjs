// Five radial spruce braces. Each has a plumb saw cut at the belly
// rail, a scribed end at the laminated rim and eased long arrises.
// Unlike a rectangular extrusion, a shallow scarf can span several
// hundred millimetres of the straight side.
import * as T from 'three';
import {mat} from '../materials.mjs';
import {part} from './parts.mjs';
import {sweepGeometry} from './web.mjs';
import {cross,bearing,shoulder,soffit} from './joinery.mjs';
import {noseBores,braceTop} from './plate-bores.mjs';

const target=.047637,height=braceTop-soffit,round=.0024;
const fromStud=(z,p)=>[z,(p.z-z)/(p.x-shoulder)];
const layout=[[-.569,-.125],fromStud(-.459,noseBores[0]),[-.349,.093],
  fromStud(-.239,noseBores[1]),[-.117,.688]];

function scribe([z,slope],width){
  const dir=new T.Vector2(1,slope).normalize(),normal=new T.Vector2(-dir.y,dir.x);
  const origin=new T.Vector2(shoulder,z);
  const half=width*.5,mid=half-round;
  const along=v=>cross(bearing,origin.clone().addScaledVector(normal,v),dir).at(-1);
  const left=along(-half),right=along(half);
  if(left.k>=right.k||left.t<=0)throw Error('Invalid brace cut');
  // Include every break in the actual inner wall, and a finer sampling
  // through the small radius. No square corner is left through the case.
  const grid=[0];
  for(let i=0;i<=6;i++){
    const v=mid+round*Math.sin(Math.PI*i/12);
    grid.push(v,-v);
  }
  for(let i=Math.ceil(left.k);i<right.k;i++){
    const v=bearing[i].clone().sub(origin).dot(normal);
    if(!grid.some(p=>Math.abs(p-v)<.00005))grid.push(v);
  }
  // The end faces are plumb. Each pair of side edges can thus use
  // the same abscissa at both top and bottom.
  const length=along(0).t;
  const stations=grid.sort((a,b)=>a-b).map(v=>{
    const t=Math.max(0,Math.abs(v)-mid)/round;
    const c=Math.sqrt(Math.max(0,1-t*t));
    return {v,start:slope*v,end:along(v).t,h:height*.5-round*(1-c),nz:Math.sign(v)*t,ny:c};
  });
  return {stations,dir,origin,length};
}

function surface({stations,dir,length}){
  const p=[],n=[],idx=[];
  const add=(point,N)=>{p.push(...point);n.push(...N);return p.length/3-1};
  const v=i=>new T.Vector3().fromArray(p,i*3);
  const tri=(i,j,k)=>{
    const a=v(i),N=new T.Vector3().fromArray(n,i*3);
    if(v(j).sub(a).cross(v(k).sub(a)).dot(N)>0)idx.push(i,j,k);else idx.push(i,k,j);
  };
  function face(a,b,c,d,N){
    const k=add(a,N);add(b,N);add(c,N);add(d,N);
    tri(k,k+1,k+2);tri(k,k+2,k+3);
  }
  const point=(q,end,side)=>new T.Vector3((end?q.end:q.start)-length/2,side*q.h,q.v);
  for(const side of [-1,1]){
    let last;
    for(const q of stations){
      const N=[0,q.ny*side,q.nz];
      const a=add(point(q,0,side),N),b=add(point(q,1,side),N);
      if(last!==undefined){
        const j=q.ny>0?b:last+1;
        if(j===b){tri(b,a,last);tri(b,last,last+1);}
        else {tri(last,b,a);tri(last,last+1,b);}
      }
      last=a;
    }
    const edge=stations.at(side<0?0:-1);
    face(point(edge,0,1),point(edge,1,1),point(edge,1,-1),point(edge,0,-1),[0,0,side]);
  }
  for(let j=1;j<stations.length;j++){
    const a=stations[j-1],b=stations[j];
    const N=new T.Vector3(b.v-a.v,0,a.end-b.end).normalize();
    face(point(a,1,1),point(a,1,-1),point(b,1,-1),point(b,1,1),N);
    face(point(a,0,1),point(a,0,-1),point(b,0,-1),point(b,0,1),[-dir.x,0,dir.y]);
  }
  // Compute the actual enclosed volume including the sloping ends.
  let volume=0;
  for(let i=0;i<idx.length;i+=3)volume+=v(idx[i]).dot(v(idx[i+1]).cross(v(idx[i+2])))/6;
  const geom=new T.BufferGeometry();
  geom.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geom.setAttribute('normal',new T.Float32BufferAttribute(n,3));
  geom.setIndex(idx);
  return {geom,volume};
}

// The two exposed treble joints have long, tapered wooden covers.
// The straight part bears on the brace. The end crosses the glue
// joint and lands on the underside of the bent lining. The upper
// face is flat, the free face slopes and its entire edge is eased.
function jointCover(parent,q,reach,back){
  const toe=.044,corner=.004,end=reach-toe,fillet=.00115;
  const slope=.017/reach;
  const p=[],n=[],idx=[],outline=[];
  const turn=(x,z,r,a,b,count)=>{
    for(let i=0;i<=count;i++){
      const t=a+(b-a)*i/count;
      outline.push([x,z,r,Math.cos(t),Math.sin(t)]);
    }
  };
  const right=Math.PI/2;
  turn(end,0,toe,-right,right,36);
  turn(corner,toe-corner,corner,right,right*2,6);
  turn(corner,corner-toe,corner,right*2,right*3,6);
  const push=(x,y,z,N)=>{
    p.push(x,y,z);n.push(...N.normalize());return p.length/3-1;
  };
  const head=push(end/2,0,0,new T.Vector3(0,1,0));
  const tail=push(end/2,-.020+slope*end/2,0,new T.Vector3(slope,-1,0));
  const loop=outline.length;
  for(let k=-2;k<=5;k++){
    const a=right*Math.max(k,0)/5;
    const m=Math.cos(a),h=Math.sin(a);
    const b=p.length/3;
    for(const [cx,cz,r,u,v] of outline){
      const x=cx+(r-fillet*(1-m))*u,z=cz+(r-fillet*(1-m))*v;
      const N=k===-2?new T.Vector3(0,1,0):new T.Vector3(m*u+h*slope,-h,m*v);
      push(x,k<0?0:-.020+slope*x+fillet*(1-h),z,N);
    }
    for(let i=0;i<loop;i++){
      const j=b+i,t=b+((i+1)%loop);
      if(k===-2)idx.push(head,t,j);
      if(k>=0)idx.push(j-loop,t-loop,t,j-loop,t,j);
      if(k===5)idx.push(tail,j,t);
    }
  }
  const geom=new T.BufferGeometry();
  geom.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geom.setAttribute('normal',new T.Float32BufferAttribute(n,3));
  geom.setIndex(idx);
  const start=new T.Vector3(q.userData.brace.length/2-back-end,0,0).applyQuaternion(q.quaternion).add(q.position);
  const cap=part(parent,geom,mat('spruce',0xf3d6ac),start.x,soffit,start.z);
  cap.rotation.copy(q.rotation);
  cap.name='Tapered joint cover';
  cap.userData.coverFor=q.name;
}

// The bare frame photograph shows two thin strips between the
// radial members. Cut the three crosswise pieces from one straight
// length. Leave the upper eased edge on each main timber unbroken.
function ties(parent,width){
  const X=1.62,Z=.18;
  function tie(name,x,z,angle,breadth,ends){
    const r=.0009;
    const rows=ends.map(end=>{
      const ring=[];
      for(let k=0;k<4;k++){
        const y0=(k===0||k===3?1:-1)*(.006-r),z0=(k<2?1:-1)*(breadth/2-r);
        for(let i=0;i<=6;i++){
          const a=(k+i/6)*Math.PI/2,v=z0+r*Math.sin(a);
          ring.push(new T.Vector3(end(v),y0+r*Math.cos(a),v));
        }
      }
      ring.push(ring[0]);return ring;
    });
    const stock=sweepGeometry(rows,true,[0,1],true);
    const q=part(parent,stock,mat('spruce',0xefd0a0),x,.727,z);
    q.rotation.y=angle;
    q.userData.tie=true;q.name=name;
  }
  const face=([z,m],s)=>z+s*width*.5*Math.hypot(1,m);
  const cut=(i,s)=>v=>face(layout[i],s)+layout[i][1]*(X-v-shoulder);
  for(let i=0;i<3;i++)
    tie('Transverse tie '+(i+1),X,0,-Math.PI/2,.056,[cut(i,1),cut(i+1,-1)]);
  const treble=layout.at(-1);
  tie('Treble tie',0,Z,0,.030,[()=>shoulder,v=>shoulder+(Z+v-face(treble,1))/treble[1]]);
}

export function braces(parent){
  // Fit a common width to the specified total volume of the five
  // finished solids after machining both ends.
  let width=.096,solids;
  for(let i=0;i<6;i++){
    solids=layout.map(beam=>{
      const blank=scribe(beam,width);
      return {...blank,...surface(blank)};
    });
    const total=solids.reduce((t,b)=>t+b.volume,0);
    if(Math.abs(total-target)<1e-8)break;
    if(i===5)throw Error('Brace section did not converge');
    width*=target/total;
  }
  const honey=[0xe9bf94,0xe5be96,0xeac69b,0xe8bc91,0xeac49e];
  for(const [i,{geom,length,volume,origin,dir}] of solids.entries()){
    const mid=origin.clone().addScaledVector(dir,length*.5);
    const q=part(parent,geom,mat('spruce',honey[i]),mid.x,soffit+height*.5,mid.y);
    q.rotation.y=-Math.atan2(dir.y,dir.x);
    q.name='Soundboard brace '+(i+1);
    q.userData.sawn=true;
    q.userData.brace={width,height,length,volume};
    if(i===3)jointCover(parent,q,.253,.024);
    if(i===4)jointCover(parent,q,.212,.014);
  }
  ties(parent,width);
}
