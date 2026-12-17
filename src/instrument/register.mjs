import {rankWidth} from '../action/shift.mjs';
import {capstan,dip,keyLimit,K,trigger,wippenAngle,extraBore} from '../action/linkage.mjs';
import * as T from 'three';
import {course} from './piano/scale.mjs';
import {plateLift} from './piano/plate-bores.mjs';

// Align each felt crown with the acoustic strike point. For a widened
// unison the centre is the mean of the individual string centre lines.
export function register(i){
  const {x,y,z,end,radius,wound,at}=course(i);
  const impact=new T.Vector3(x,y,z).lerp(new T.Vector3(...end),at);
  impact.y+=plateLift-(wound||radius);
  const transform=new T.Matrix4().makeScale(.001,.001,.001*rankWidth);
  const stackY=impact.y-.001*extraBore(i+21);
  transform.setPosition(impact.x-.462,stackY-.190,impact.z);
  return {impact,stackY,transform,at,headWidth:1-.26*T.MathUtils.smoothstep(i,62,87)};
}

// The section has a straight key. The full keyboard has a common front
// lip but a different reach to each capstan. Solve the balance point
// and rotation together. At full dip the lip falls by 10.16 mm. At
// let-off the spherical capstan bears on the same moving heel plane as
// in linkage.mjs. Use this one rigid motion for each key and all its wood.
export const balanceHeight=.7155;
function balance({impact,stackY}){
  const {cos,sin,tan}=Math;
  // Fixed calibration point of the lever model. keyLevel locates the
  // corresponding dip gauge point on the actual crowned cover.
  const front=.036,rise=.7515-balanceHeight;
  const cx=impact.x-.462+capstan[0]*.001,cy=stackY-.190+(capstan[1]-5.5)*.001;
  const u=(capstan[0]-K[0])*.001,v=(capstan[1]-5.5-K[1])*.001;
  const q=keyLimit*trigger,slope=tan(wippenAngle(trigger));
  let angle=.03,pivot;
  for(let j=0;j<5;j++){
    pivot=front+(.001*dip-rise*(1-cos(angle)))/sin(angle);
    const t=angle*trigger,a=cx-pivot,b=cy-balanceHeight;
    const dx=a*(cos(t)-1)-b*sin(t)-u*(cos(q)-1)+v*sin(q);
    const dy=a*sin(t)+b*(cos(t)-1)-u*sin(q)-v*(cos(q)-1);
    angle-=(dy-slope*dx)/((cx-front)*trigger);
  }
  const local=[462+(pivot-impact.x)*1000,190+(balanceHeight-stackY)*1000];
  return {pivot,angle,local};
}
const motions=Array.from({length:88},(_,i)=>balance(register(i)));
export const keyMotion=i=>motions[i];
export const keyPivots=new Float32Array(motions.flatMap(({pivot,angle})=>[pivot,angle]));

// Keyboard dimensions in millimetres. A crowned straightedge is 1/32"
// high at the middle. Key height is gauged to the underside of the lip.
export const lipThickness=3.5,naturalTop=679+25.4*(2+19/32)+lipThickness;
// A little extra wood under each sharp keeps the wide front-rail felt
// below its neighbouring natural even with both keys fully depressed.
export const naturalBase=naturalTop-26.5,sharpStep=12.7,sharpGuide=-1.1;
export const frontRailTop=706;
const endKey=25.5*1225/52;
export function keyLevel(i,z){
  const rise=(25.4/32)*Math.max(0,1-(1000*z/endKey)**2);
  // Keep both rows level front to back. A paper punching under the
  // balance bearing gives the corresponding rise above the rear cloth.
  const {angle,pivot}=keyMotion(i);
  const shim=rise*(568-1000*pivot)/(568-36);
  // Place the gauge line on the new top so the original rotation still
  // gives precisely 10.16 mm of dip at the centre of the overhang.
  const lip=1000*pivot-dip/Math.sin(angle)+(naturalTop+rise-1000*balanceHeight)*Math.tan(angle/2);
  return {rise,shim,lip};
}
