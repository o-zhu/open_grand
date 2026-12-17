import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mat } from '../materials.mjs';
const {sin,cos,PI,sqrt}=Math;
export { block, bead, mould, rod, v, part, group, filled, black, satin, iron, gold, light, red };
const black=mat('ebony',0x100e0f), satin=mat('black',0x13100f), iron=mat('iron',0x25201f);
const gold=mat('gilt',0xd59539), light=mat('brass',0xe7b767), red=mat('velvet',0x8d161c);
const boxGeo=new T.BoxGeometry();
const v=(a)=>new T.Vector3(...a);
function part(g,geo,m,x=0,y=0,z=0){
  const a=new T.Mesh(geo,m);
  a.position.set(x,y,z);g.add(a);return a;
}
function group(g,x=0,y=0,z=0){
  const a=new T.Group();a.position.set(x,y,z);g.add(a);return a;
}
function block(g,m,x,y,z,w,h,d,r=0){
  // Give the long lacquer rails a rolled highlight through the full turn.
  const divisions=m.userData.family===5&&Math.max(w,d)>.3?4:1;
  const a=part(g,r?new RoundedBoxGeometry(w,h,d,divisions,r):boxGeo,m,x,y,z);
  if(!r)a.scale.set(w,h,d);return a;
}
function rod(g,m,a,b,r,R=r,n=12,open=false){
  const va=v(a),vb=v(b),delta=vb.clone().sub(va),c=va.lerp(vb,.5);
  const s=part(g,new T.CylinderGeometry(R,r,delta.length(),n,1,open),m,c.x,c.y,c.z);
  s.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize());return s;
}
function bead(g,m,x,y,z,r,ry=r,rz=r){
  const a=part(g,new T.SphereGeometry(r,10,6),m,x,y,z);a.scale.set(1,ry/r,rz/r);return a;
}
function mould(g,m,pts,r){
  return part(g,new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(v)),Math.max(12,pts.length*2),r,6,false),m);
}
function filled(g,m,outline,y,thick,fillet=.002){
  const s=new T.Shape(outline);
  const q=new T.ExtrudeGeometry(s,{depth:thick-2*fillet,bevelEnabled:fillet>0,bevelSegments:2,
    bevelThickness:fillet,bevelSize:fillet,steps:1});
  q.rotateX(PI/2);return part(g,q,m,0,y+thick-fillet,0);
}
