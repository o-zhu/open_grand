// Pedal box in the lyre's local millimetres. X runs through the box
// from the front to the rods. Z runs along the row of pedals.
import * as T from 'three';
import {part,black} from './parts.mjs';

const V=(...p)=>new T.Vector3(...p),steps=8;
function rounded(x0,x1,y0,y1,r){
  const loop=[];
  for(let i=0;i<4;i++)for(let j=0;j<=steps;j++){
    const a=(i+j/steps)*Math.PI/2,u=Math.cos(a),v=Math.sin(a);
    const x=i===0||i===3?x1-r:x0+r,y=i<2?y1-r:y0+r;
    loop.push([x+r*u,y+r*v,u,v]);
  }
  return loop;
}
const rect=(a,b,c,d)=>[[a,c],[b,c],[b,d],[a,d]];

// Separate normals on flat joinery faces. Shared radial normals carry
// the lacquer reflection through both the rim and the rolls at the ports.
function surface(){
  const pos=[],norm=[],idx=[],at=i=>V().fromArray(pos,3*i);
  function point(p,n){
    pos.push(...p);norm.push(...n);return pos.length/3-1;
  }
  function tri(a,b,c){
    const d=at(b).sub(at(a)).cross(at(c).sub(at(a)));
    if(d.dot(V().fromArray(norm,3*a))>0)idx.push(a,b,c);
    else idx.push(a,c,b);
  }
  function join(a,b,omitEnds=false){
    for(let i=0;i<a.length;i++){
      const j=(i+1)%a.length;
      if(omitEnds&&j%(2*(steps+1))===0)continue;
      tri(a[i],b[i],b[j]);tri(a[i],b[j],a[j]);
    }
  }
  function face(outline,holes,map,n){
    const indices=[];
    const loop=row=>row.map(([u,v])=>{
      indices.push(point(map(u,v),n));return new T.Vector2(u,v);
    });
    for(const [a,b,c] of T.ShapeUtils.triangulateShape(loop(outline),holes.map(loop)))
      tri(indices[a],indices[b],indices[c]);
  }
  function add(g,m,name){
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geo.setAttribute('normal',new T.Float32BufferAttribute(norm,3));
    geo.setIndex(idx);
    part(g,geo.scale(.001,.001,.001),m).name=name;
  }
  return {point,join,face,add};
}

// The free opening matches the straight portions of the original lining.
// The 2.2 mm felt wraps each corner without overlapping strips.
function mouth(z,d){
  return rounded(z-14.4-d,z+14.4+d,38.8-d,73.3+d,2.3+d);
}
function lip(wood,x,z,sign){
  let prev;
  for(let i=0;i<=5;i++){
    const a=i*Math.PI/10,c=Math.cos(a),s=Math.sin(a);
    const ring=mouth(z,2.9-.7*s).map(([w,y,u,v])=>
      wood.point([x-sign*.7*(1-c),y,w],[sign*c,-v*s,-u*s]));
    if(prev)wood.join(prev,ring);
    prev=ring;
  }
  return prev;
}
function liner(g,felt,x0,x1,z){
  const wool=surface();
  // Signed projection from the face, thickness left beyond the opening
  // and the outward normal angle. Terminate at the tangent of the bore.
  const roll=[[-.7,2.2,0],[.16,2.2,0],[.33,2.15,30],[.45,2.03,60],
    [.5,1.86,90],[.5,.34,90],[.45,.17,120],[.33,.05,150],[.16,0,180]];
  let prev;
  for(const [x,s] of [[x0,-1],[x1,1]]){
    for(const [d,h,angle] of s<0?roll:[...roll].reverse()){
      const a=angle*Math.PI/180,c=Math.cos(a);
      const ring=mouth(z,h).map(([w,y,u,v])=>
        wool.point([x+s*d,y,w],[s*Math.sin(a),v*c,u*c]));
      if(prev)wool.join(prev,ring);
      prev=ring;
    }
  }
  wool.add(g,felt,'Pedal port lining');
}

// A continuous hollow shell. The two partitions separate the three
// through bays above the removable sole plates. Omit the flat ends of
// the outer sweep where the pierced front and rear faces take their place.
function shell(g,felt,[x0,x1,width,y0,y1,r,roll],bays){
  const wood=surface();
  const outline=rounded(x0,x1,-width,width,r);
  let prev;
  for(const sign of [-1,1]){
    const y=sign<0?y0:y1,dy=y-sign*roll;
    for(let k=0;k<=6;k++){
      const a=(sign<0?k-6:k)*Math.PI/12,c=Math.cos(a),s=Math.sin(a);
      const ring=outline.map(([x,z,u,v])=>wood.point(
        [x-roll*(1-c)*u,dy+roll*s,z-roll*(1-c)*v],[c*u,s,c*v]));
      if(prev)wood.join(prev,ring,!!felt&&sign>0&&k===0);
      prev=ring;
    }
    const flat=outline.map(([x,z,u,v])=>[x-roll*u,z-roll*v]);
    wood.face(flat,bays.map(b=>rect(...b)),(x,z)=>[x,y,z],[0,sign,0]);
  }
  for(const [a,b,c,d] of bays){
    for(const z of [c,d])wood.face(rect(a,b,y0,y1),[],(x,y)=>[x,y,z],[0,0,z===c?1:-1]);
    for(const x of [a,b]){
      const cut=felt?[mouth((c+d)/2,2.9)]:[];
      wood.face(rect(c,d,y0,y1),cut,(z,y)=>[x,y,z],[x===a?1:-1,0,0]);
    }
  }
  if(felt){
    const ends=bays.map(b=>(b[2]+b[3])/2);
    for(const [x,a,s] of [[x0,bays[0][0],-1],[x1,bays[0][1],1]]){
      wood.face(rect(r-width,width-r,y0+roll,y1-roll),ends.map(z=>mouth(z,2.9)),
        (z,y)=>[x,y,z],[s,0,0]);
      for(const z of ends){
        wood.join(lip(wood,x,z,s),lip(wood,a,z,-s));
        liner(g,felt,Math.min(x,a),Math.max(x,a),z);
      }
    }
  }
  wood.add(g,black,felt?'Lyre case':'Lyre sole moulding');
}

// Roll the lower ledge into the cove and the seat for the posts. Both
// half widths change together, so a corner travels faster than a side.
function cap(g){
  const wood=surface();
  let prev;
  function section(w,y,nx,ny,end=0){
    const outline=rounded(330-w,330+w,-63-w,63+w,3.8);
    const row=outline.map(([x,z,u,v])=>
      wood.point([x,y,z],V(nx*u,ny*(Math.abs(u)+Math.abs(v)),nx*v).normalize()));
    if(prev)wood.join(prev,row);
    prev=row;
    if(end)wood.face(outline,[],(x,z)=>[x,y,z],[0,end,0]);
  }
  function bend(w,y,end){
    for(let i=0;i<=6;i++){
      const a=(end<0?i-6:i)*Math.PI/12,c=Math.cos(a),s=Math.sin(a);
      section(w+2*c,y+2*s,c,s,i===(end<0?0:6)?end:0);
    }
  }
  bend(75,91.5,-1);
  bend(75,98.5,0);
  const cove=new T.CubicBezierCurve(new T.Vector2(75,100.5),new T.Vector2(68,100.5),
    new T.Vector2(65,109),new T.Vector2(65,122));
  for(let i=1;i<=16;i++){
    const p=cove.getPoint(i/16),d=cove.getTangent(i/16);
    section(p.x,p.y,d.y,-d.x);
  }
  bend(63,126.3,1);
  wood.add(g,black,'Lyre cap');
}

export function lyreBox(g,felt){
  shell(g,felt,[256,401.5,134,28.5,89.5,4.6,1.3],
    [-65,0,65].map(z=>[268,387,z-26,z+26]));
  // A narrow rebated edge surrounds both sole plates and leaves their
  // screws accessible from below.
  shell(g,null,[253.5,404.5,136.5,21.1,28.5,4.9,1.35],[[268,394,-108.5,108.5]]);
  cap(g);
}
