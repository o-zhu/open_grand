// Rear iron under F2 to C♯5. Both the plan of the drilled bed and
// the slightly higher bearing for the agraffes follow this one cut.
// Coordinates measured from an overhead view and fitted to the guide
// centres of this scale. The section and hidden radii are estimates.
import * as T from 'three';
import {course} from './scale.mjs';
import {rolledStock} from './web.mjs';
import {part} from './parts.mjs';

const mm=([x,z])=>new T.Vector2(x,z);
// Start just inside the bass web. Swing forward around the first guides,
// then back under the narrow foot between G3 and G♯3. Leave light
// between the final guides and the crossbar up to the first capo.
function contour(){
  const path=[mm([459,-330.2])];
  const to=(a,b,c,n)=>{
    const span=new T.CubicBezierCurve(path.at(-1),mm(a),mm(b),mm(c));
    for(let j=1;j<=n;j++)path.push(span.getPoint(j/n));
  };
  to([451,-324],[435,-319],[435,-292],18);
  to([435,-240],[472.5,-192],[492,-149],26);
  to([498,-135.77],[501.5,-117],[505.6,-94],12);
  to([518.4,-22.2],[539.3,36],[539.3,117],25);
  to([539.3,125],[539.3,131],[541.9,135.8],8);
  return path;
}
const cut=contour();

export function tenorOutline(){
  // Bury the casting's outer bevel below the overhanging guide rail.
  // Keep the transition to the capo bed inside the first short rib.
  const corners=[[411,-347],[414,-342],[420,-338],[430,-335],
    [444,-333],[452,-331.6]];
  const curve=cut.map(p=>[p.x-4,p.y]);
  return [...corners,...curve,[535.8,138],[529,143],[523.9,147]]
    .map(([x,z])=>new T.Vector2(x*.001,z*.001));
}

export function tenorLand(g,iron){
  const start=course(20),end=course(52);
  const rows=cut.map(({x,y:z})=>{
    const k=20+32*T.MathUtils.clamp((z*.001-start.z)/(end.z-start.z),0,1);
    const i=Math.min(51,Math.floor(k));
    const u=T.MathUtils.lerp(course(i).x,course(i+1).x,k-i)*1000-19.6;
    const h=start.y*1000-8.34;
    const p=(a,b)=>new T.Vector3(a*.001,(h+b)*.001,z*.001);
    return [p(u+.97,-7.35),p(x-2.54,-7.35),p(x-1.29,-7.18),
      p(x-.56,-6.73),p(x-.11,-6.02),p(x,-5.07),p(x,-2.04),
      p(x-.08,-1.31),p(x-.44,-.59),p(x-1.02,-.17),p(x-1.93,-.02),
      p(x-3.49,0),p(u+2.4,0),p(u+1.21,-.05),p(u+.55,-.28),
      p(u+.14,-.81),p(u,-1.51),p(u,-6.46),p(u+.17,-7.15),p(u+.97,-7.35)];
  });
  const rail=part(g,rolledStock(rows,.00096),iron);
  rail.name='Agraffe rail 21';
  return rail;
}
