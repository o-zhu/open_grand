// The two straight traps and bent iron link live under the keybed.
// All dimensions in world metres so their sockets agree with the deck.
import * as T from 'three';
import {block,group,rod,iron,satin,light,part} from './parts.mjs';
import {mat} from '../materials.mjs';
import {liftPivot,bankAngle,shiftPivot,ports,pitman} from './trap-motion.mjs';

const steel=mat('silver',0xc2bba8),lining=mat('wool',0xb21625);
const timber=mat('black',0x2b2421),leather=mat('leather',0x855139);

function moving(g,name,mode,id){
  g.name=name;
  g.traverse(o=>{if(o.isMesh)o.userData.motion=[mode,id];});
}

function lever(g,[x,z],[u,v],y,h,width,material){
  const o=block(g,material,(x+u)/2,y,(z+v)/2,Math.hypot(u-x,v-z),h,width,.0015);
  o.rotation.y=-Math.atan2(v-z,u-x);
  o.name='Pedal lever';
}

// With an oblique trap the endgrain faces are parallel to its axle.
// Shear the two cheeks of the blank along that axle. The open cylindrical
// pivot bore stays on the same line through the wood.
function pierced(g,outline,y,slope,z,pivot,width,material,swap=false){
  const s=new T.Shape(outline.map(q=>new T.Vector2(...q)));
  const bore=new T.Path();bore.absarc(pivot,y,.0043,0,2*Math.PI,true);s.holes.push(bore);
  const d=width*Math.hypot(1,slope);
  const geo=new T.ExtrudeGeometry(s,{depth:d-.00086,bevelSize:.00043,bevelThickness:.00043,
    bevelSegments:2,curveSegments:9});
  geo.translate(0,0,-d/2+.00043);
  const shear=new T.Matrix4().makeShear(0,slope,0,0,0,0);
  geo.applyMatrix4(shear);
  geo.translate(0,0,z-slope*pivot);
  if(swap)geo.rotateY(-Math.PI/2);
  part(g,geo,material).name='Pedal lever';
}

function rocker(g,[x,z],[u,v],y,h,width,material,pivot,swap=false){
  if(swap)[x,z,u,v]=[z,-x,v,-u];
  const slope=(v-z)/(u-x),mid=z+slope*(pivot-x);
  const top=y+h/2-.00043,bottom=y-h/2+.00043;
  pierced(g,[[x,top],[u,top],[u,bottom],[x,bottom]],y,slope,mid,pivot,width,material,swap);
}

function screw(g,x,y,z,r){
  rod(g,steel,[x,y,z],[x,y-.002,z],r,r*.91,12).name='Trap screw';
  block(g,iron,x,y-.002,z,1.45*r,.0004,.00085).rotation.y=32*x-41*z;
}

// Two cheeks and a pin per pivot. Orient the shaft across the rocker,
// not along the projected line of the oblique wooden levers.
function pivot(g,x,y,z,alongX=false,spacing=.021,bearing=.63455,width=.041,split=false){
  const p=group(g,x,y,z);p.name='Trapwork pivot';
  if(alongX)p.rotation.y=Math.PI/2;
  if(!split)block(p,satin,0,bearing-y-.006,0,width+.008,.012,2*spacing+.02,.0016).name='Pivot mount';
  for(const side of [-1,1]){
    if(split)block(p,satin,0,bearing-y-.006,side*spacing,width+.008,.012,.020,.0016).name='Pivot mount';
    const h=bearing-y+.005;
    block(p,timber,0,h/2-.015,side*spacing,width,h,.013,.0015).name='Trap cheek';
    for(const k of [-1,1])screw(p,k*(width/2-.0057),-.015,side*spacing,.0036);
    rod(p,light,[0,0,side*(spacing+.0064)],[0,0,side*(spacing+.0075)],.0053,.0053,14).name='Axle bush';
  }
  rod(p,steel,[0,0,-spacing-.0084],[0,0,spacing+.0084],.0035,.0035,14).name='Trap pivot pin';
}

// The spring has a fixed seating at the underside of the bed. Compress
// its pitch with the trap. Both end windings stay inside the leather cups.
function spring(parent,id,x,z){
  const h=id===1?.579:.569,y=.63455;
  const g=group(parent,x,h,z);
  const points=Array.from({length:89},(_,i)=>{
    const t=i/88,a=t*14*Math.PI;
    return new T.Vector3(.0078*Math.cos(a),t*(y-h-.006)+.003,.0078*Math.sin(a));
  });
  part(g,new T.TubeGeometry(new T.CatmullRomCurve3(points),88,.00116,6,false),steel).name='Return coil';
  rod(g,leather,[0,-.0024,0],[0,.0037,0],.0104,.0104,16).name='Lower spring seat';
  rod(parent,leather,[x,y-.0037,z],[x,y,z],.0116,.0116,16).name='Upper spring seat';
  moving(g,'Pedal return spring',14,id);
}

function shift(g){
  const link=group(g);
  // A dogleg keeps the shifting trap clear of the lyre lugs. Its upper
  // shoe bears on the short arm of a bell crank with a horizontal shaft.
  lever(link,[.524,-.042],[.334,-.042],.557,.020,.022,iron);
  lever(link,[.340,-.039],[.294,-.149],.557,.020,.022,iron);
  rocker(link,[.303,-.148],[.14,-.148],.557,.020,.022,iron,shiftPivot);
  rod(link,lining,[.282,.567,-.148],[.282,.569,-.148],.0091,.0091,14).name='Crank cushion';
  moving(link,'Shift trap',5,0);
  pivot(g,shiftPivot,.557,-.148,false,.022,.63455,.028);
  spring(g,0,.469,-.042);
  const crank=group(g);
  pierced(crank,[[-.158,.56943],[-.158,.582],[-.052,.582],[-.032,.592],[-.030,.601],
    [-.018,.601],[-.015,.590],[-.015,.577],[-.028,.56943]],
    .583,0,-.282,-.024,.018,steel,true);
  rod(crank,steel,[.282,.600,-.024],[.282,.689,-.024],.004,.004,16).name='Shift pin';
  part(crank,new T.SphereGeometry(.004,16,10),steel,.282,.689,-.024).name='Shift pin crown';
  moving(crank,'Shift bell crank',6,0);
  pivot(g,.282,.583,-.024,true,.021,.63455,.041,true);
}

function sostenuto(g){
  const [,{x,z}]=ports;
  const input=group(g);
  rocker(input,[.497,.03261],[.727,-.15161],.567,.018,.019,timber,.612);
  rod(input,steel,[.509,.547,.023],[.509,.558,.023],.009,.009,14).name='Sostenuto button';
  moving(input,'Sostenuto trap',5,1);
  pivot(g,.612,.567,-.0595,false,.033,.63455,.027);
  spring(g,1,.554,-.013);
  const relay=group(g);
  rocker(relay,[.718,-.131],[x-.003,z-.01],.541,.020,.021,timber,-.242,true);
  rod(relay,lining,[.715,.551,-.142],[.715,.558,-.142],.009,.009,14).name='Relay cushion';
  rod(relay,light,[x,.551,z],[x,.557,z],.008,.008,12).name='Sostenuto cup';
  moving(relay,'Sostenuto return lever',6,1);
  pivot(g,.715+(x-.715)*.1/.209,.541,-.242,true,.024,.63455,.029);
  const plunger=group(g);
  rod(plunger,light,[x,.557,z],[x,.731,z],.0035,.0035,14).name='Sostenuto link';
  rod(plunger,steel,[x,.689,z],[x,.718,z],.0039,.0039,12).name='Threaded adjuster';
  for(const y of [.689,.709])rod(plunger,light,[x,y,z],[x,y+.004,z],.005,.005,6).name='Adjusting nut';
  rod(plunger,light,[x,.717,z],[x,.729,z],.0053,.0053,12).name='Sostenuto coupling';
  const outline=new T.Shape([[-3,-9],[3,-9],[3,1],[2,2.9],[-2,2.9],[-3,1]]
    .map(v=>new T.Vector2(...v)));
  const bore=new T.Path();bore.absarc(0,0,2.23,0,2*Math.PI,true);outline.holes.push(bore);
  const cheek=new T.ExtrudeGeometry(outline,{depth:1.22,bevelEnabled:false,curveSegments:8});
  cheek.translate(0,0,-.61).scale(.001,.001,.001);
  const fork=group(plunger,x,.7365,z);fork.rotation.y=-bankAngle;
  for(const side of [-1,1])part(fork,cheek,light,0,0,side*.00387).name='Crank fork';
  moving(plunger,'Sostenuto connecting rod',13,1);
}

function sustain(g){
  const [x,y]=pitman,z=ports[2].z;
  const trap=group(g);
  rocker(trap,[.493,z],[liftPivot+.015,z],.557,.020,.024,timber,liftPivot);
  rod(trap,steel,[x,.567,z],[x,.571,z],.010,.010,16).name='Pitman cup';
  rod(trap,lining,[x,.571,z],[x,.574,z],.009,.009,16).name='Pitman cushion';
  moving(trap,'Damper trap',5,2);
  block(g,satin,.734,.616,z,.026,.0371,.076,.0012).name='Trap support';
  pivot(g,liftPivot,.557,z,false,.022,.5975);
  spring(g,2,.608,z);
  const jack=group(g);
  rod(jack,mat('spruce',0xe3bb87),[x,.574,z],[x,y,z],.0057,.0057,16).name='Damper pitman';
  for(const h of [.576,y-.009]){
    rod(jack,light,[x,h,z],[x,h+.007,z],.0063,.0063,16).name='Pitman ferrule';
  }
  moving(jack,'Pitman and ferrules',6,2);
  // A short stop on the underside of the bed limits the travel.
  const u=.555;
  block(g,timber,u,.608,z,.029,.0531,.031,.0019).name='Pedal stop';
  block(g,lining,u,.57754,z,.027,.0077,.029,.0011).name='Blocking felt';
}

export function trapwork(g){
  g.name='Trapwork';g.userData.assembly='Undercarriage/Pedal levers and pitmen';
  // Support the two mounting plates high enough for all three levers
  // to swing beneath the field of the keybed.
  for(const z of [-.094,.140])
    block(g,satin,.391,.617,z,.115,.0351,.080,.002).name='Lyre bearer';
  shift(g);sostenuto(g);
  const path=group(g);
  sustain(path);
  // Keep the fixed bearings with the working train on the inspection bench.
  path.traverse(o=>{if(o.isMesh)o.userData.motion??=[0,2];});
}
