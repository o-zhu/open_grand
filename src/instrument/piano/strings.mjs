// Visible stringwork of the concert grand. The wound section keeps its
// own diameter and lay. Core and jacket share a single geometric axis.
import * as T from 'three';
import { peg, tuningPin } from './tuning-pin.mjs';
import { wireGauges } from './wire-gauges.mjs';
import { mat } from '../materials.mjs';
import { part, rod, v, iron } from './parts.mjs';
import { course, pinLevel, windingFront, windingBack } from './scale.mjs';
import {rolledStock} from './web.mjs';
import {bearingSeat} from './bearing-seat.mjs';
import {tenorLand} from './tenor-land.mjs';
import { capoCasting } from './capo-casting.mjs';

const steel=mat('musicWire'),copper=mat('copperWinding');
// Mark the straight speaking strings separately from the lead and duplex.
const plain=steel.clone();
const red=mat('wool'),brass=mat('agraffe'),plate=mat('harp',0xd5a057);
const {sin,cos,PI}=Math;
const tag=(c,j)=>[c.i+21,j].join('/');

function mesh(pos,tri,normals){
  const s=new T.BufferGeometry();
  s.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  s.setIndex(tri);
  if(normals)s.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  else s.computeVertexNormals();
  return s;
}

// A convex cloth-covered counter-bearing. In a vertical section its
// working face is a parabola. Solve the two tangencies independently
// so a shorter lead doesn't kink at the edge of the support.
// Leave the turned-down felt tail entirely above the pin web.
const bearingShape=i=>({center:.014,rho:.037,crown:.00171,first:.0074,last:i<20?.0386:.0346});
function bearing(c,j){
  const {start,angle}=peg(c,j);
  const {center,rho,crown,first,last}=bearingShape(c.i);
  const far=c.x-start[0]-center,rise=c.y+crown-start[1];
  const entry=Math.sqrt(center*center-2*rho*crown);
  const exit=center+far-Math.sqrt(far*far-2*rho*rise);
  if(!(entry>=first&&exit>entry&&exit<last))throw Error('Counter-bearing outside arc '+tag(c,j));
  const touch=u=>[c.x-u,c.y+crown-(u-center)**2/(2*rho),
    c.z+(j-.5*(c.count-1))*c.pitch-u*Math.tan(angle)];
  return {entry,exit,touch,first,last};
}
// Six ramps in the overhead view. First / last course (zero based)
// and estimated horizontal clear spans at those unison centres in mm.
// The precise position of the blade under the transverse cover is inferred.
const trebleSteps=[[53,58,53,39],[59,64,46,35],[65,70,53,41],
  [71,76,48,35],[77,82,43,33],[83,87,39,31]];
const approach=10*PI/180,bend=.00153;
const burnished=mat('silver',0xa79a84);
// Let the loaded radius follow the change in wire gauge. A slight
// overlap covers the facets of the metal and the 10 µm position grid.
const crestRadius=i=>bend-course(i).radius+.000037;
function ramp(c){
  const [a,b,lo,hi]=trebleSteps.find(([a,b])=>a<=c.i&&c.i<=b);
  const p=course(a),q=course(b),width=q.z-p.z;
  const dx=(hi-lo)*.001/width,rate=(q.x-p.x)/width-dx;
  const span=lo*.001+(c.z-p.z)*dx;
  const depth=span+2*bend*sin(approach);
  const height=c.y+2*bend*(1-cos(approach))+span*Math.tan(approach)-bend;
  return {depth,height,rate,gradient:dx*Math.tan(approach)};
}
// In a vertical section the wire follows the internal common tangent of
// two rounded metal edges, under the capo and over the counterbearing.
// Keep the entire lead in the same plan line as its own tuning-pin coil.
function trebleLead(c,j){
  const {start,angle}=peg(c,j),slope=Math.tan(angle),dz=(j-1)*c.pitch;
  const {depth,height,rate,gradient}=ramp(c);
  const u=(depth-dz*rate)/(1-slope*rate),h=height+(dz-u*slope)*gradient;
  const drop=h-(c.y+bend);
  const entry=Math.atan2(drop,u)+Math.asin(2*bend/Math.hypot(drop,u));
  // The pin-side tangent is shallower than the speaking-side bend.
  // This leaves room for the highest turns on the longest leads.
  const exit=5*PI/180;
  const at=(d,y)=>[c.x-d,y,c.z+dz-d*slope];
  const arch=t=>at(u+bend*sin(t),h+bend*cos(t));
  const back=arch(-entry),front=at(bend*sin(entry),c.y+bend*(1-cos(entry)));
  // Red cloth starts on the tuning-pin side. Its convex shoulder turns
  // the lead toward each pin, with a different exit tangent at each coil.
  const m=Math.tan(exit),rho=.0085;
  const first=u+bend*sin(exit)+.00225,top=h+bend*cos(exit)-.00225*m;
  const run=c.x-start[0]-first,fall=top-start[1]-run*m;
  const last=run-Math.sqrt(run*run-2*rho*fall);
  if(!(last>0&&last<.0145))throw Error('Treble cloth outside arc '+tag(c,j));
  const cloth=t=>at(first+t,top-t*m-t*t/(2*rho));
  const wrap=[...Array.from({length:6},(_,k)=>cloth(last*(1-k/5))),
    arch(exit),arch((exit-entry)/2)];
  return {back,front,wrap,cloth,centre:at(u,h)};
}
// Per-wire geometric free distance, in metres. Indices match course(i)
// and pins[i]. There is no free front duplex on the felted agraffe runs.
export function frontDuplex(i,j){
  if(!Number.isInteger(i)||i<53||i>87||!Number.isInteger(j)||j<0||j>2)
    throw new RangeError('Expected a treble course 53–87 and wire 0–2');
  const {front,back}=trebleLead(course(i),j);
  return v(front).distanceTo(v(back));
}
function leadWire(g,c,j,start,end){
  const r=c.radius;
  const path=[start];
  if(c.i<53){
    const {entry,exit,touch}=bearing(c,j);
    for(let k=0;k<5;k++)path.push(touch(exit-(exit-entry)*k/4));
  }else{
    const {wrap,back,front}=trebleLead(c,j);
    path.push(...wrap,back,front);
  }
  path.push(end);
  const points=path.map(v);
  const pos=[],idx=[],normal=[];
  const N=6;
  for(let k=0;k<points.length;k++){
    const p=points[k];
    const a=p.clone().sub(points[Math.max(0,k-1)]).normalize();
    const b=points[Math.min(points.length-1,k+1)].clone().sub(p).normalize();
    const t=a.add(b).normalize();
    const w=new T.Vector3(-t.z,0,t.x).normalize(),u=w.clone().cross(t);
    for(let i=0;i<N;i++){
      const angle=i*2*PI/N;
      const n=u.clone().multiplyScalar(cos(angle)).addScaledVector(w,sin(angle));
      pos.push(...p.clone().addScaledVector(n,r).toArray());
      normal.push(...n.toArray());
      const v=N*k+i,h=i===N-1?v-N+1:v+1;
      if(k)idx.push(v-N,h-N,h,v-N,h,v);
    }
  }
  const lead=part(g,mesh(pos,idx,normal),steel);
  lead.name='Lead '+tag(c,j);
  return {lead,slope:Math.asin(points[1].clone().sub(points[0]).normalize().y)};
}

function jacket(g,start,end,c,j){
  const r=c.wound,d=v(end).sub(v(start)),L=d.length();
  // Each jacket terminates in a short crimp. The tapered, smoother
  // copper sleeve ends with a visible return down to the core.
  const u=d.normalize();
  const from=windingFront,to=L-windingBack;
  // Diameter and length of flattened copper vary by course.
  // The rendered pitch is the exposed radial build-up.
  const depth=r-c.radius,lay=depth;
  const taper=.000756+3.572*depth;
  const profile=[[-.044,.013],[.349,0],[.507,.016],[.558,.061],[.648,.27],
    [.763,.548],[.774,.597],[.793,.607],[.842,.642],
    [.88,.747],[.884,.785],[.939,.842],[.976,.947],[1,1]];
  const shape=profile.map(([u,h])=>[c.radius+depth*u,h*taper]);
  const pts=[...shape.map(([x,y])=>[x,from+y]),
    ...shape.slice().reverse().map(([x,y])=>[x,to-1.044*y])].map(a=>new T.Vector2(...a));
  const turned=new T.LatheGeometry(pts,c.i<8?32:18);
  // Keep just one outer surface. Its actual axis drives a filtered
  // helical shading model with an individual lay for each winding.
  const surface=copper.clone();
  const h=part(g,turned,surface,...start);
  h.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),u);
  h.name='Copper '+tag(c,j);
  h.userData.winding={midi:c.i+21,index:j,from,to,lay,radius:r,taper};
}

// Brass agraffes. A single solid, a half-round crown and a turned foot.
// Each mouth narrows to a bearing at its centre. The lead and speaking
// section have room to part company on opposite sides of the bearing.
function agraffe(g,c){
  const {x,y,z,count,pitch,radius:r}=c;
  const w=count===1?.00586:c.bass?.00577:.00519,d=.00241,top=.001626,bottom=-.00351;
  // Let the holes follow the fan in plan and split the vertical break
  // over the counterbearing. The turned head stays on its plate seat.
  const run=(c.end[2]-z)/(c.end[0]-x),rise=-.072;
  const pilot=.0008,centre=r-pilot-.000007;
  const taper=count<3?.226:.21,lip=pilot+taper*d;
  // Tiny round over the loaded edge, and a rolled rim at either face.
  const half=[[0,pilot,0],[.000107,pilot+.000020,taper],
    [d-.000105,lip-.000105*taper,taper],[d-.000035,lip+.000004,.59],[d,lip+.000052,1.7]];
  const rings=[...half.slice(1).reverse().map(([e,h,t])=>[-e,h,-t]),...half];
  const edge=.000184,span=w-edge;
  const pos=[],idx=[],normals=[];
  const add=(x,y,z,u,h,v)=>{
    pos.push(x,y,z);normals.push(u,h,v);return pos.length/3-1;
  };
  const link=(i,j,k,l)=>idx.push(i,j,k,i,k,l);
  const rect=[[-span,bottom],[span,bottom],[span,top],[-span,top]].map(p=>new T.Vector2(...p));
  const N=20,ends=[[],[]];
  for(let j=0;j<count;j++){
    const u=(j-(count-1)*.5)*pitch;
    for(const [m,[e,h,t]] of rings.entries()){
      const bore=[];
      for(let i=0;i<N;i++){
        const a=i*2*PI/N,s=sin(a),b=cos(a);
        const Y=centre+rise*e+h*s,Z=u+run*e+h*b;
        const dx=t+rise*s+run*b,scale=1/Math.hypot(dx,1);
        const v=add(e,Y,Z,dx*scale,-scale*s,-scale*b);
        if(m){
          const q=i+1<N?v+1:v+1-N;
          link(v-N,q-N,q,v);
        }
        if(m===0||m===rings.length-1)bore.push(new T.Vector2(Z,Y));
      }
      if(bore.length)ends[m===0?0:1].push(bore);
    }
  }
  for(const [end,holes] of ends.entries()){
    const side=end?1:-1,v=pos.length/3;
    const cap=T.ShapeUtils.triangulateShape(rect,holes);
    for(const p of [rect,...holes].flat())add(side*d,p.y,p.x,side,0,0);
    for(const [a,b,c]of cap)idx.push(v+a,side>0?v+c:v+b,side>0?v+b:v+c);
  }
  // Turn a quarter-round over each short end of the casting. The
  // outer edges of the cap are shared with its sides at the two flats.
  const crown=18,slices=[];
  const arc=(sign,t)=>{
    const z=sign*(span+edge*sin(t)),rad=d-edge*(1-cos(t));
    const start=pos.length/3,f=cos(t),u=sign*sin(t);
    add(rad,bottom,z,f,0,u);
    for(let i=0;i<=crown;i++){
      const a=i*PI/crown,h=cos(a),v=sin(a);
      add(h*rad,top+rad*v,z,h*f,v*f,u);
    }
    add(-rad,bottom,z,-f,0,u);
    // Keep the dark underside separate so interpolation doesn't pull
    // the highlights down the sides of the shank.
    const lo=add(-rad,bottom,z,0,-1,0);
    add(rad,bottom,z,0,-1,0);
    if(t===PI*.5){
      const hub=add(0,top,z,0,0,sign);
      const end=start+crown+2;
      for(let j=start;j<=end;j++){
        const k=j===end?start:j+1;
        idx.push(hub,sign>0?j:k,sign>0?k:j);
      }
    }
    slices.push({start,lo,z});
  };
  for(let i=3;i>=0;--i)arc(-1,i*PI/6);
  for(let i=0;i<=3;++i)arc(1,i*PI/6);
  for(let k=1;k<slices.length;k++){
    const {start:a,lo:c,z:u}=slices[k-1],{start:b,lo:f,z:v}=slices[k];
    const flat=u<0&&v>0;
    for(let j=flat?1:0;j<(flat?crown+1:crown+2);j++)
      link(a+j,a+j+1,b+j+1,b+j);
    link(c,c+1,f+1,f);
  }
  const a=part(g,mesh(pos,idx,normals),brass,x,y,z);
  a.name='Agraffe '+(c.i+21);
  a.userData.agraffe={midi:c.i+21,count};
  const profile=[[.00483,-.00832],[.00549,-.00775],[.00549,-.00394],
    [.00509,-.00348],[.00229,-.00343]].map(p=>new T.Vector2(...p));
  const stand=new T.LatheGeometry(profile,24);
  part(g,stand,brass,x,y,z).name='Agraffe foot '+(c.i+21);
  rod(g,iron,[x,y-.00881,z],[x,y-.00804,z],.00567,.00564,24).name='Guide washer '+(c.i+21);
}

// Ribbons have a top and a bottom, a small thickness and continuous side
// faces. Both edges can follow the breaks in a weave independently.
export function ribbon(g,m,rows,t,name){
  // Each broad face gets a separate normal. Sharing the lower edge
  // incorrectly shades long skinny triangles across the entire strip.
  const pos=[],tri=[];
  const shape=rows.map(row=>{
    if(row.length===4)return row;
    const [a,b]=row;
    return [a,b,[b[0],b[1]-t,b[2]],[a[0],a[1]-t,a[2]]];
  });
  for(let i=0;i<rows.length;i++){
    const p=shape[i],k=i*8;
    for(let j=0;j<4;j++){
      pos.push(...p[j],...p[(j+1)%4]);
      const q=k+j*2;
      if(i)tri.push(q-8,q,q+1,q-8,q+1,q-7);
    }
  }
  // Cap vertices are independent shading samples. Keep them after all
  // eight-vertex rings so consecutive rings have a constant stride.
  for(const end of [0,rows.length-1]){
    const i=pos.length/3;
    for(const point of shape[end])pos.push(...point);
    if(!end)tri.push(i,i+1,i+2,i,i+2,i+3);
    else tri.push(i,i+2,i+1,i,i+3,i+2);
  }
  // A wool strip and a cap can run in opposite directions in plan.
  let signed=0;
  for(let i=1;i<rows.length;i++){
    const [a,b]=rows[i-1],[c,d]=rows[i];
    signed+=(c[2]-a[2])*(d[0]-a[0])-(c[0]-a[0])*(d[2]-a[2])
           +(d[2]-a[2])*(b[0]-a[0])-(d[0]-a[0])*(b[2]-a[2]);
  }
  if(rows[0].length!==4&&signed<0)for(let k=0;k<tri.length;k+=3)[tri[k+1],tri[k+2]]=[tri[k+2],tri[k+1]];
  const obj=part(g,mesh(pos,tri),m);
  obj.userData.sections=rows.length;
  obj.name=name;
  return obj;
}
function frontFelt(g,a,b){
  const lanes=[];
  for(let i=a;i<=b;i++){
    const c=course(i);
    for(let j=0;j<c.count;j++){
      const {touch,first,last}=bearing(c,j);
      const row=offset=>Array.from({length:15},(_,k)=>{
        const u=first+(last-first)*k/14;
        const p=touch(u);
        p[2]+=offset;
        // Light pressure of the wire into the top of the fabric.
        p[1]-=c.radius*.674;
        return p;
      });
      if(i===a&&j===0)lanes.push(row(-.0043));
      lanes.push(row(0));
      if(i===b&&j===c.count-1)lanes.push(row(.0043));
    }
  }
  // Continuous upper surface, round-over on both ends, folded side
  // walls. A thin lip projects over the edge of the backing underneath.
  const pos=[],tri=[],base=[];
  for(let k=0;k<lanes.length;k++){
    const row=lanes[k],p=row[0],q=row.at(-1);
    const lo=p[1]-.00458,hi=q[1]-.00512;
    const shape=[
      [p[0]-.00059,lo,p[2]],[p[0]+.00049,lo+.0009,p[2]],
      [p[0]+.00066,p[1]-.00066,p[2]],...row,
      [q[0]-.00029,q[1]-.00097,q[2]],
      [q[0]-.00021,hi+.00095,q[2]],[q[0]+.00092,hi,q[2]]
    ];
    const n=shape.length,sz=pos.length/3;
    for(let i=0;i<n;i++){
      pos.push(...shape[i]);const v=sz+i,r=sz+(i+1)%n;
      if(k)tri.push(v-n,r-n,r,v-n,r,v);
    }
    if(!k||k===lanes.length-1)for(let i=2;i<n;i++)tri.push(sz,sz+i-1,sz+i);
    const heel=[q[0]+.00109,hi+.00093,q[2]],toe=[p[0]-.00092,lo+.00093,p[2]];
    // Carry the bass wedge down to the field across its entire width.
    // Leave the exposed shelf underneath the agraffes clear of the action.
    const seat=([x,y,z])=>[x,a===0?pinLevel(true)-.00055:y-.006,z];
    const corners=[heel,toe,seat(toe),seat(heel)].map(p=>new T.Vector3(...p));
    const section=[];
    for(const [i,p] of corners.entries()){
      const towards=q=>p.clone().addScaledVector(q.clone().sub(p).normalize(),.00044);
      const arc=new T.QuadraticBezierCurve3(towards(corners.at(i-1)),p,towards(corners[(i+1)%4]));
      section.push(...arc.getPoints(4));
    }
    base.push([...section,section[0]]);
  }
  part(g,mesh(pos,tri),red).name='Woven counter-bearing '+(a+1);
  part(g,rolledStock(base.reverse(),.00058,{height:a===0?.22:.5}),plate).name='Front bearing '+(a+1);
  if(a===20)return tenorLand(g,plate);
  const land=[];
  for(let i=a;i<=b;i++){
    const {x,y,z}=course(i);
    const u=z+(i===a?-.00887:i===b?.00868:0);
    // The broad machined land stays flat under the guide washers.
    // The free lip turns down to the vertical draft like the tenor
    // shelf, ending in a smaller roll on the underside.
    // Run the rolled lip into the bass web. The full-depth seat
    // continues right up to the last guide beneath that return.
    const overlap=1.92*T.MathUtils.smoothstep(i,b-3,b);
    const p=(s,h)=>new T.Vector3(x+(s+(s>0?overlap:0))*.001,y-.00834+h*.001,u);
    land.push([p(-18.3,-9),p(30.7,-9),p(31.22,-8.91),p(31.67,-8.64),
      p(31.93,-8.21),p(32,-7.7),p(32,-1.76),p(31.947,-1.31),
      p(31.774,-.9),p(31.487,-.52),p(31.104,-.24),p(30.67,-.06),
      p(30.21,0),p(-18.3,0),p(-18.82,-.09),p(-19.27,-.36),
      p(-19.53,-.79),p(-19.6,-1.3),p(-19.6,-7.7),p(-19.53,-8.21),
      p(-19.27,-8.64),p(-18.82,-8.91),p(-18.3,-9)]);
  }
  part(g,rolledStock(land,.00096),plate).name='Agraffe rail 1';
}
// Close the contoured top against its underside and both ends.
function folded(g,material,rows,name){
  const pos=[],tri=[];
  const half=rows[0].length/2;
  // Keep the polished face, sole and two upright returns separate
  // along the sharp folds. A tall side must not tip the normal of a
  // narrow ledge all the way through horizontal at packing precision.
  for(const [start,count] of [[0,half],[half-1,2],[half,half],[2*half-1,2]]){
    for(const [i,row] of rows.entries()){
      for(let j=0;j<count;j++){
        const q=pos.length/3,v=q-1;
        pos.push(...row[(start+j)%row.length]);
        if(i&&j)tri.push(v-count,q-count,q,v-count,q,v);
      }
    }
  }
  // A distinct end face prevents the ramp normal from rolling over
  // the cut end of the cloth or across the foot of its seat.
  for(const i of [0,rows.length-1]){
    const offset=pos.length/3,n=rows[i].length;
    for(const p of rows[i])pos.push(...p);
    for(let j=0;j<n/2-1;j++){
      const v=offset+j,q=offset+n-1-j;
      if(!i)tri.push(v,q,v+1,q,q-1,v+1);
      else tri.push(v,v+1,q,q,v+1,q-1);
    }
  }
  part(g,mesh(pos,tri),material).name=name;
}
// Each metal crest runs continuously across its ramp. Bed the crest in
// the casting and fold the pin-side cloth down over a tapered shoulder.
function counterbearing(g,a,b){
  const rows=[],base=[],felt=[];
  for(let i=a;i<=b;i++){
    const c=course(i);
    for(let j=0;j<3;j++){
      const {centre,cloth}=trebleLead(c,j);
      const row=[centre];
      for(let k=0;k<=14;k++){
        // Carry the cloth 13 mm down its heel, short of the iron web.
        const p=cloth(-.00078+.01378*k/14);
        p[1]-=c.radius*.675;
        row.push(p);
      }
      rows.push(row);
    }
  }
  // Leave a short overhang past the two outer wires, within the gap
  // between the last unison on one ramp and the first on the next.
  const extend=(row,next)=>row.map((p,k)=>p.map((v,d)=>v+1.17*(v-next[k][d])));
  rows.unshift(extend(rows[0],rows[1]));
  rows.push(extend(rows.at(-1),rows.at(-2)));
  const name=a+1;
  rod(g,burnished,rows[0][0],rows.at(-1)[0],crestRadius(a),crestRadius(b),28).name='Counterbearing '+name;
  for(const [[x,h,z],...row] of rows){
    const lower=distance=>row.map(([x,y,z])=>[x,y-distance,z]);
    felt.push([...row,...lower(.0018).reverse()]);
    const shelf=[[x+.0013,h-.0002,z],...lower(.00165)];
    const foot=shelf.map(([x,,z],k)=>[x+(k===0?.0029:0),pinLevel(false)-.0005,z]);
    base.push([...shelf,...foot.reverse()]);
  }
  folded(g,red,felt,'Treble cloth '+name);
  bearingSeat(g,plate,base,name);
}
// In the last two fields strings bear against the blade under the
// capo d'astro instead of passing through individual agraffes.
function pressureBar(g,a,b){
  capoCasting(g,plate,a,b);
  const p=course(a),q=course(b),rate=(q.x-p.x)/(q.z-p.z);
  const point=(c,dz)=>[c.x+rate*dz,c.y+bend,c.z+dz];
  rod(g,burnished,point(p,-.0086),point(q,.0086),crestRadius(a),crestRadius(b),28).name='Capo '+(a+1);
}
export function tensionField(g){
  wireGauges(g);
  frontFelt(g,0,19);frontFelt(g,20,52);
  for(const [a,b]of trebleSteps)counterbearing(g,a,b);
  pressureBar(g,53,70);pressureBar(g,71,87);
  for(let i=0;i<88;i++){
    const c=course(i);
    if(i<53)agraffe(g,c);
    for(let j=0;j<c.count;j++){
      const dz=(j-(c.count-1)*.5)*c.pitch;
      const start=[c.x,c.y,c.z+dz],end=[...c.end];end[2]+=(j-(c.count-1)*.5)*c.spread;
      // Round shadow proxy. Inscribed facets on a nine-sided proxy used
      // to miss the capo by a few microns on two outside wires. The
      // on-screen string itself uses a continuous circular section.
      const wire=rod(g,c.bass?steel:plain,start,end,c.radius,c.radius,24,true);
      wire.userData.string={midi:i+21,index:j};
      const seat=peg(c,j);
      tuningPin(g,c,j,seat,leadWire(g,c,j,seat.start,start));
      if(c.wound)jacket(g,start,end,c,j);
    }
  }
}
