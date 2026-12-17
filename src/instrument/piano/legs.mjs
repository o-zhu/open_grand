// The two front landings bear on the keybed rails. At the other end the
// pad bridges two splayed braces and follows the tail of the bending form.
import * as T from 'three';
import {TessellateModifier} from 'three/addons/modifiers/TessellateModifier.js';
import {toCreasedNormals} from 'three/addons/utils/BufferGeometryUtils.js';
import {block,bead,rod,v,part,group,black,satin,iron,light,filled} from './parts.mjs';
import {mat} from '../materials.mjs';
import {offsetRim} from './case-plan.mjs';
import {repairCaps} from './triangulation.mjs';
import {cross,soffit} from './joinery.mjs';
import {casters,trail,pitch} from '../floor.mjs';

const {PI}=Math;
const spun=mat('silver',0xd7ae6c),brass=mat('brass',0xc99b5d);
const cast=mat('brass',0xc9a160),steel=mat('silver',0x938b7e);
const frontTop=.5975,frontStep=.576,frontSeat=.5645,tailStep=.621,tailSeat=.603;
const foot=.122,ankle=.194;
const pt=(x,z)=>new T.Vector2(x,z);

// The broad, satin-finished pad follows the actual tail. Continue the
// rim tangents around both shoulders into a straight edge on the inside.
function tailPad(leg,x,z){
  const edge=offsetRim(.012),tangent=pt(1,0),front=-.203;
  const rear=u=>pt(cross(edge,pt(x,z+u),tangent).at(-1).t,u);
  function corner(s){
    const a=rear(s*.328),d=a.clone().sub(rear(s*.326));
    const b=a.clone().addScaledVector(d,.106/Math.abs(d.y));
    return new T.CubicBezierCurve(a,b,pt(front,s*.424),pt(front,s*.225)).getPoints(24);
  }
  const back=Array.from({length:55},(_,i)=>rear(.328*(i-27)/28));
  const shape=new T.Shape([...corner(-1).reverse(),...back,...corner(1)]);

  // Two slotted heads in the exposed edge, one on each long brace.
  // The dark cylinders continue through the pad to the bearing face.
  const fillet=.00175,dx=-.152;
  for(const [u,turn] of [[-.180,.77],[.143,2.08]]){
    const hole=new T.Path();
    hole.absarc(dx,u,.0096,0,2*PI,true);
    shape.holes.push(hole);
    const screw=group(leg,dx,tailStep,u);
    screw.name='Tail pad screw';screw.rotation.y=turn;
    rod(screw,iron,[0,.00152,0],[0,soffit-tailStep,0],.00769,.00769,32).name='Pad screw body';
    for(const side of [0,PI]){
      const half=new T.Path();
      half.absarc(0,0,.00742,.129,PI-.129);
      const head=filled(screw,steel,half.getPoints(9),.00008,.00144,.00027);
      head.name='Pad screw head';head.rotation.y=side;
    }
  }
  const geo=new T.ExtrudeGeometry(shape,{depth:soffit-tailStep-2*fillet,curveSegments:24,
    bevelThickness:fillet,bevelSize:fillet,bevelSegments:3});
  // Smooth the shoulders in millimetres, preserving both bevel edges
  // and the much smaller rolled margins around the bores.
  toCreasedNormals(geo.scale(1000,1000,1000),.22).scale(.001,.001,.001);
  geo.rotateX(PI/2);
  part(leg,geo,satin,0,soffit-fillet).name='Tail landing';
}

function landing(leg,x,z,tail){
  if(tail){
    tailPad(leg,x,z);
    block(leg,black,0,(tailSeat+tailStep)*.5,0,.128,tailStep-tailSeat,.478,.003).name='Tail seat';
  }else{
    block(leg,black,0,(frontStep+frontTop)*.5,0,.532,frontTop-frontStep,.137,.0036).name='Front landing';
    block(leg,black,0,(frontSeat+frontStep)*.5,0,.392,frontStep-frontSeat,.129,.0028).name='Front seat';
  }
  // Washers bear on the exposed flats. None crosses the leg moulding.
  for(const s of [-1,1]){
    const u=tail?.018:.227*s,w=tail?.221*s:0,y=tail?tailSeat:frontStep;
    rod(leg,iron,[u,y,w],[u,y-.002,w],.0108,.0108,24).name='Landing washer';
    rod(leg,steel,[u,y-.002,w],[u,y-.0026,w],.009,.009,24).name='Landing collar';
    rod(leg,iron,[u,y-.0026,w],[u,y-.008,w],.0078,.0073,6).name='Landing bolt';
  }
}

// The brass stem enters a bored square foot. The narrow lip covers the
// top of this bore and a separate eased bead joins the tapered shaft.
function socket(leg){
  const h=.068,fillet=.0016;
  const shape=new T.Shape([[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>pt(a*.041,b*.041)));
  const bore=new T.Path();bore.absarc(0,0,.0163,0,2*PI,true);shape.holes.push(bore);
  const geo=new T.ExtrudeGeometry(shape,{depth:h-2*fillet,bevelSegments:3,bevelSize:fillet,
    bevelThickness:fillet,curveSegments:16});
  repairCaps(geo).rotateX(-PI/2);
  // Continue the slight taper below the ankle, leaving the circular
  // bore and its bevel coaxial with the brass stem. Apply the local
  // inverse transpose to the normal, including the easing on each end.
  const {position:p,normal:n}=geo.attributes;
  const slope=(1-78/85.2)/h;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i);
    if(Math.max(Math.abs(x),Math.abs(z))<.03)continue;
    const scale=1-slope*(h-p.getY(i)-fillet);
    const u=n.getX(i)/scale,v=n.getZ(i)/scale;
    p.setXYZ(i,x*scale,p.getY(i),z*scale);
    const normal=new T.Vector3(u,n.getY(i)-slope*(x*u+z*v),v).normalize();
    n.setXYZ(i,...normal);
  }
  part(leg,geo,black,0,foot+fillet,0).name='Socket block';
  block(leg,black,0,(ankle+foot+h)*.5,0,.086,ankle-foot-h,.086,.0012).name='Ankle lip';
}

export function legs(g,roundedLoops){
  for(const [x,z,yaw]of casters){
    const leg=group(g,x,0,z),tail=x>1;
    leg.name=tail?'Tail support':z>0?'Treble support':'Bass support';
    landing(leg,x,z,tail);
    const neck=tail?tailSeat-.098:frontSeat-.075;
    const flare=tail?[
      [.004,.055,.052],[.011,.056,.053],[.021,.059,.054],[.031,.063,.055],
      [.041,.069,.056],[.051,.076,.057],[.061,.086,.058],[.069,.097,.058],
      [.076,.110,.059],[.082,.125,.059],[.087,.142,.06],[.091,.166,.06],
      [.094,.188,.06],[.095,.195,.06],[.098,.201,.06]
    ]:[
      [.004,.053,.051],[.011,.055,.052],[.021,.059,.053],[.031,.065,.054],
      [.04,.072,.055],[.048,.081,.056],[.055,.092,.057],[.061,.105,.058],
      [.065,.118,.059],[.068,.132,.059],[.070,.149,.06],[.071,.164,.06],
      [.072,.18,.06],[.075,.184,.06]
    ];
    roundedLoops(leg,black,[
      [ankle,.041,.041,.0026],[.195,.0409,.0409,.0026],[.1965,.0401,.0401,.0026],
      [.1976,.0378,.0378,.0028],[.199,.0363,.0363,.0028],[.201,.0353,.0353,.0027],
      [.204,.035,.035,.0026],[.389,.043,.043,.0027],
      [neck-.009,.049,.049,.0029],[neck-.0048,.0494,.0494,.0028],
      [neck-.0039,.0498,.0498,.0029],[neck-.0036,.051,.051,.0032],
      [neck-.003,.0517,.0516,.0033],[neck-.0018,.0523,.052,.0035],
      ...flare.map(([h,w,d])=>[neck+h,tail?d:w,tail?w:d,.0035])
    ],5).name=tail?'Tail leg':z>0?'Treble leg':'Bass leg';
    socket(leg);
    caster(leg,yaw);
  }
}

function turned(g,m,name,x,y,z,profile,side=0,n=32){
  const geo=new T.LatheGeometry(profile.map(([u,v])=>pt(u,v)),n);
  if(side)geo.rotateX(side*PI/2);
  const o=part(g,geo,m,x,y,z);o.name=name;
}

// Proportions of a concert twin roller. The bearing flange is 61.5 mm
// across, the stem 27.5 mm and the wheel 90 mm. Floor to flange is 122 mm.
function caster(leg,yaw){
  const g=group(leg);g.name='Brass caster';g.rotation.y=yaw;
  const x=-trail,r=.045;
  rod(g,brass,[0,foot,0],[0,.172,0],.01375,.01375,32).name='Caster stem';
  rod(g,steel,[0,.172,0],[0,.176,0],.0085,.00835,24).name='Stem end';
  turned(g,brass,'Mounting flange',0,.116,0,[
    [0,0],[.03025,0],[.03075,.0005],[.03075,.0055],[.03025,.006],[0,.006]]);
  rod(g,iron,[0,.1155,0],[0,.116,0],.03,.03,32).name='Race seam';
  turned(g,spun,'Swivel race',0,.1095,0,[
    [0,0],[.0299,0],[.03066,.00065],[.03066,.0055],[.0302,.006],[0,.006]]);
  rod(g,steel,[0,.1055,0],[0,.1095,0],.021,.021,32).name='Swivel bearing';
  rod(g,brass,[0,.1025,0],[0,.1055,0],.021,.0209,32).name='Swivel neck';
  block(g,cast,-.013,.09775,0,.072,.0095,.105,.0018).name='Fork deck';
  const fork=new T.Shape();
  fork.moveTo(-.043,.0935);fork.lineTo(.021,.0935);fork.lineTo(.021,.086);
  fork.bezierCurveTo(-.013,.086,-.006,.087,x+.0195*Math.cos(-.45),r+.0195*Math.sin(-.45));
  fork.absarc(x,r,.0195,-.45,-3.58,true);fork.closePath();
  const bore=new T.Path();bore.absarc(x,r,.01485,0,2*PI,false);fork.holes.push(bore);
  // A quarter millimetre reveal keeps the sides off the plane of the deck.
  const inner=.0435,outer=.05225,cheek=(inner+outer)*.5,depth=outer-inner-.0024;
  const raw=new T.ExtrudeGeometry(fork,{depth,bevelSize:.00135,bevelThickness:.0012,
    bevelSegments:3,curveSegments:16});
  // Short triangles keep the shadow under the cap close to the hub.
  const shape=new TessellateModifier(.013,10).modify(raw);
  const profile=[
    [.0065,-.0173],[.019,-.0173],[.040,-.0173],[.043,-.0171],[.04435,-.0165],
    [r,-.0152],[r,.0152],[.0446,.0162],[.0438,.017],[.0423,.0173],
    [.0398,.0172],[.0388,.0168],[.0381,.0159],[.0377,.0119],[.0371,.0061],
    [.0361,.0032],[.0345,.0021],[.031,.0014],[.024,.0014],[.021,.0021],
    [.019,.0037],[.0172,.0068],[.0164,.0115],[.0159,.0156],[.0152,.0168],
    [.0132,.0173],[.0065,.0173],[.0065,-.0173]
  ];
  for(const s of [-1,1]){
    turned(g,spun,'Roller',x,r,pitch*s,profile,s,64);
    part(g,shape,cast,0,0,cheek*s-depth/2).name='Fork cheek';
    turned(g,brass,'Axle bushing',x,r,inner*s,[
      [.0065,0],[.01349,0],[.01349,outer-inner],[.0065,outer-inner],[.0065,0]],s);
    turned(g,steel,'Hub washer',x,r,(inner-.0012)*s,[
      [.0065,0],[.01255,0],[.0127,.00015],[.0127,.00105],[.01255,.0012],[.0065,.0012],[.0065,0]],s,24);
    turned(g,light,'Axle button',x,r,outer*s,[
      [0,0],[.0136,0],[.0139,.0004],[.0139,.0015],[.0128,.0019],
      [.0125,.00235],[.0125,.0042],[.0121,.0047],[.0112,.0051],[0,.0051]],s);
  }
  rod(g,steel,[x,r,-outer],[x,r,outer],.00615,.00615,24).name='Axle';

  // Released brake. The bridge spans both treads just below the deck.
  // A narrow pressure screw approaches from the open side of the fork.
  block(g,mat('bronze'),-.044,.09205,0,.016,.0019,.052,.00048).name='Brake shoe';
  const a=v([-.046,.098,0]),b=v([-.090,.118,0]),d=b.clone().sub(a).normalize();
  const tip=t=>b.clone().addScaledVector(d,t).toArray();
  rod(g,light,a.toArray(),tip(-.013),.0063,.0058,20).name='Pressure screw';
  for(let j=0;j<5;j++)
    rod(g,spun,tip(-.027+j*.00165),tip(-.0264+j*.00165),.00658,.00627,20).name='Brake thread';
  rod(g,brass,tip(-.016),tip(-.004),.0083,.0089,24).name='Brake boss';
  rod(g,light,tip(-.004),tip(-.003),.0099,.0108,32).name='Brake ferrule';
  rod(g,spun,tip(-.003),tip(.0028),.0108,.0108,32).name='Brake knob';
  rod(g,light,tip(.0028),tip(.00355),.0108,.00995,32).name='Brake bevel';
  const [u,y]=tip(-.010);
  rod(g,light,[u,y,-.036],[u,y,.036],.00355,.00355,16).name='Brake handle';
  for(const s of [-1,1])bead(g,spun,u,y,.036*s,.0035,.0035,.0013).name='Handle end';
}
