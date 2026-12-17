import * as T from 'three';
import {mat} from '../materials.mjs';
import {pitch,pinY,pinZ,lift,heel,joint,stop,shortLength,shortPitch} from './lid-plan.mjs';
import {group,part,block,rod,bead} from './parts.mjs';

const bar=mat('black',0x171415).clone(),shadow=mat('black',0x080705);
bar.userData.family=59;
const screw=mat('hinge',0xc0944e), dark=mat('iron',0x2b241b);
const stick=mat('ebony',0x16131a).clone();
stick.userData.family=58; // Satin finish on the folding prop
const {PI,cos,sin}=Math;
const [x,y,z]=heel,thickness=.012;

// Project each heel into the underside plane. The short stick pivots
// within the stowed full stick. Its reach determines the second pitch.
const dz=z-pinZ,dy=y-pinY;
const longAt=pinZ+dz*cos(pitch)+dy*sin(pitch);
const reach=lift+dz*sin(pitch)-dy*cos(pitch);
export {shortPitch};
const shortAt=pinZ+(dz-joint)*cos(shortPitch)+dy*sin(shortPitch);

function rectangle(p,x,y,w,h,r){
  const a=x-w*.5,b=x+w*.5,c=y-h*.5,d=y+h*.5;
  p.moveTo(a+r,c);p.lineTo(b-r,c);p.quadraticCurveTo(b,c,b,c+r);
  p.lineTo(b,d-r);p.quadraticCurveTo(b,d,b-r,d);
  p.lineTo(a+r,d);p.quadraticCurveTo(a,d,a,d-r);
  p.lineTo(a,c+r);p.quadraticCurveTo(a,c,a+r,c);
  return p;
}

function solid(g,outline,t,bevel,m){
  const geo=new T.ExtrudeGeometry(outline,{
    depth:t-2*bevel,curveSegments:9,bevelThickness:bevel,
    bevelSize:bevel,bevelSegments:3
  });
  return part(g,geo,m);
}

function slotted(g,x,z,y,a,r){
  // Nearly flush. Cut the glint with a dark, slightly recessed slot.
  const head=group(g,x,y,z);
  head.rotation.y=a;
  rod(head,shadow,[0,.00053,0],[0,-.00018,0],r*1.2,r*1.13,24);
  rod(head,screw,[0,0,0],[0,-.00057,0],r,r*.947,28);
  rod(head,screw,[0,-.00057,0],[0,-.00082,0],r*.947,r*.826,28);
  block(head,dark,0,-.000837,0,r*1.876,.000119,.00105);
}

function batten(hinge,at,start,end,wide,holes,front){
  const g=group(hinge,at);
  g.name=front?'Prop rail':'Rear lid stiffener';
  g.userData.assembly='Lid/Underside rails';
  const bevel=.00102;
  const shape=rectangle(new T.Shape(),0,(start+end)*.5,wide,end-start,.00265);
  if(front){
    const round=new T.Path();
    round.absarc(0,shortAt,.0125,0,2*PI,true);
    shape.holes.push(round);
    shape.holes.push(rectangle(new T.Path(),0,longAt,.026,.024,.002));
    // Both cups are open at the visible face, with dark bottoms sunk
    // well inside the wood. Leave clearance for the square stick.
    rod(g,shadow,[0,0,shortAt],[0,-stop,shortAt],.0124,.0117,32).name='Short prop cup';
    block(g,shadow,0,-stop/2,longAt,.0256,stop,.0236,.0005).name='Long prop socket';
  }
  const board=solid(g,shape,thickness,bevel,bar);
  board.name=front?'Mortised lid rail':'Lid brace';
  board.position.y=-bevel;
  board.rotation.x=PI/2;
  holes.forEach((z,i)=>slotted(g,0,z,-thickness,.671*i*i+1.052*i-.44,.0046));
}

function foldedStick(g,h,treble){
  // A slightly waisted square section. A real opening through the
  // lower end houses the narrow, hinged half stick when folded.
  // At the tip the bevel reaches the stop inside the mortise.
  const depth=.0208,t=.00134;
  const s=new T.Shape(),b=h-stop-t;
  s.moveTo(-.0197,-.011);
  s.quadraticCurveTo(-.0225,-.011,-.0225,.005);
  s.lineTo(-.018,.176);
  s.bezierCurveTo(-.018,.20,-.0148,.22,-.0189,.238);
  s.lineTo(-.0196,.245);
  s.quadraticCurveTo(-.0197,.247,-.0169,.2496);
  s.bezierCurveTo(-.014,.253,-.0136,.263,-.0136,.276);
  s.lineTo(-.0092,b);s.lineTo(.0092,b);s.lineTo(.0136,.276);
  s.bezierCurveTo(.0136,.263,.014,.253,.0169,.2496);
  s.quadraticCurveTo(.0197,.247,.0196,.245);
  s.lineTo(.0189,.238);
  s.bezierCurveTo(.0148,.22,.018,.20,.018,.176);
  s.lineTo(.0225,.005);
  s.quadraticCurveTo(.0225,-.011,.0197,-.011);
  s.closePath();
  s.holes.push(rectangle(new T.Path(),0,.17,.0164,.254,.0079));
  const shaft=solid(g,s,depth,t,stick);
  shaft.name='Full lid prop';
  shaft.position.z=-depth*.5+t;
  // Dress the two narrow faces down towards the top shoulder.
  const geo=shaft.geometry,p=geo.attributes.position;
  for(let i=0;i<p.count;i++){
    const k=1-.16*T.MathUtils.smoothstep(p.getY(i),.276,b);
    p.setZ(i,(p.getZ(i)+shaft.position.z)*k-shaft.position.z);
  }
  geo.computeVertexNormals();
  // When laid across the plate a rubber-headed tack bears on the crown
  // of the treble strut. Cut the shank to the actual casting in case
  // space, so the rolled top and the seat always meet when folded.
  const lane=.14, at=z-lane, r=.0056;
  treble.updateWorldMatrix(true,false);
  const ray=new T.Raycaster(new T.Vector3(x,y,lane),new T.Vector3(0,-1,0));
  const seat=ray.intersectObject(treble,false)[0];
  if(!seat||seat.distance<.009+r)throw Error('Check the folded prop seat on the treble strut');
  const rise=seat.distance;
  rod(g,shadow,[0,at,-.009],[0,at,r-rise],.0064,r,24).name='Prop button foot';
  const dome=new T.SphereGeometry(r,24,12,0,2*PI,0,PI/2);
  dome.rotateX(-PI/2);
  part(g,dome,shadow,0,at,r-rise).name='Prop button';
  // The upper portion of the slot is a blind housing. Leave a through
  // opening at the heel for the short stick to swing out of the stock.
  block(g,stick,0,.209,-.00927,.0168,.174,.00224,.00069).name='Half stick recess';
  const half=group(g,0,joint,0);
  half.name='Half stick pivot';
  block(half,stick,0,(shortLength-.013)/2,0,.0122,shortLength+.013,.0156,.0026).name='Nested half stick';
  rod(g,dark,[-.0225,joint,0],[.0225,joint,0],.00235,.00235,20).name='Half stick pin';
  for(const s of [-1,1]){
    rod(g,screw,[s*.0217,joint,0],[s*.02275,joint,0],.0042,.00364,24);
    block(g,dark,s*.0228,joint,0,.00016,.00091,.0068).rotation.x=.829*s;
  }
}

export function stays(piano,panel){
  batten(panel,x,-.646,.68,.043,[-.605,-.463,-.321,-.179,-.037,.105,.247,.389,.531,.644],true);
  batten(panel,1.773,-.642,.123,.039,Array.from({length:6},(_,i)=>.079-.135*i),false);
  const g=group(panel,x,-reach,longAt);
  g.name='Folding lid prop';g.userData.assembly='Lid/Stick and stays';
  foldedStick(g,reach,piano.getObjectByName('Treble rib'));
  // Inner cheek mounting keeps the heel and both hinge ears below the
  // closed rail. The leaf on the case remains when the lid is hidden.
  const base=group(piano,x,y,z);
  base.name='Lid prop hinge';base.userData.assembly='Lid/Stick and stays';
  block(base,screw,0,-.006,.02345,.068,.034,.0041,.0014).name='Clevis plate';
  rod(base,dark,[-.0301,0,0],[.0301,0,0],.0041,.0041,24).name='Prop hinge pin';
  for(const s of [-1,1]){
    const ear=group(base,s*.0271);
    const p=new T.Shape();
    p.moveTo(.0221,-.011);p.lineTo(0,-.011);
    p.absarc(0,0,.011,-PI/2,-3*PI/2,true);
    p.lineTo(.0221,.0096);p.closePath();
    const bore=new T.Path();
    bore.absarc(0,0,.0045,0,2*PI,false);p.holes.push(bore);
    const casting=solid(ear,p,.0056,.0006,screw);
    casting.name='Clevis ear';
    casting.rotation.y=-PI/2;casting.position.x=.0022;
    rod(ear,dark,[s*.0028,0,0],[s*.0032,0,0],.0064,.0064,20);
    bead(ear,screw,s*.0032,0,0,.0012,.0049,.0049);
    block(ear,dark,s*.0042,0,0,.00041,.00107,.0071).rotation.x=.46*s;
    for(const h of [-.016,.004]){
      const screwHead=group(base,.014*s,h,.0214);screwHead.rotation.x=PI/2;
      slotted(screwHead,0,0,0,1.25*s+32*h,.0034);
    }
  }
}
