// Independent of the music desk and the large lid. Coordinates are metres.
// u is distance up the face from the swivel. v is depth into the wood.
// When closed the same coordinates are [pivot X − u, pivot Y + v].
import {Matrix4} from 'three';

// Motion 15 belongs to the lid. Motion 16 flexes the shift spring.
// The cover moves rigidly on its own swivel at every pedal depth.
export const coverMode=17;

// The swivel is just ahead of the front face on a short cheek
// plate. With the lid down the front roll is just inside the arm.
export const axle=[.20098,.7626],lean=.043,travel=Math.PI/2+lean;
export const faceDepth=.00178,backDepth=.01998;
export const heel=-.0116,crown=.1978,overhang=-.0365,lip=.0121;
export const endZ=.69935,earZ=.70405,wing=.00165;
export const fixingV=.0112,fixingU=[0,.023];
export const centre=(heel+crown)/2,mapHeight=.218;
const c=Math.cos(lean),s=Math.sin(lean);
export const facePoint=(u,v=faceDepth)=>[axle[0]+u*s+v*c,axle[1]+u*c-v*s];
export function swing(t,out=new Matrix4()){
  const [x,y]=axle,a=Math.max(0,Math.min(1,t))*travel;
  const cos=Math.cos(a),sin=Math.sin(a);
  return out.makeRotationZ(a).setPosition(x*(1-cos)+y*sin,y*(1-cos)-x*sin,0);
}
