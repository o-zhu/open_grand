// Strings behind the bridges, their terminations and rear bearings.
// The caps are separate on a common ring. Plain wire is led back round
// a hitch pin in pairs, with a single return at the odd section breaks.
import * as T from 'three';
import { ledge } from './casting.mjs';
import { bassSeat } from './hitch-seat.mjs';
import { notches,bridgePins } from './bridge-cap.mjs';
import { mat } from '../materials.mjs';
import { part, rod, v } from './parts.mjs';
import { ribbon } from './strings.mjs';
import { tailFelt } from './tail-felt.mjs';
import { course,tenorOffset } from './scale.mjs';
const steel=mat('musicWire'),plate=mat('harp',0xd5a057);
const brass=mat('brass',0xe2b574);
const red=mat('wool'),tail=mat('wool',0xb31221);
const {PI,cos,sin,hypot}=Math;
const {lerp,smoothstep}=T.MathUtils;
const mid=(a,b,t=.5)=>a.map((q,i)=>lerp(q,b[i],t));

function courseWire(i,j){
  const c=course(i),[x,y,z]=c.end;
  const off=j-(c.count-1)*.5;
  const start=[x,y,z+c.spread*off];
  // A shallow bend across the graphite cap.
  const reach=i<20?.0184:i<53?.0156:.0132;
  const pitch=(start[2]-c.z-c.pitch*off)/(x-c.x);
  const pin=c.bass ? [x+reach,y-.00012,start[2]+pitch*reach+.002194]:
    [x+reach,y-.000094,start[2]+pitch*reach+.104*reach];
  return {i,j,off,start,pin,r:c.radius,c,id:(i+21)+'/'+j};
}
const list=(a,b)=>{
  const out=[];
  for(let i=a;i<=b;i++)for(let j=0;j<course(i).count;j++)out.push(courseWire(i,j));
  return out;
};
// Approximate fore-and-aft peg positions in millimetres.
// The singles fall on one broad sweep with increasing separation.
// Do not move only the peg. Its axis follows the divergence of the
// individual wound strings and the small offset across the bridge.
const bassPegs=[2539,2527,2515,2500,2485,2469,2453,2436,
  2419,2406,2397,2381,2371,2355,2343,2328,2311,2295,
  2279,2269,2258,2245,2232,2222,2200,2188,2175,2159,2146,2133,
  2108,2093,2081,2058,2042,2025,1999,1985,1969];
// Approximate projected centres of the hitch pins, in mm along the
// piano. A peg normally serves two wire ends. The small steps in a rank
// are real, particularly either side of the break in the high treble.
// The transverse coordinate follows our individual scale and its bridge.
const longPegs={
  20:[2506,2515,2508,2509,2519,2509],
  24:[2189,2177,2116,2074,2033,1983,1962,1931,1889,1849,1812,1766,1724,1683,1643,1592,1559,1536,
      1508,1505,1461,1461,1424,1381,1381,1341,1306,1307,1272,1235,1235,
      1204,1171,1172,1139,1107,1108,1080,1056,1057,1035,1011,1012,989],
  53:[971,965,956,949,953,943,934,923,911,902,891,883,874,864,855,869,863,855,847,838,830,823,816,809,802,796,790],
  71:[815,804,799,787,781,774,767,760,753,747,742,737,731,726,721,718,718,719,726,715,710,716,702,699,702,693]
};
// The agraffe field has no verified nominal rear duplex schedule.
// The approximate plan crests are retained there.
const tenorSteps=[1482,1440,1403,1361,1323,1286,1248,1214,1180,1149,1120,1089,1064,1039,1016,994,972];
function hitch(i,rank,items){
  const source=items[0];
  if(i<20){
    const {start,c,off,pin}=source;
    const slope=(start[2]-c.z-c.pitch*off)/(start[0]-c.x);
    const x=bassPegs[rank]*.001;
    const z=pin[2]+slope*(x-pin[0])+.00149+c.radius*.72+.00097+.00089*smoothstep(c.i,11,19);
    return [x,pin[1]-.0086*hypot(x-pin[0],z-pin[2]),z];
  }

  // This translation starts on a complete pair, never between ends
  // sharing a hitch. Move the steps below by exactly the same amount.
  const x=longPegs[i][rank]*.001+(i===24&&source.i>=36?tenorOffset:0);
  if(i===20)return [x,0,[-.5374,-.5251,-.5107,-.4923,-.4812,-.4673][rank]];
  let z=0;
  for(const {pin,c,off,start} of items){
    const slope=(start[2]-c.z-c.pitch*off)/(start[0]-c.x);
    z+=pin[2]+(x-pin[0])*slope*.72;
  }
  // Let the lower tenor edge clear the long bridge shoe.
  const drift=i===24?.0116*(1.-smoothstep(rank,1,39)):0;
  return [x,0,z/items.length+drift+(i===24&&items.length===1?.00342:0)];
}
function turn(g,P,items,id){
  const [a,b]=items,r=a.r,single=!b;
  const [x,,z]=P;
  if(!a.c.bass){
    const pin=single?a.pin:mid(a.pin,b.pin);
    const fall=.012+.016*smoothstep(a.i,28,87);
    P[1]=pin[1]-fall*hypot(x-pin[0],z-pin[2]);
  }
  const h=P[1];
  const q=single?.00149:.00205,R=q+.864*r;
  const [x0,,z0]=single?a.pin:mid(a.pin,b.pin);
  const angle=Math.atan2(z-z0,x-x0),cx=cos(angle),cz=sin(angle);
  const make=(u,f)=>[x-cz*u*R+cx*f,h,z+cx*u*R+cz*f];
  const peg=rod(g,brass,[x,h-.013,z],[x,h+.0062,z],q*1.031,q,14);
  const crown=rod(g,mat('silver',0xd7d3c6),[x,h+.00618,z],[x,h+.00659,z],q,q*.823,14);
  crown.name='Cut end '+id;
  peg.name='Hitch '+id;
  peg.userData.peg={midi:a.i+21,strings:items.map(w=>w.id)};
  // A curved return is visible beyond the rim of each small post.
  const eye=new T.TorusGeometry(R,r,7,9,PI);
  eye.rotateZ(-PI/2);eye.rotateX(PI/2);eye.rotateY(-angle);
  part(g,eye,steel,x,h,z).name='Eye '+id;
  for(const [k,w] of items.entries()){
    const place=make(k===0?-1:1,0);
    w.P=P;w.T=place;w.rank=id;
    const bridge=rod(g,steel,w.start,w.pin,w.r,w.r,5,true);
    bridge.name='Crossing '+w.id;
    const end=rod(g,steel,w.pin,place,w.r,w.r,5,true);
    end.name='After '+w.id;
    end.userData.after={midi:w.i+21,index:w.j,hitch:id};
  }
  if(single){
    const side=make(1,0);
    const knot=mid(a.T,a.pin,a.c.bass?.194:.054);
    rod(g,steel,side,knot,r,r,5,true).name='Return '+id;
    const twist=rod(g,steel,mid(knot,a.T,.024),mid(knot,a.pin,a.c.bass?.069:.029),1.56*r,1.47*r,6,false);
    twist.name='Tie '+id;
  }
}
function tie(g,strings,k){
  const sets=[];
  for(let i=0;i<strings.length;){
    const length=k<20||(i===0&&k===71)?1:2;
    sets.push(strings.slice(i,i+length));
    i+=length;
  }
  for(let j=0;j<sets.length;j++){
    const group=sets[j],P=hitch(k,j,group);
    turn(g,P,group,group[0].id);
  }
}

// The same underside defines the lamination, its bearing on the
// bridge foot, and the section sampled by the soundboard model.
function mapleCap(g,groups){
  const lo=groups[0][0].i,hi=groups.at(-1)[0].i;
  const centre=[];
  for(let i=lo;i<=hi;i++){
    const c=course(i);
    const a=courseWire(i,0),b=courseWire(i,c.count-1);
    centre.push(v(mid(mid(a.start,b.start),mid(a.pin,b.pin))));
  }
  const bass=lo===0;
  function extend(a,b,d){
    return a.clone().addScaledVector(a.clone().sub(b).normalize(),d);
  }
  centre.unshift(extend(centre[0],centre[1],bass?.0104:.0135));
  centre.push(extend(centre.at(-1),centre.at(-2),bass?.017:.00715));
  const path=new T.CatmullRomCurve3(centre).getPoints(centre.length*4);
  const sole=[];
  // Average the section direction around the tight S below the capo.
  // Following adjacent samples alone makes the inside edges fold back
  // on themselves. Keep the crown centre under each course unchanged.
  const normals=path.map((p,i)=>{
    const dir=path[Math.min(path.length-1,i+1)].clone().sub(path[Math.max(0,i-1)]);
    return dir.setY(0).normalize();
  });
  for(let i=0;i<path.length;i++){
    const p=path[i],dir=new T.Vector3(),span=bass?1:4;
    for(let d=-span;d<=span;d++){
      const idx=Math.max(0,Math.min(path.length-1,i+d));
      dir.addScaledVector(normals[idx],span+1-Math.abs(d));
    }
    dir.normalize();
    const radius=bass?.016:.011+.0048*smoothstep(p.x,.702,1.938);
    const side=new T.Vector3(dir.z,0,-dir.x);
    sole.push({centre:p.clone().setY(p.y-.0101),side,width:2*radius});
  }
  const cap=notches(g,sole,groups,bass);
  cap.userData.sole=sole;
  for(const group of groups)bridgePins(g,group);
}

// Intersect each return with a fixed x section. These are also the
// section planes for the steps on the rear duplex bars.
function across(w,x) {
  return mid(w.pin,w.T,(x-w.pin[0])/(w.T[0]-w.pin[0]));
}

function ordered(wires) {
  const notes=new Map();
  for(const w of wires){
    if(!notes.has(w.i))notes.set(w.i,[]);
    notes.get(w.i).push(w);
  }
  return [...notes.values()];
}

const nickel=mat('tuning',0xe1dacf);
const web=mat('silver',0x75614e);
// Nominal proportions for the top 35 notes from Ron Overs
// (PianoTech, Nov 2002). Use the centre wire from rear pin to crown.
// Each triplet shares a step, rounded to a half millimetre in plan.
// The hitch and the individual wire angles still constrain the lengths.
function step(group){
  const i=group[0].i;
  let x=tenorSteps[i-36]*.001+tenorOffset;
  if(i>=53){
    const {pin,T,c}=group[1];
    const speaking=hypot(c.x-c.end[0],c.y-c.end[1],c.z-c.end[2]);
    const ratio=i>=82?1:i>=71?2/3:i>=64?.5:i>=56?1/3:.25;
    const axis=(T[0]-pin[0])/hypot(...T.map((v,k)=>v-pin[k]));
    x=Math.round((pin[0]+ratio*speaking*axis)*2000)/2000;
  }
  return Math.min(x,...group.map(w=>w.T[0]-.0116));
}

// A common casting supports a polished step per unison. The top of each
// step follows all three string elevations, with a convex bearing face.
function duplexCrest(g,group,x){
  const key=group[0].i+21;
  const line=group.map(w=>{
    const point=across(w,x);
    return [point[1]-.73*w.r,point[2]];
  });
  line.unshift([line[0][0],line[0][1]-.00181]);
  line.push([line.at(-1)[0],line.at(-1)[1]+.00181]);
  const profile=[
    [-5.8,-7.3],[-5.8,-3.4],[-5.54,-2.3],[-4.61,-1.27],
    [-2.4,-.36],[-1,-.085],[0,0],[1.2,-.104],
    [2.64,-.451],[4.69,-1.38],[5.42,-2.17],[5.74,-3.24],[5.74,-7.3]
  ];
  const pos=[],tri=[],n=profile.length;
  for(const [i,[y,z]] of line.entries()){
    const k=i*n;
    for(const [j,[dx,dy]] of profile.entries()){
      pos.push(x+dx*.001,y+dy*.001,z);
      if(i&&j)tri.push(k-n+j-1,k+j-1,k+j,k-n+j-1,k+j,k-n+j);
    }
    if(!i||i===line.length-1){
      for(let j=1;j<n-1;j++)tri.push(k,i?k+j:k+j+1,i?k+j+1:k+j);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setIndex(tri);geo.computeVertexNormals();
  const a=part(g,geo,nickel);
  a.name='Duplex crown '+key;
  a.userData.duplex={midi:key,x};
}

function duplexBar(g,cords){
  const notes=ordered(cords);
  const rail=[];
  for(const G of notes){
    const x=step(G);
    duplexCrest(g,G,x);
    const a=across(G[0],x),b=across(G.at(-1),x);
    const row=(v,d)=>[[-.0082,v[1]-.00512,v[2]+d],[.00855,v[1]-.00512,v[2]+d]].map(([u,y,z])=>[x+u,y,z]);
    rail.push(row(a,-.0022),row(b,.0022));
  }
  ribbon(g,web,rail,.0086,'Duplex rail '+(notes[0][0].i+21));
}

// Follow the actual rank of hitch pins with a cast ledge. Extend the
// land around the two end pins and out beneath the polished bars.
function shelf(g,cords){
  const id=cords[0].i;
  if(!id){
    part(g,bassSeat(cords),plate).name='Hitch bed 21';
    return;
  }
  const cuts=new Map();
  for(const group of ordered(cords)){
    if(group[0].i<36)continue;
    const edge=step(group)-.0134;
    for(const w of group)cuts.set(w.P,Math.min(cuts.get(w.P)??Infinity,edge));
  }
  const row=[];
  for(const w of cords){
    if(row.at(-1)?.p===w.P)continue;
    const p=w.P;
    const x=cuts.has(p)?Math.min(p[0]-.0257,cuts.get(p)):
      id===24?lerp(w.pin[0],p[0],.633):lerp(w.pin[0],p[0],.669);
    row.push({x,p,w});
  }
  const rows=[];
  for(const [j,{x,p,w}] of row.entries()){
    const [u,y,z]=p;
    const d=(y-w.pin[1])/(u-w.pin[0]);
    const cloth=w.i<36,gap=cloth?.00395:.00477;
    let start=x;
    for(const l of [row[j-1],row[j+1]])if(l)start=Math.min(start,l.x+.004);
    if(cloth){
      // Follow the curve of the sound opening under the tenor cloth.
      // The quadratic approximates the x edge of the plate here with
      // a small inset. Wire length alone led out over the spruce.
      const t=-z-.177;
      start=1.434+2.38*t+1.91*t*t+.004*smoothstep(t,.11,.21);
    }
    const soft=(row[Math.max(0,j-2)].p[0]+row[Math.min(row.length-1,j+2)].p[0]
      +2*row[Math.max(0,j-1)].p[0]+2*row[Math.min(row.length-1,j+1)].p[0]+4*u)/10;
    // The steps are closest together in z at the low end. Allow
    // more land in x there so both sides of every post sit on iron.
    const margin=cloth?.018:id===24?.011:.008;
    const end=Math.max(u+margin,soft+.011);
    const at=b=>[b,y-gap+d*(b-u),z];
    rows.push([at(start),at(end)]);
  }
  part(g,ledge(rows,id),plate).name='Hitch bed '+(id+21);
}

// Strip at the pins. The wool bears on the underside of the steel.
function underlay(g,cords,name){
  const rows=[];
  for(const w of cords){
    const a=w.c.bass?.830:.627;
    const b=w.c.bass?.983:.898;
    rows.push([a,b].map(t=>{
      const q=mid(w.pin,w.T,t);
      q[1]-=w.r*.66;
      return q;
    }));
  }
  const end=(r,d)=>r.map(([x,y,z])=>[x,y,z+d]);
  rows.unshift(end(rows[0],-.0035));
  rows.push(end(rows.at(-1),.00345));
  ribbon(g,red,rows,.0039,name);
}

// Follow each band around the end of a run. Across a tight fold the
// face against the steel changes from top to bottom. The outer fibres
// follow a longer semicircle than the inner fibres. A straight-through
// change of height only needs a short, rounded ramp between two wires.
function foldEdges(paths,t){
  const rows=[];
  const sides=(a,dir)=>{
    const [p,q]=a,down=([x,y,z])=>[x,y-t,z];
    return dir>0?[p,q,down(q),down(p)]:[down(p),down(q),q,p];
  };
  const progress=(path)=>{
    const [[a,b]]=path;
    const h=path.at(-1)[0];
    return Math.sign((h[2]-a[2])*(b[0]-a[0])-(h[0]-a[0])*(b[2]-a[2]));
  };
  let dir=progress(paths[0]);
  for(const [index,run] of paths.entries()){
    const next=progress(run);
    if(index){
      const A=paths[index-1].at(-1),B=run[0];
      const axis=v(A[1]).sub(v(A[0])).setY(0).normalize();
      const forward=new T.Vector3(-axis.z,0,axis.x).multiplyScalar(dir);
      if(dir===next){
        for(let i=0;i<=6;i++){
          const a=i/6,reach=-.0028+.00289*a;
          const pts=A.map((p,j)=>v(p).lerp(v(B[j]),a*a*(3-2*a)).addScaledVector(forward,reach).toArray());
          rows.push(sides(pts,dir));
        }
      }else{
        const start=sides(A,dir),end=sides(B,next);
        for(let k=0;k<=12;k++){
          const u=k/12,angle=Math.PI*u;
          const row=start.map((p,j)=>{
            const dst=end[j];
            const anchor=v(p).lerp(v(dst),u*u*(3-2*u));
            const radius=.5*Math.abs(p[1]-dst[1]);
            anchor.y=.5*(p[1]+dst[1])+.5*(p[1]-dst[1])*Math.cos(angle);
            return anchor.addScaledVector(forward,radius*Math.sin(angle)).toArray();
          });
          rows.push(row);
        }
      }
      dir=next;
    }
    const first=index?1:0;
    const limit=run.length-(index+1<paths.length?1:0);
    for(let i=first;i<limit;i++)rows.push(sides(run[i],dir));
  }
  return rows;
}

// A strip folded between the strings. At each crossing, set the
// elevation of the cloth from the actual string, including its radius.
function folded(g,cords,path,width,name){
  const paths=[],thickness=.00186;
  const plane=(w,x)=>across(w,x);
  for(let k=1;k<path.length;k++){
    const [x,z]=path[k-1],dx=path[k][0]-x,dz=path[k][1]-z;
    const high=k%2===0;
    const knots=[];
    for(const w of cords){
      const start=plane(w,x),finish=plane(w,x+dx);
      const t=(start[2]-z)/(dz-(finish[2]-start[2]));
      const u=x+t*dx;
      if(u>w.pin[0]&&u<w.T[0])knots.push({t,w});
    }
    if(!knots.length)throw Error('Check fold '+k);
    knots.sort((a,b)=>a.t-b.t);
    const station=t=>{
      const a=knots.reduce((a,b)=>Math.abs(b.t-t)<Math.abs(a.t-t)?b:a);
      const w=a.w;
      const u=x+t*dx;
      const reach=w.T[0]-w.pin[0];
      const slope=(w.T[2]-w.pin[2])/reach;
      const half=Math.min(.028,width*hypot(dx,dz)/Math.abs(dz-slope*dx));
      const v=z+t*dz;
      const edge=f=>{
        const q=plane(w,u+f);
        const y=q[1]+(high?thickness+w.r*.71:-w.r*.71);
        return [u+f,y,v+slope*f];
      };
      return [edge(-half),edge(half)];
    };
    const rows=[station(0)];
    for(const {t} of knots)if(t>.0002&&t<.9998)rows.push(station(t));
    rows.push(station(1));
    paths.push(rows);
  }
  ribbon(g,tail,foldEdges(paths,thickness),thickness,name);
}
function bands(g,cords){
  const id=cords[0].i;
  if(id===20){
    // The six returns under the tail arch seat directly in the lower
    // casting. Their stagger belongs to the holes, not the iron.
    tailFelt(g,tail,cords);
    return;
  }
  shelf(g,cords);
  if(!id){
    underlay(g,cords,'Hitch cloth 1');
    folded(g,cords,[[2.423,-.266],[2.403,-.232],[2.411,-.368],
      [2.235,-.1530],[2.21,-.1946],[2.157,-.1423],[2.127,-.1675],
      [1.924,-.0873],[1.92,-.07],[1.9193,-.084]],.00778,'Bass braid');
    return;
  }
  const rest=cords.filter(w=>w.i>=36);
  duplexBar(g,rest);
  if(id===24){
    underlay(g,cords.filter(w=>w.i<36),'Hitch cloth 25');
  }
}

export function duplex(g){
  const runs=[list(0,19),list(20,23),list(24,52),list(53,70),list(71,87)];
  for(const cords of runs){
    tie(g,cords,cords[0].i);
    bands(g,cords);
  }
  mapleCap(g,ordered(runs[0]));
  mapleCap(g,ordered(runs.slice(1).flat()));
}
