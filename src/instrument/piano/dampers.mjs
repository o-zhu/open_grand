// Local x is parallel to a unison. The two pieces of felt bear on the
// outside of the winding or plain wire. Their spacing changes along the
// string, especially where the lowest notes open out towards the tail.
import * as T from 'three';
import { block,part,rod,group } from './parts.mjs';
import { mat } from '../materials.mjs';
import { register } from '../register.mjs';
import { course,damperPatches } from './scale.mjs';
import { caseEnds } from './damper-case.mjs';
import { axle,postArm,postBias,bankX } from './trap-motion.mjs';
import { boardFront,boardTop } from './board-plan.mjs';
import { guideTop } from './belly-datum.mjs';
import { plateLift } from './plate-bores.mjs';
import { flushScrew } from './plate-hardware.mjs';
const {lerp}=T.MathUtils;
const chalk=mat('damper'),red=mat('wool',0xa61526);
// Ebonised maple. Keep the satin coat separate from the gloss case.
const finish=mat('black',0x090c13).clone(),cheek=mat('oak',0x241d1b);
finish.roughness=.225;finish.metalness=.012;
const steel=mat('silver',0x959389),seat=mat('iron',0x583d2e);

function head(g,patch,foot,half,centres) {
  // A shallow ramp faces the player. Roll over the high point to a
  // long, almost flat tail with a small radius on the sawn end.
  const h=foot+.00132,i=g.userData.damper-21;
  const [a,b]=caseEnds(i,g.matrix,patch,h);
  const u=t=>lerp(a,b,t);
  const profile=[[a,0],[a,4.1],[a+.00018,4.69],[a+.00056,5.16],
    [a+.00112,5.45],[a+.0027,5.82],[u(.15),7.7],[u(.30),11.15],
    [u(.37),12.86],[u(.414),13.57],[u(.46),13.92],[u(.50),13.96],
    [u(.55),13.45],[u(.60),12.49],[u(.71),10.84],[u(.85),9.26],
    [b-.0022,8.3],[b-.001,8.04],[b-.00048,7.76],
    [b-.00013,7.25],[b,6.65],[b,0]].map(([x,y])=>[x,h+y*.001]);
  const pos=[],norm=[],idx=[],m=profile.length;
  const fillet=.00046,steps=3,n=2*(steps+1);
  for(const [i,[x,y]]of profile.entries()){
    const vec=(a,b)=>new T.Vector2(profile[b][0]-profile[a][0],profile[b][1]-profile[a][1]).normalize();
    const t=vec(Math.max(0,i-1),i).add(vec(i,Math.min(m-1,i+1))).normalize();
    const nx=-t.y,ny=t.x;
    for(let j=0;j<n;j++){
      const angle=(j<=steps?j-steps:j-steps-1)*Math.PI/(2*steps);
      const d=fillet*(1-Math.cos(angle));
      const width=(j<=steps?-1:1)*(half-fillet)+fillet*Math.sin(angle);
      pos.push(x-nx*d,y-ny*d,width);
      norm.push(nx*Math.cos(angle),ny*Math.cos(angle),Math.sin(angle));
      const k=n*i+j;
      if(i&&j)idx.push(k-n-1,k-n,k,k-n-1,k,k-1);
    }
  }
  const caps=idx.length;
  for(const j of [0,n-1]){
    const pts=profile.map((_,i)=>new T.Vector2(pos[3*(n*i+j)],pos[3*(n*i+j)+1]));
    for(const [a,b,c]of T.ShapeUtils.triangulateShape(pts,[]))
      idx.push(a*n+j,(j?b:c)*n+j,(j?c:b)*n+j);
  }
  for(const i of [0,m-1])for(let j=0;j<n;j++){
    const k=3*(i*n+j);
    pos.push(pos[k],h,pos[k+2]);norm.push(0,-1,0);
    const a=pos.length/3-1;
    if(i&&j)idx.push(a-n-1,a,a-n,a-n-1,a-1,a);
  }
  const box=new T.BufferGeometry();
  box.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  box.setAttribute('normal',new T.Float32BufferAttribute(norm,3));
  box.setIndex(idx);
  box.addGroup(0,caps,0);box.addGroup(caps,idx.length-caps,1);
  part(g,box,[finish,cheek]).name='Damper head';
  if(!centres)return;
  // Only the head follows the rise of the course. The lifter goes
  // through a vertical bore even on the inclined wound strings.
  // Put the wound bass eyes on the low side of the unisons. Their
  // course angle then leaves the doglegs in the same order as the keys.
  const sign=i<20?-1:1;
  const z=sign*(half+.00104),eye=h+.007;
  const zPost=register(i).impact.z+postBias;
  const xPost=bankX(axle[0]-postArm,zPost);
  const unbent=new T.Vector3(0,eye+.001,z).applyMatrix4(g.matrix);
  const x=T.MathUtils.clamp((xPost-unbent.x)/g.matrix.elements[0],-.011,.008);
  const top=new T.Vector3(x,eye+.001,z).applyMatrix4(g.matrix);
  const bend=top.clone().setY(.728),inverse=g.matrix.clone().invert();
  centres.push(top.clone().setY(.752));
  rod(g,steel,bend.clone().applyMatrix4(inverse).toArray(),[x,eye+.001,z],.00085,.00085,12).name='Damper wire';
  rod(g,seat,[x,eye,sign*(half-.00056)],[x,eye,z+sign*.00095],
    .00162,.00116,12).name='Damper eye';
  // Bend below the bushed guide. The head is drawn in the raised plate
  // frame (+31 mm) but the post stays with the keybed. A short straight
  // tail seats at the adjustment screw. Round the two changes of direction.
  const post=new T.Vector3(xPost,.714,zPost);
  const upper=bend.clone().setY(.726);
  const lower=post.clone().setY(.721);
  // Reserve a full straight insertion, including on the longest bent
  // wires. Uniform arc-length subdivision can cut across the lower bend
  // and clip the barrel wall by taking the last step through the wood.
  const portion=Math.min(.23,.002/upper.distanceTo(lower));
  const h1=upper.clone().lerp(lower,portion),h2=lower.clone().lerp(upper,portion);
  const h3=lower.clone().setY(.719);
  const segments=[
    new T.QuadraticBezierCurve3(bend,upper,h1),new T.LineCurve3(h1,h2),
    new T.QuadraticBezierCurve3(h2,lower,h3),new T.LineCurve3(h3,post)
  ];
  const station=t=>{
    const v=t*12;
    return v<5?[0,v/5]:v<6?[1,v-5]:v<11?[2,(v-6)/5]:[3,v-11];
  };
  const path=new T.Curve();
  path.getPointAt=(t,p)=>{const [k,f]=station(t);return segments[k].getPoint(f,p);};
  path.getTangentAt=(t,p)=>{const [k,f]=station(t);return segments[k].getTangent(f,p);};
  const pipe=new T.TubeGeometry(path,12,.00085,10,false);
  pipe.applyMatrix4(inverse);
  part(g,pipe,steel).name='Damper wire bend';
}

// Outline of a pad in the transverse plane. In the lower octaves a
// notched felt straddles a heavy string or a pair of fingers enters the
// gaps in a unison. A short flat pad takes over in the upper register.
function profile(shape,q,r,half,H){
  const top=[[-half+.00037,H],[-half+.00008,H-.00023],[-half,H-.0012]];
  const flip=p=>p.toReversed().map(([x,y])=>[-x,y]);
  let points;
  if(shape==='single'){
    points=[[-half+.00031,.0029],[-half+.00053,-.54*r],[-1.91*r,-.54*r],
      [-.42*r,.758*r],[0,1.027*r],[.42*r,.758*r],[1.91*r,-.54*r],
      [half-.00053,-.54*r],[half-.00031,.0029]];
  }else if(shape==='flat'){
    const y=r*.28;
    points=[[-half+.00007,y+.00086],[-half+.00028,y+.00022],[-half+.00067,y],
      ...q.flatMap(z=>[[z-1.21*r,y],[z-.89*r,.461*r],[z-.378*r,.822*r],
        [z+.34*r,.836*r],[z+.895*r,.466*r],[z+1.18*r,y]]),
      [half-.00067,y],[half-.00028,y+.00022],[half-.00007,y+.00086]];
  }else{
    // On the last three-string wound notes the copper layer becomes
    // especially thin. Limit compression so that a pad bears on the
    // outside of the winding even at the edge of a turn.
    const woundSplit=shape==='split'&&r>.0007;
    const outer=.878*(woundSplit?Math.max(r,.000775):r);
    const a=q[0]+outer,b=q.at(-1)-outer;
    const y=-.00162;
    points=[[a-.00056,.00251],[a,0],[a+.00046,y]];
    if(shape==='split'){
      const z=q[1],c=woundSplit?Math.max(r,.000736):r;
      points.push([z-.936*c-.000194,y],[z-.936*c,0],[z-.784*c,.60*c],
        [z,1.193*c],[z+.784*c,.60*c],[z+.936*c,0],[z+.936*c+.000194,y]);
    }
    points.push([b-.00046,y],[b,0],[b+.00056,.00251]);
  }
  return [...top,...points,...flip(top)];
}

function pad(g,u,len,mode,q,r,w,h) {
  const pos=[],ids=[];
  const rings=[[u-len*.5,.00009],[u-len*.5+.00017,0],
    [u+len*.5-.00017,0],[u+len*.5,.00009]];
  for(const [i,[x,shrink]]of rings.entries()){
    const loop=profile(mode,q(x),r,w-shrink,h);
    const n=loop.length,k=pos.length/3;
    for(const [j,[z,y]]of loop.entries()){
      pos.push(x,y,z);
      if(i){
        const a=k+j,b=k+(j+1)%n;
        ids.push(a-n,a,b-n,a,b,b-n);
      }
    }
    if(!i||i===rings.length-1){
      const c=pos.length/3;
      for(const [z,y]of loop)pos.push(x,y,z);
      const triangles=T.ShapeUtils.triangulateShape(loop.map(p=>new T.Vector2(...p)),[]);
      for(const [a,b,d]of triangles)ids.push(c+a,c+(i?d:b),c+(i?b:d));
    }
  }
  const geom=new T.BufferGeometry();
  geom.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geom.setIndex(ids);geom.computeVertexNormals();
  const foot=part(g,geom,chalk);
  foot.userData.shape=mode;
  block(g,red,u,h+.000632,0,len+.00011,.00144,2*w+.000167,.00019).name='Damper backing';
}

// Keep two separately removable wire guides. The first stops at the
// cross-strung bass break. Both have their own feet on the soundboard.
function guideRail(g,centres){
  // A straight bass blank. Plane the long guide in runs to stay clear
  // of the high hammer tails and the return at the end of the panel.
  const short=[[.670,-.669],[.65161,-.351]];
  const long=[[.6509,-.348],[.63117,.1314],[.6268,.17],[.622,.231],
    [.617,.354],[.61548,.408],[.61548,.431]];
  const row=[...short,...long];
  const rear=(x,z)=>x+.009-.00188*T.MathUtils.smoothstep(z,.408,.431);
  const cloth=mat('wool',0x863036);
  const ferrule=new T.LatheGeometry([[.00242,-.0176],[.00242,0],[.00269,.00012],
    [.00265,.00054],[.00239,.00077],[.00142,.00077],[.00115,.0006],
    [.00104,.00031],[.00104,-.01752],[.00125,-.01771],[.00242,-.0176]]
    .map(p=>new T.Vector2(...p)),16);
  const stock=mat('oak',0xc69560);
  for(const [path,bank] of [[short,centres.slice(0,20)],[long,centres.slice(20)]]){
    const cut=[...path.map(([x,z])=>[rear(x,z),z]),...path.toReversed().map(([x,z])=>[x-.009,z])];
    const rail=new T.Shape(cut.map(p=>new T.Vector2(...p)));
    for(const {x,z} of bank){
      // Match the sixteen facets of the pressed-in bushing.
      const hole=new T.Path();hole.absarc(x,z,.00240,0,2*Math.PI,true);rail.holes.push(hole);
      part(g,ferrule,cloth,x,guideTop-plateLift,z).name='Wire guide bush';
    }
    const r=.00029;
    const t=new T.ExtrudeGeometry(rail,{depth:.0176-2*r,curveSegments:8,
      bevelSize:r,bevelOffset:-r,bevelThickness:r,bevelSegments:2});
    t.rotateX(Math.PI/2);
    part(g,t,stock,0,guideTop-plateLift-r).name='Guide rail';
  }
  // Plane each landing across the 17.5 mm overlap on the tapered
  // soundboard. Stop short of the long bridge in the treble. Pass over
  // the void in front of the panel to the rear face of the guide.
  for(const z of [-.645,-.357,-.3415,.147,.425]){
    const i=row.findIndex(p=>p[1]>=z);
    const [x0,z0]=row[i-1],[x1,z1]=row[i];
    const end=lerp(rear(x0,z0),rear(x1,z1),(z-z0)/(z1-z0))-.0008;
    const front=boardFront(z),tail=front+.0175;
    const bedY=boardTop(front,z)-plateLift;
    const slope=(boardTop(tail,z)-plateLift-bedY)/(tail-front);
    const mid=(end+tail)/2,y=bedY+slope*(mid-front);
    const shoe=block(g,stock,mid,y+.006,z,tail-end,.012,.009,.00078);
    const u=(front+tail)/2;
    const across=(boardTop(u,z+.0045)-boardTop(u,z-.0045))/.009;
    shoe.geometry.applyMatrix4(new T.Matrix4().makeShear(slope,0,0,0,0,across));
    shoe.name='Guide support';
    const x=tail-.006,v=bedY+slope*(x-front)+.012;
    // Slotted steel heads sit on the five planed landings. The
    // shanks in the wood and the threads are not visible here.
    const holder=group(g,x,v,z);
    holder.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),new T.Vector3(-slope,1,-across).normalize());
    flushScrew(holder,0,.000657,0,15300*z,.37);
    for(const head of holder.children){
      head.name='Guide stub';
      delete head.userData.countersink;
    }
  }
}

// The Action view needs one profiled head and its two pads. Only the
// complete rank needs the wire, posts and accumulated guide centres.
export function damperAt(parent,i,centres){
  const c=course(i),{x,y,z,bass,end:[a,b,d]}=c;
  const patch=damperPatches(i,c),{high,size,offset}=patch;
  const t=c.at+patch.behind,xx=lerp(x,a,t),zz=lerp(z,d,t);
  const yaw=Math.atan2(d-z,a-x),drop=Math.atan2(b-y,Math.hypot(d-z,a-x));
  const L=Math.hypot(d-z,a-x,b-y),k=(d-z)/L;
  const damper=group(parent,xx,lerp(y,b,t),zz);
  damper.rotation.set(0,-yaw,drop,'YXZ');
  damper.userData.damper=i+21;
  const spacing=lerp(c.pitch,c.spread,t);
  const positions=u=>Array.from({length:c.count},(_,j)=>{
    const off=j-(c.count-1)*.5;
    const delta=(c.spread-c.pitch)*off;
    const travel=(u-off*spacing*k)/(L+delta*k);
    return (off*spacing+delta*travel)*Math.cos(yaw);
  });
  const half=i<20?.00539:.00524;
  const H=(bass?.01231:.01146)-.00097*high;
  damper.updateMatrix();
  head(damper,patch,H,half,centres);
  for(const s of [-1,1]){
    const mode=i<8?'single':i<13?'double':i<20||(i<44&&s<0)?'split':'flat';
    const center=s*offset;
    pad(damper,center,size,mode,positions,c.wound||c.radius,half-.00019,H);
  }
  return damper;
}

export function dampers(parent){
  const centres=[];
  for(let i=0;i<71;i++)damperAt(parent,i,centres);
  guideRail(parent,centres);
}
