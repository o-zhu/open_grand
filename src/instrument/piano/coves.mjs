// Cast-in root radii. The moulding turns from the actual inclined
// wall of a bar into the bed, even where both are moving in height.
// All workshop dimensions are in mm in this file.
import {Box3,Sphere,BufferGeometry,Float32BufferAttribute,Vector3,MathUtils} from 'three';
import {facets,joinSkins,paths,at,project} from './cast-contacts.mjs';
import {part} from './parts.mjs';
import {pinMouth} from './pin-bed.mjs';
import {sinkRadius} from './plate-hardware.mjs';

const {clamp,smoothstep}=MathUtils;
// Keep the parent triangles for offline light transfer. These
// references are never part of the packaged instrument.
export const castJoins=new WeakMap();
const field=['Main pin bed','Raised bass bed','Wrestplank casting'];
const specs=[
  ['Tail vault',/^(Spine|Bass) rib$/,6.4],
  ['Tail end wall',/^(Spine|Bass) rib$/,4.5],
  ['Spine rib','Hitch bed 21',5.6],
  ['Plate base',/^(Spine|Bass|Tenor|Treble|High) rib$/,5.0],
  ['Rolled aperture',/^(Tenor|Treble|High) rib$/,4.0],
  ['Rolled plate flange',/^(Spine|Bass|Tenor|Treble|High) rib$/,4.0],
  [field,'Short rib',3.65,({p},r)=>p.z<0?2:r],
  ['Rolled plate flange','Short rib',3.3],
  ['Plate base',/^Hitch bed (45|74|92)$/,1.8],
  // Long returns and the eyes beneath the plate bolts. Leave washers,
  // the removable diagonal strut and screw cuts alone.
  ['Rolled plate flange','Treble return rib',3.25],
  // Only the near corner of the C8 shelf turns tightly. Keep
  // the full rounding along its top, clear of the duplex bar.
  ['Rolled plate flange','Hitch bed 92',3.25,({p},r)=>
    r*(1-.74*smoothstep(p.y,825,831)*(1-smoothstep(p.x,637.5,647.5)))],
  ['Rolled plate flange','Web boss',3.8,({p},r)=>r*(.117+.883*smoothstep(p.x,259,268))],
  ['Short rib','Web boss',3.1,({p},r)=>r*(.42+.58*smoothstep(p.y,832,836.5))],
  // The shoulder finishes inside the main casting below the eye.
  ['Treble rib','Web boss',3.15,({p},r)=>r*smoothstep(p.y,831,839)],
  ['Plate base','Web boss',3.5],
  ['Web boss','Hitch bed 45',2.8],
  ['Bass web',/^(Wrestplank return|Web boss|Pivot shoulder|Bass cross fillet)$/,2.95],
  ['Bass web','Transverse rib',2.95,({p},r)=>r*(1-.82*smoothstep(p.y,910,915))],
  ['Wrestplank return','Web boss',2.65,({p},r)=>r*(.27+.73*smoothstep(p.y,833,838))],
  ['Wrestplank casting','Wrestplank return',1.8],
  // The block bears directly on the inside face of the rear flange.
  ['Wrestplank casting','Wrestplank flange',1.58,({m},r)=>r*smoothstep(m.y,.16,.42)],
  ['Short rib','Treble return rib',2.5],
  ['Rolled aperture','Hitch bed 21',2.45],
  ['Treble bolt pad','High rib',2.6],
  // The bottom of this shallow lip is already within the casting.
  ['Treble bolt pad','Hitch bed 74',2.6,({n},r)=>n.y>0?r:0],
  // Small shoulders stop before the guide washers, gauge impressions
  // and the underfelt on either side of the break.
  [field,/^Counterbearing seat /,1.87],
  ['Raised bass bed','Front bearing 1',1.65],
  ['Front bearing 1','Agraffe rail 1',.92],
  ['Main pin bed','Front bearing 21',.45],
  ['Front bearing 21','Agraffe rail 21',1.72],
  [field,/^Agraffe rail /,1.15],
  ['Bass web',/^Agraffe rail /,1.65],
  ['Tenor return rib','Agraffe rail 21',1.04],
  ['Short rib',/^Treble (flange|bar) /,1.45],
  ['Treble return rib','Treble bar 72',1.7],
  ['Wrestplank casting','Bass web',1.38],
  ['Raised bass bed','Bass web',1.35,({p},r)=>r*smoothstep(p.x,398,407)*(1-smoothstep(p.x,416,424))],
  ['Rolled plate flange','Wrestplank casting',1.35],
  ['Tail vault','Hitch bed 21',1.9],
  ['Plate base','Rolled plate flange',1.78],
  ['Pivot shoulder',/^(Transverse rib|Bass neck rib|Bass cross fillet)$/,2.7],
  ['Treble return rib','Treble corner fillet',1.6,({p},r)=>r*(.24+.76*smoothstep(p.x,527,533))],
  [/^(First|Second) capo fillet$/, /^Treble flange /,1.34],
  [/^Treble flange /, /^Treble bar /,1.42],
  ['Transverse rib',/^Treble (bar|flange) /,1.28]
];
const mix=(a,b,t)=>a.clone().lerp(b,t);
const move=(a,b,d)=>a.clone().addScaledVector(b,d);
const diff=(a,b)=>a.clone().sub(b);

// Keep triangles sound on the same 10 µm lattice as the downloadable
// model. A perfectly valid hairline cap can flip on quantisation.
function packed(p){
  return new Vector3(
    Math.fround(p.x*.001),Math.fround(p.y*.001),Math.fround(p.z*.001)
  ).multiplyScalar(1e5).round();
}
const face=(a,b,c)=>diff(b,a).cross(diff(c,a)).normalize();

// Find the two points of tangency on the actual facets. The mould
// changes draft along its length. Use the continuous design normals
// for the tangent runs so the profile never jumps at a facet edge.
function section(A,B,s,radius,count){
  const {p,a,b,m,n}=s;
  const cos=n.dot(m);
  if(cos>.932||cos<-.79||a.dot(b)>.955||a.dot(b)<-.86)return;
  const u=move(m,n,-cos).normalize(),v=move(n,m,-cos).normalize();
  const ratio=Math.sqrt((1-cos)/(1+cos));
  let run=radius*Math.min(ratio,1.32),l,r;
  while(run>.24){
    l=project(A,move(p,u,run),n,run*.43);
    r=project(B,move(p,v,run),m,run*.43);
    if(l&&r&&l.n.dot(n)>.83&&r.n.dot(m)>.83&&
       l.n.dot(r.n)>-.86&&l.n.dot(r.n)<.96)break;
    run*=.76;
  }
  if(run<=.24)return;
  // A quintic shoulder has a flat tangent *and* zero curvature at
  // each land. Use the tangent-circle sag as the midpoint target.
  // Embed just the outermost edge, away from the visible quadrant.
  const k=4/3*Math.tan(Math.acos(cos)/4)/ratio;
  const size=Math.min(.032,run*.022),core=Math.min(1.8,.41*run);
  const f=.6*k,g=1-(32*(.5-.375*k-.012)-1-5*(1-f))/10;
  const L=diff(p,l.p).projectOnPlane(l.n),R=diff(p,r.p).projectOnPlane(r.n);
  const controls=[move(l.p,l.n,-size),move(l.p,L,f),move(l.p,L,g),
    move(r.p,R,g),move(r.p,R,f),move(r.p,r.n,-size)];
  const back=move(move(p,u,-core),v,-core),base=packed(back);
  const row=[];
  for(let j=0;j<=count;j++){
    const t=j/count,w=1-t;
    const weights=[w**5,5*t*w**4,10*t*t*w**3,10*t**3*w*w,5*t**4*w,t**5];
    const x=new Vector3();
    controls.forEach((q,i)=>x.addScaledVector(q,weights[i]));
    const rate=(t,w)=>f*w**4+4*(g-f)*t*w**3+6*(1-g)*t*t*w*w;
    const phase=clamp((t-.086)/.828,0,1);
    const N=mix(l.n.clone().multiplyScalar(rate(phase,1-phase)),r.n.clone().multiplyScalar(rate(1-phase,phase)),.5).normalize();
    row.push({x,N,q:packed(x)});
  }
  return {p,row,back,base,run,radius:run/Math.min(ratio,1.32),l,r};
}

function stations(path,radius,labels){
  const out=[],span=Math.min(7.5,Math.max(4.9,radius*1.52));
  // Refine along and across the run near a gauge or bore. A long
  // chord can miss a narrow mark between two clear tangent points.
  const edge=(d)=>({...at(path,d),d});
  function divide(a,b){
    const mid=edge((a.d+b.d)*.5);
    if(b.d-a.d>.44&&(
       b.d-a.d>span||(b.d-a.d>.8&&labels.some(box=>box.distanceToPoint(mid.p)<span+radius))||
       mid.p.distanceToSquared(mix(a.p,b.p,.5))>.00045||
       a.n.dot(b.n)<.994||a.m.dot(b.m)<.994||a.a.dot(b.a)<.988||a.b.dot(b.b)<.988)){
      divide(a,mid);divide(mid,b);
    }else out.push(a);
  }
  const end=edge(path.length);
  divide(edge(0),end);
  out.push(end);
  return out;
}

// Reject folds and inverted triangles on both the pattern and the
// packed grid. Backs and caps also belong to the closed volume.
function validFace(a,b,c){
  return face(a.x,b.x,c.x).dot(face(a.q,b.q,c.q))>.25;
}
function endSound(s,other,first){
  if(!s||!other)return false;
  const root={x:s.back,q:s.base},axis=face(s.back,s.row[0].x,s.row.at(-1).x);
  for(let j=1;j<s.row.length;j++){
    const l=s.row[j-1],r=s.row[j];
    if(face(s.back,l.x,r.x).dot(axis)<.2||!validFace(root,l,r))return false;
  }
  // A sharp change of draft can bring the end fan back through
  // the next row. Keep that row entirely on the interior side.
  if(diff(other.back,s.back).dot(axis)<0)axis.negate();
  if(other.row.some(q=>diff(q.x,s.back).dot(axis)<.028))return false;
  // The fan need not be exactly planar, since its ends are projected
  // onto curved faces. A rounded tip may approach its own next span.
  const a=first?s:other,b=first?other:s;
  for(let j=1;j<s.row.length;j++){
    const f=[s.base,s.row[j-1].q,s.row[j].q];
    if(diff(other.base,f[0]).dot(axis)<.1)return false;
    for(let i=1;i<a.row.length;i++){
      const l=a.row[i-1].q,r=b.row[i-1].q,u=a.row[i].q,v=b.row[i].q;
      for(const g of [[l,r,u],[r,v,u]])
        if(!f.some(x=>g.includes(x))&&intersects(f,g))return false;
    }
  }
  return true;
}
// On a convex turn, the diagonal of the buried return can cut the
// outside of the sweep even though both rows advance. Check locally
// during the radius solve, before forming any of the caps.
const axis=new Vector3();
function intersects(a,b){
  const edges=f=>[diff(f[1],f[0]),diff(f[2],f[1]),diff(f[0],f[2])];
  const separate=d=>{
    const p=d.dot(a[0]),q=d.dot(a[1]),r=d.dot(a[2]);
    const x=d.dot(b[0]),y=d.dot(b[1]),z=d.dot(b[2]);
    return Math.max(p,q,r)<Math.min(x,y,z)||Math.max(x,y,z)<Math.min(p,q,r);
  };
  const u=edges(a),v=edges(b);
  const n=u[0].clone().cross(u[1]),m=v[0].clone().cross(v[1]);
  if(separate(n)||separate(m))return false;
  for(const e of u)for(const f of v)if(separate(axis.crossVectors(e,f)))return false;
  if(!axis.crossVectors(n,m).lengthSq())
    for(const e of [...u,...v])if(separate(axis.crossVectors(n,e)))return false;
  return true;
}

function tucked(a,b,grid){
  const point=grid?'q':'x',back=grid?'base':'back';
  const near=a.row[0][point],far=b.row[0][point],end=a.row.at(-1)[point],last=b.row.at(-1)[point];
  for(const f of [[near,a[back],b[back]],[near,b[back],far],[end,last,b[back]],[end,b[back],a[back]]]){
    const d=face(...f),limit=d.dot(f[0])-1.e-6;
    for(let i=1;i<a.row.length;i++){
      const l=a.row[i-1][point],r=b.row[i-1][point],u=a.row[i][point],v=b.row[i][point];
      if(Math.max(d.dot(l),d.dot(r),d.dot(u),d.dot(v))<limit)continue;
      for(const g of [[l,r,u],[r,v,u]])if(!f.some(x=>g.includes(x))&&intersects(f,g))return false;
    }
  }
  return true;
}
function continuous(a,b){
  if(!a||!b)return false;
  const d=diff(b.p,a.p).normalize();
  if(diff(b.back,a.back).dot(d)<.035)return false;
  const lBack={x:a.back,q:a.base},rBack={x:b.back,q:b.base};
  if(!validFace(a.row[0],lBack,rBack)||!validFace(a.row[0],rBack,b.row[0])||
     !validFace(a.row.at(-1),b.row.at(-1),rBack)||!validFace(a.row.at(-1),rBack,lBack))return false;
  function valid(a,b,c){
    const l=face(a.x,b.x,c.x),r=face(a.q,b.q,c.q);
    return l.dot(a.N)>.32&&l.dot(b.N)>.32&&l.dot(c.N)>.32&&
           r.dot(a.N)>.21&&r.dot(b.N)>.21&&r.dot(c.N)>.21;
  }
  for(let i=0;i<a.row.length;i++){
    const l=a.row[i],r=b.row[i];
    if(diff(r.x,l.x).dot(d)<.05||l.N.dot(r.N)<.68)return false;
    if(i&&(!valid(a.row[i-1],b.row[i-1],l)||!valid(b.row[i-1],r,l)))return false;
  }
  return tucked(a,b,false)&&tucked(a,b,true);
}

// Merge straight, nearly parallel runs after solving the local
// radius. The accepted chord must follow every shoulder within
// 35 µm and keep its normal within about a degree and a half.
function simplify(list){
  if(list.length<3)return list;
  const kept=[list[0]];
  function span(i,j){
    const a=list[i],b=list[j],d=diff(b.p,a.p);
    const split=()=>{const k=(i+j)>>1;span(i,k);span(k,j);};
    if(j-i>1){
      const dd=d.lengthSq();
      if(dd>110||dd<.001||!continuous(a,b))return split();
      for(let k=i+1;k<j;k++){
        const m=list[k],t=diff(m.p,a.p).dot(d)/dd;
        if(t<0||t>1||mix(a.back,b.back,t).distanceToSquared(m.back)>.0064)return split();
        for(let y=0;y<m.row.length;y++){
          const u=a.row[y],v=b.row[y],q=m.row[y];
          if(mix(u.x,v.x,t).distanceToSquared(q.x)>.001225||
              mix(u.N,v.N,t).normalize().dot(q.N)<.99968)return split();
        }
      }
    }
    kept.push(b);
  }
  span(0,list.length-1);
  return kept;
}

// At a curved lip the first visible vertex is a fraction of a millimetre
// in from the buried end. Interpolate the local face at the emergence,
// otherwise the curve can catch a second glint where it leaves the rib.
function shoulders(list,A,B){
  for(const {row,l,r,run} of list){
    const end=row.length-1;
    for(let j=1;j<end;j++){
      const t=Math.min(j,end-j)/end;
      if(t>=.41)continue;
      const a=j<end/2?l:r,{x,N}=row[j];
      const tol=Math.min(.23,run*.102);
      const u=project(j<end/2?A:B,x,a.n,tol+.04);
      if(!u||u.n.dot(a.n)<.79||u.n.dot(N)<.81)continue;
      const signed=diff(x,u.p).dot(a.n);
      const w=(1-smoothstep(signed,0,tol))*(1-smoothstep(t,.22,.41));
      N.addScaledVector(diff(u.n,a.n),w).normalize();
      const width=Math.min(.113,.045*run);
      const land=(1-smoothstep(signed,.002,width))*(1-smoothstep(t,.19,.39))*smoothstep(run,.97,2.35);
      N.lerp(u.n,land).normalize();
    }
  }
}

// Where the lip curls around a corner, its radius and its path can
// turn at the same time. Follow both tangents in the exposed quadrant.
function saddle(list,loop){
  const n=list.length;
  const tangent=(x,a,b)=>diff(b,x).normalize().add(diff(x,a).normalize()).normalize();
  for(let i=0;i<n;i++){
    const row=list[i].row,end=row.length-1;
    const before=loop?list[(i+n-1)%n]:list[i-1];
    const after=loop?list[(i+1)%n]:list[i+1];
    for(let j=1;j<end;j++){
      const {x,N}=row[j];
      const across=tangent(x,row[j-1].x,row[j+1].x);
      const along=tangent(x,before?.row[j].x??x,after?.row[j].x??x);
      const t=Math.min(j,end-j)/end;
      const G=along.clone().cross(across).normalize();
      const amount=smoothstep(t,.09,.35)*smoothstep(G.dot(N),.63,.92);
      // Preserve the small overrun at the two tangencies. The crown
      // follows the profile analytically, with a correction for the
      // actual turn and the lengthwise taper of the swept section.
      const corrected=N.clone().lerp(G,.45).projectOnPlane(along).normalize();
      N.lerp(corrected,amount).normalize();
    }
  }
}

function solid(list,loop,A,B){
  const reduced=simplify(list);
  if(loop?reduced.length>=3:
    endSound(reduced[0],reduced[1],true)&&endSound(reduced.at(-1),reduced.at(-2),false))list=reduced;
  saddle(list,loop);
  shoulders(list,A,B);
  const pos=[],normal=[],faces=[];
  function add(p,n){
    pos.push(p.x*.001,p.y*.001,p.z*.001);normal.push(...n);
    return pos.length/3-1;
  }
  const flat=(a,b,c)=>{
    const n=diff(b,a).cross(diff(c,a)).normalize();
    faces.push(add(a,n),add(b,n),add(c,n));
  };
  const quad=(a,b,c,d)=>{flat(a,b,c);flat(a,c,d);};
  const rows=list.map(({row})=>row.map(({x,N})=>add(x,N)));
  for(let i=1;i<list.length+Number(loop);i++){
    const l=list[i-1],r=list[i%list.length];
    const a=rows[i-1],b=rows[i%list.length];
    for(let j=1;j<a.length;j++)faces.push(a[j-1],b[j-1],a[j],b[j-1],b[j],a[j]);
    quad(l.row[0].x,l.back,r.back,r.row[0].x);
    quad(l.row.at(-1).x,r.row.at(-1).x,r.back,l.back);
  }
  if(!loop)for(const s of [-1,1]){
    const {back,row}=list.at(s<0?0:-1);
    for(let j=1;j<row.length;j++){
      const a=row[j-1].x,b=row[j].x;
      flat(back,s<0?a:b,s<0?b:a);
    }
  }
  const geo=new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute(pos,3));
  geo.setAttribute('normal',new Float32BufferAttribute(normal,3));
  geo.setIndex(faces);
  castJoins.set(geo,{stride:rows[0].length,contacts:list.map(({l,r})=>[l,r])});
  return geo;
}


function turn(path,A,B,radius,limit,labels,emit){
  const points=stations(path,radius,labels),count=radius>=5.5?16:radius>=4?12:radius>=2.3?10:8;
  if(path.loop)points.pop();
  const n=points.length,links=n-Number(!path.loop);
  if(links<1)return;
  const r=points.map(q=>limit?limit(q,radius):radius);
  const rows=points.map((s,i)=>section(A,B,s,r[i],count));
  const distance=(i,j)=>j>i?points[j].d-points[i].d:path.length-points[i].d+points[j].d;
  // Limit the rate of contraction. This lets a radius die into a
  // narrow shoulder gradually without a step at the first obstruction.
  for(let pass=0;pass<6;pass++){
    const next=rows.map(a=>a?a.radius:.22);
    for(let i=0;i<links;i++){
      const j=(i+1)%n;
      if(!rows[i]||!rows[j]||continuous(rows[i],rows[j]))continue;
      next[i]=Math.min(next[i],rows[i].radius*.72);
      next[j]=Math.min(next[j],rows[j].radius*.72);
    }
    for(let i=0;i<links;i++){
      const j=(i+1)%n;
      next[j]=Math.min(next[j],next[i]+.43*distance(i,j));
    }
    for(let i=links-1;i>=0;i--){
      const j=(i+1)%n;
      next[i]=Math.min(next[i],next[j]+.43*distance(i,j));
    }
    let changed=false;
    for(let i=0;i<n;i++)if(rows[i]&&next[i]<r[i]-.002){
      r[i]=next[i];
      rows[i]=section(A,B,points[i],r[i],count);
      changed=true;
    }
    if(!changed)break;
  }
  const edges=rows.map((a,i)=>i<links&&continuous(a,rows[(i+1)%n]));
  const stop=edges.indexOf(false);
  if(stop<0){
    if(n>=3)emit(solid(rows,true,A,B),true,path.length);
    return;
  }
  // A loop split at a difficult turn can still be continuous through
  // station zero. Start at the break so a cap never crosses that run.
  let first=stop+1;
  for(let k=first;k<=stop+n;k++){
    if(edges[k%n])continue;
    let last=k;
    while(first<last&&!endSound(rows[first%n],rows[(first+1)%n],true))first++;
    while(last>first&&!endSound(rows[last%n],rows[(last-1)%n],false))last--;
    if(first<last){
      const length=distance(first%n,last%n);
      const list=Array.from({length:last-first+1},(_,i)=>rows[(i+first)%n]);
      if(length>=1)emit(solid(list,false,A,B),false,length);
    }
    first=k+1;
  }
}
const matches=(o,key)=>typeof key==='string'?o.name===key:key.test(o.name);

export function castCoves(group,material){
  const pieces=group.children.filter(o=>o.isMesh&&o.material?.userData.kind==='harp');
  const data=new Map();
  // Allow for the whole rectangular footprint of each stamped wire
  // gauge. The exposed lip can overhang a slash without touching it.
  const labels=group.children.filter(o=>o.userData.gauge).map(o=>{
    const box=new Box3().setFromBufferAttribute(o.geometry.attributes.position).translate(o.position);
    return new Box3(box.min.multiplyScalar(1000),box.max.multiplyScalar(1000)).expandByScalar(.24);
  });
  // The last little bit of a shoulder enters the metal just below
  // the surface. Keep the entire bevel of each drilled seat clear.
  const seats=group.children.filter(o=>o.userData.pin||o.name==='Countersunk plate screw')
    .map(o=>new Sphere(o.position.clone().multiplyScalar(1000),1000*(o.userData.pin?pinMouth:sinkRadius)));
  function get(o){
    if(!data.has(o)){
      const cap=castJoins.get(o.geometry);
      data.set(o,facets(o,0,cap?cap.stride*cap.contacts.length:Infinity));
    }
    return data.get(o);
  }
  const flats=field.map(name=>get(pieces.find(o=>o.name===name)));
  data.set(field,flats.reduce(joinSkins));
  function blend(a,b,radius,limit){
    const A=get(a),B=get(b);
    if(!A.box.intersectsBox(B.box))return;
    const close=a===field||a.name==='Main pin bed'?labels.filter(box=>box.distanceToPoint(
      B.box.clampPoint(box.getCenter(new Vector3()),new Vector3()))<radius*2.1):[];
    const bores=a===field&&b.name==='Short rib'
      ?seats.filter(o=>B.box.distanceToPoint(o.center)<o.radius+radius*1.6):[];
    function safe(s,r){
      let size=limit?limit(s,r):r;
      for(const box of close)size=Math.min(size,box.distanceToPoint(s.p)*.71);
      if(bores.length){
        const cos=clamp(s.n.dot(s.m),-.79,.932),run=Math.min(1.32,Math.sqrt((1-cos)/(1+cos)));
        for(const hole of bores){
          const d=(Math.hypot(s.p.x-hole.center.x,s.p.z-hole.center.z)-hole.radius-.24)/run;
          // Round the change of radius as the rib passes the bore.
          size=Math.min(size,d)-.25*Math.max(0,1-Math.abs(size-d))**2;
        }
      }
      return size;
    }
    for(const path of paths(A,B)){
      if(path.length<4.2)continue;
      turn(path,A,B,radius,safe,[...close,...bores],(geo,loop,length)=>{
        const o=part(group,geo,material);
        const patch=castJoins.get(geo),bed=patch.contacts[Math.floor(patch.contacts.length/2)][0].mesh;
        o.name=bed.userData.cove?'Cast cove · Tail shoulder · blend':'Cast cove · '+bed.name+' / '+b.name+' · blend';
        patch.parents=[bed,b];
        o.userData.cove={base:bed.name,arm:b.name,loop,length};
      });
    }
  }
  for(const [base,arm,radius,limit] of specs){
    const beds=base===field?[field]:pieces.filter(o=>matches(o,base));
    const bars=pieces.filter(o=>matches(o,arm));
    for(const a of beds)for(const b of bars)blend(a,b,radius,limit);
  }
  // At the open end of the tail vault two full-size radii meet at
  // right angles. Turn their exposed skins into each other too.
  const coves=(base,arm)=>group.children.filter(({userData:{cove}})=>cove?.base===base&&cove.arm===arm);
  const beds=coves('Spine rib','Hitch bed 21'),vaults=coves('Tail vault','Spine rib');
  for(const a of beds)for(const b of vaults)blend(a,b,1.8);
}
