// Top pin and loop. The knob and blade represent the
// released position. Only the eye moves with the lid. Sizes are estimates
// from the treble bend on two concert grands. Local +Z points outwards.
import * as T from 'three';
import {toCreasedNormals} from 'three/addons/utils/BufferGeometryUtils.js';
import {mat} from '../materials.mjs';
import {group,part,black,iron} from './parts.mjs';
import {bends,caseFace} from './case-plan.mjs';
import {turned} from './plate-hardware.mjs';

const {PI}=Math;
const gold=mat('hinge',0xd7ae69),brass=mat('hinge',0xbb9353);
const stations=bends();
const centre=stations.findIndex(q=>q.p.y>0&&q.p.x<1.162);
const {p,normal}=stations[centre],yaw=Math.atan2(-normal.x,-normal.y);
const tangent=new T.Vector2(-normal.y,normal.x);
const outside=caseFace-.7735,inside=-.066,bladeZ=-.0912;

// Work in millimetres for normal welding around fine bevels.
function polish(geometry){
  return toCreasedNormals(geometry.scale(1000,1000,1000),.65).scale(.001,.001,.001);
}

// The common axis is normal to the wall. Scribe both seats to the actual
// faceted section, with a slight bedding allowance under the rear face.
function rose(g,offset,side,r,finish,name){
  const rim=stations.slice(centre-7,centre+8).reverse().map(q=>{
    const v=q.p.clone().addScaledVector(q.normal,-offset).sub(p);
    return [v.dot(tangent),-v.dot(normal)-offset];
  });
  const geo=turned([[0,0],[r-.8,0],[r-.32,.12],[r,.46],[r,1.34],
    [r-.19,1.69],[r-.58,1.97],[r-1,2],[0,2]],48);
  geo.rotateX(side*PI/2);
  const pos=geo.attributes.position;
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),z=pos.getZ(i),j=rim.findIndex(a=>a[0]>x);
    const [u,a]=rim[j-1],[v,b]=rim[j];
    const seat=T.MathUtils.lerp(a,b,(x-u)/(v-u));
    pos.setZ(i,z+(seat-side*.00008)*(1-Math.abs(z)/.002));
  }
  part(g,polish(geo),finish,0,0,offset).name=name;
}

function cut(shape,depth,round,curveSegments=20){
  const geo=new T.ExtrudeGeometry(shape,{depth:depth-2*round,curveSegments,
    bevelSize:round,bevelThickness:round,bevelSegments:3});
  geo.translate(0,0,round-depth/2);
  return toCreasedNormals(geo,.22).scale(.001,.001,.001);
}

export function waistCatch(parent){
  const g=group(parent,p.x,.922,p.y);
  g.name='Lid catch';g.rotation.y=yaw;
  rose(g,outside,1,16,black,'Knob seat');
  rose(g,inside,-1,14.5,brass,'Catch rosette');
  function axial(name,m,z,profile){
    const geo=turned(profile,48);
    geo.rotateX(Math.sign(z)*PI/2);
    part(g,polish(geo),m,0,0,z).name=name;
  }
  axial('Waist knob',black,outside+.002,[[0,0],[10.2,0],[10.7,.3],[10.6,1.2],
    [10.4,2.4],[10.8,3.7],[12.2,5],[16.9,6],[19.7,7.2],[21.1,8.8],
    [21.35,10.6],[20.9,12.4],[19.5,13.9],[17.9,14.3],[16.7,14.1],
    [15.1,15.4],[12.2,17],[8.8,18.1],[4.6,18.8],[0,19.1]]);
  axial('Catch spindle',gold,inside-.002,[[0,0],[7.8,0],[8.2,.35],[8.2,1.35],
    [7.86,1.8],[5.64,2.5],[5.2,3.2],[5.2,19.5],[5.7,20],[6.3,20.2],
    [6.3,21],[4.1,21],[4.1,25.4],[0,25.4]]);
  // Cut a pivot bore through the full blade. The nose is parked just
  // clear of the loop, with an open throat under the rounded return.
  const blade=new T.Shape();
  blade.moveTo(-7.3,0);
  blade.bezierCurveTo(-7.3,-8.8,5.3,-10.6,7.4,-2.1);
  blade.lineTo(22.4,49.6);
  blade.quadraticCurveTo(23.4,53.7,19.8,55.1);
  blade.bezierCurveTo(15.4,56.8,9.8,58.2,5.2,58.3);
  blade.lineTo(5.2,54.6);
  blade.quadraticCurveTo(11.2,54.1,17.2,51.8);
  blade.lineTo(3.1,9.1);
  blade.bezierCurveTo(-.9,5.7,-7.3,6.1,-7.3,0);
  const hole=new T.Path();
  hole.absarc(0,0,4.95,0,2*PI,true);
  blade.holes.push(hole);
  part(g,cut(blade,4,.47,9),brass,0,0,bladeZ).name='Catch blade';
  axial('Catch washer',iron,-.0934,[[0,0],[7.22,0],[7.22,.39],[0,.39]]);
  for(const angle of [.42,.42+PI]){
    const half=new T.Shape();
    half.absarc(0,0,6.61,.139,PI-.139);
    const cap=part(g,cut(half,1.22,.26,16),gold,0,0,-.0944);
    cap.name='Catch screw head';cap.rotation.z=angle;
  }
}

// Match the catch axis in the coordinate system of the closed leaf.
// The eye is pierced across the tangent so the hook can enter sideways.
export function lidEye(panel){
  const g=group(panel,p.x,0,p.y);
  g.name='Lid eye';g.rotation.y=yaw;
  const plate=turned([[0,0],[20.5,0],[21,.32],[21,1.3],[20.5,2.05],
    [19.7,2.49],[18.2,2.76],[9.2,2.8],[0,2.8]],48);
  plate.rotateX(PI);
  part(g,polish(plate),gold,0,0,bladeZ).name='Eye plate';
  const eye=new T.Shape();
  eye.moveTo(-8.15,-3.35);eye.lineTo(-8.15,-12.8);
  eye.absarc(0,-12.8,8.15,PI,2*PI);
  eye.lineTo(8.15,-3.35);
  const hole=new T.Path();
  hole.absarc(0,-12.4,5.91,0,2*PI,true);
  eye.holes.push(hole);
  const loop=part(g,cut(eye,4.5,.55),brass,0,0,bladeZ);
  loop.rotation.y=PI/2;loop.name='Lid loop';
}
