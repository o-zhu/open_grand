// A fitted panel and its winding edge. Points in this module are X, Z
// pairs in world metres. The trim is an estimate from workshop images,
// constrained by the wire guide and the toe of the long bridge.
import {Vector2,MathUtils as M} from 'three';
import {offsetRim} from './case-plan.mjs';
import {glue} from './belly-datum.mjs';
export {glue};
const margin=.0675,half=.7735-margin;
const straight=z=>.705-.066*(z+half);

// The belly edge is a single cut with a tangent run into the short
// treble return. Keep the cheeks of the high hammers free to rise.
export function boardFront(z) {
  if(z<.382)return straight(z);
  const t=M.clamp((z-.382)/.272,0,1);
  return M.lerp(straight(.382),.565,t*t*(3-2*t))-.066*.272*t*(1-t)**2;
}

function profile() {
  const p=[],plan=offsetRim(margin);
  const r=.012;
  const add=(x,z)=>p.push(new Vector2(x,z));
  function corner(side){
    const z=side*(half-r),x=boardFront(z);
    for(let i=0;i<=10;i++){
      const t=side===1?i/10:1-i/10;
      const a=boardFront(side*half);
      add(a+(x-a)*t*t+r*(1-t)**2,side*(half-r*t*t));
    }
  }
  // Trace the spine first, with a lightly eased end to each long cut.
  add(boardFront(-half)+r,-half);
  for(let j=1;j<=106;j++)add(M.lerp(p[0].x,plan[1].x,j/107),-half);
  p.push(...plan.slice(1,-1));
  for(let j=1;j<=10;j++)add(M.lerp(plan.at(-2).x,boardFront(half)+r,j/11),half);
  corner(1);
  for(let i=1;i<122;i++){
    const z=(half-r)*(1-i/61);add(boardFront(z),z);
  }
  corner(-1);
  p.pop();
  return p;
}

export const perimeter=profile();
// Closest edge on the actual cutting path, independent of any plate holes.
const segments=perimeter.map((a,i)=>{
  const b=perimeter[(i+1)%perimeter.length],u=b.x-a.x,v=b.y-a.y;
  return {x:a.x,z:a.y,u,v,inv:1/(u*u+v*v)};
});
export function edgeDistance(x,z){
  let d=Infinity;
  for(const e of segments){
    const X=x-e.x,Z=z-e.z;
    const s=Math.min(1,Math.max(0,(X*e.u+Z*e.v)*e.inv));
    const d2=(X-s*e.u)**2+(Z-s*e.v)**2;
    if(d2<d)d=d2;
  }
  return Math.sqrt(d);
}
export function inPanel(x,z){
  let inside=false;
  for(const e of segments)if((e.z>z)!==(e.z+e.v>z)&&x<e.x+e.u*(z-e.z)/e.v)inside=!inside;
  return inside;
}
// Nominal loaded crown. The lower surface has a small rise between
// the supports, with flat seats for the belly rail and treble bell.
// Thickness follows the quarter sine of the structural plate solve.
export function crown(x,z,d=edgeDistance(x,z)){
  return .001*M.smootherstep(x,1.076,1.515)*M.smootherstep(d,.078,.427);
}
export function boardTop(x,z) {
  const d=edgeDistance(x,z);
  return glue+crown(x,z,d)+.006+.003*Math.sin(Math.min(d/.37,1)*Math.PI*.5);
}
