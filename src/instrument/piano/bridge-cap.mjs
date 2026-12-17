// Two opposed chisel cuts terminate each course at the two lines of pins.
// The dark land runs continuously between them across the maple.
import * as T from 'three';
import {part} from './parts.mjs';
import {mat} from '../materials.mjs';
import {turned} from './plate-hardware.mjs';
const {cos,PI}=Math;
const {smoothstep,lerp}=T.MathUtils;
const wood=mat('bridgeWood'),graphite=mat('graphite'),copper=mat('tuning',0xd59673);
const tilt=17*PI/180;
// The trichords retain their 2.85 mm survey spacing. Allow for
// the inclined shaft and both neighbouring wire radii at string level.
const radius=w=>w.i<8?.00122:w.i<20?.00107:Math.min(.00089,(w.c.spread*.5-.00004)*cos(tilt)-w.r);
export function bridgePins(g,group){
  for(const w of group){
    const r=radius(w),q=r*1000;
    const height=3.6+1.4*(q-.72);
    const stem=turned([[0,-5.7],[q,-5.7],[q,height-.17],[q-.044,height-.056],
      [q-.16,height],[0,height]],12);
    for(const [k,[x,y,z]] of [w.start,w.pin].entries()){
      const side=k?-1:1;
      // Seat both sides against the polygonal wire. A rear pin
      // addresses a flat of the crossing, a front pin its corner.
      const seat=k?(w.i<13?.000149:.000095):.000059;
      const pin=part(g,stem,copper,x,y,z+side*((r+w.r)/cos(tilt)-seat));
      pin.rotation.x=-side*tilt;
      pin.name=(k?'Rear ':'Front ')+w.id;
      pin.userData.bridgePin={midi:w.i+21,index:w.j,rear:k===1};
    }
  }
}
// Front and rear stop cuts run through their respective pin centres.
// Where the diagonals are long, extend each cut to the return edge
// of the neighbouring notch, following the actual wire in that bay.
function lands(groups,sole){
  const cuts=groups.map(group=>{
    const lo=group[0],hi=group.at(-1),h=lo.r*.69;
    const wider=lo.i<8?.0043:lo.i<20?.00305:.00255;
    const at=([x,y,z],d)=>new T.Vector3(x,y-h,z+d);
    return {lo,hi,f0:at(lo.start,-wider),f1:at(hi.start,wider),
      b0:at(lo.pin,-wider),b1:at(hi.pin,wider)};
  });
  for(let i=1;i<cuts.length;i++){
    const a=cuts[i-1],b=cuts[i];
    const w=a.hi,j=b.lo;
    const f=(w.start[2]-w.c.z-w.off*w.c.pitch)/(w.start[0]-w.c.x);
    const r=(j.T[2]-j.pin[2])/(j.T[0]-j.pin[0]);
    const dx=b.f0.x-a.f1.x;
    const s=smoothstep(-dx,.006,.025);
    const fore=a.f1.z+dx*f-.00028;
    const aft=b.b0.z+(a.b1.x-b.b0.x)*r+.00028;
    b.f0.z=lerp(b.f0.z,Math.min(b.lo.start[2]-.0013,fore),s);
    a.b1.z=lerp(a.b1.z,Math.max(a.hi.pin[2]+.0013,aft),s);
  }
  // Leave a shoulder even at the tight turn near the break.
  for(const {lo,hi,f0,b1} of cuts){
    for(const [p,sign,stop] of [[f0,-1,lo.start[2]-.0009],[b1,1,hi.pin[2]+.0009]]){
      const clears=z=>{
        p.z=z;
        const s=station(sole,p),a=edge(sole,s,sign),b=edge(sole,s,-sign);
        return a.clone().sub(p).dot(a.sub(b).normalize())>.00165;
      };
      if(clears(p.z))continue;
      let inside=stop,outside=p.z;
      for(let n=0;n<12;n++){
        const z=(inside+outside)*.5;
        if(clears(z))inside=z;else outside=z;
      }
      p.z=inside;
    }
  }
  return cuts;
}
// Find the cross-section through this corner of the notch.
function station(sole,p){
  const f=({centre:c,side:s})=>(p.z-c.z)*s.x-(p.x-c.x)*s.z;
  let last=f(sole[0]);if(Math.abs(last)<1e-10)return 0;
  for(let i=1;i<sole.length;i++){
    const d=f(sole[i]);
    if(last>=0&&d<=0)return i-1+last/(last-d);
    last=d;
  }
  if(Math.abs(last)<1e-10)return sole.length-1;
  throw Error("Off the end "+p.toArray());
}
function edge(sole,s,sign){
  const point=({centre,side,width})=>centre.clone().addScaledVector(side,sign*width*.5);
  const i=Math.min(sole.length-2,Math.floor(s));
  return point(sole[i]).lerp(point(sole[i+1]),s-i);
}

function surface(){
  const xyz=[],index=[],ids=new Map();
  const use=p=>{
    if(!ids.has(p)){ids.set(p,xyz.length/3);xyz.push(...p);}
    return ids.get(p);
  };
  const tri=(a,b,c,reverse=false)=>index.push(use(a),use(reverse?c:b),use(reverse?b:c));
  function quad(a,b,c,d,reverse=false){
    tri(a,b,c,reverse);
    tri(a,c,d,reverse);
  }
  function mesh(g,m,name){
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    geo.setIndex(index);
    geo.computeVertexNormals();
    if(m===graphite){
      const n=geo.attributes.normal;
      for(let i=0;i<n.count;i++)n.setXYZ(i,.006,1,0);
    }
    const o=part(g,geo,m);o.name=name;
    return o;
  }
  return {tri,quad,mesh};
}
// Sharp stop, shallow concave scoop, then the rounded arris
// where the chisel breaks out through the outer face of the cap.
function carve(p,base){
  const top=p.y;
  const span=Math.hypot(base.x-p.x,base.z-p.z);
  const step=.00074;
  const depth=.00078+.182*span;
  const cut=(t,y)=>p.clone().lerp(base,t).setY(top-y);
  return [p,cut(0,step),cut(.034,step+.164*depth),cut(.294,step+.49*depth),
    cut(.72,step+.831*depth),cut(.966,step+depth),cut(1,step+depth+.00026),
    base.clone().setY(base.y+.00027),base.clone().lerp(p,.00018/span).setY(base.y)];
}
export function notches(g,sole,groups,bass){
  const block=surface(),land=surface();
  const rows=lands(groups,sole).flatMap(({f0,b0,f1,b1})=>[[f0,b0],[f1,b1]]);
  // At the tongue and the lower tenor the stock extends under a
  // wire. Run the graphite out to one side to free the tail strings.
  function end(s,row){
    const centre=bass&&s?.55:!bass&&!s?-.5:0;
    const width=centre?.28:.48;
    return [-1,1].map((d,k)=>edge(sole,s,centre+d*width).setY(row[k].y));
  }
  rows.unshift(end(0,rows[0]));rows.push(end(sole.length-1,rows.at(-1)));
  let prev;
  function section(a,b){
    const left=carve(a,edge(sole,station(sole,a),-1));
    const right=carve(b,edge(sole,station(sole,b),1));
    const ring=[...right,...left.reverse()];
    // Share normals on the scoop. Split them across the two stop
    // faces, the two sides and the underside.
    ring.hard=ring.map(p=>p.clone());
    ring.top=[a,a.clone().lerp(b,.15),a.clone().lerp(b,.5),a.clone().lerp(b,.85),b];
    if(prev){
      for(let k=1;k<ring.length;k++){
        const a=[1,7,9,11,17].includes(k)?prev.hard:prev;
        const b=a===prev?ring:ring.hard;
        block.quad(a[k-1],a[k],b[k],b[k-1],true);
      }
      const from=prev.top,to=ring.top;
      for(let j=1;j<to.length;j++)land.quad(from[j-1],from[j],to[j],to[j-1],true);
    }
    prev=ring;
  }
  function close(s,first){
    const points=prev.map(p=>new T.Vector2(sole[s].side.dot(p),p.y));
    for(const [a,b,c] of T.ShapeUtils.triangulateShape(points,[]))
      block.tri(prev[a].clone(),prev[b].clone(),prev[c].clone(),first);
  }
  section(...rows[0]);
  close(0,true);
  // Split at every original sole station on either side. This keeps
  // the underside on the foot and both edges of the notch on the land.
  for(let i=1;i<rows.length;i++){
    const [a,b]=rows[i-1],[c,d]=rows[i];
    // A section can be common to both sides of a pin line. Merge
    // duplicate splits before quantizing the model to a 10 µm grid.
    const omit=.000062/Math.min(a.distanceTo(c),b.distanceTo(d));
    const ts=[1];
    for(const [p,q] of [[a,c],[b,d]]){
      const lo=station(sole,p),hi=station(sole,q);
      for(let j=Math.floor(lo)+1;j<hi;j++){
        const {centre:o,side:v}=sole[j];
        const at=k=>(k.z-o.z)*v.x-(k.x-o.x)*v.z;
        const t=at(p)/(at(p)-at(q));
        if(t>omit&&t<1-omit)ts.push(t);
      }
    }
    let last=0;
    for(const t of ts.sort((a,b)=>a-b)){
      if(t-last<omit)continue;
      last=t;
      section(a.clone().lerp(c,t),b.clone().lerp(d,t));
    }
  }
  close(sole.length-1,false);
  land.mesh(g,graphite,bass?'Bass graphite':'Treble graphite');
  return block.mesh(g,wood,bass?'Bass maple crown':'Treble maple crown');
}
