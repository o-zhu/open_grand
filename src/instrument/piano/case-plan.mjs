// Shared plan of the bending form. Horizontal coordinates are X, Z in metres.
// Positive offsets point inward. The final outside face is 6 mm proud.
import * as T from 'three';

export const caseFace=.7795;
export function contour(start=.61,divisions=20){
  // The nearly straight spine, rolled tail and treble-side reverse curve.
  const path=new T.Path();path.moveTo(start,-.7735);path.lineTo(2.488,-.7735);
  // Plan measurements, squared to the 1.56 m keyboard axis. Tangents
  // remain continuous where the broad tail meets the reverse curve.
  path.bezierCurveTo(2.675,-.7735,2.725,-.656,2.725,-.362);
  path.bezierCurveTo(2.725,-.014,2.666,.124,2.432,.154);
  path.bezierCurveTo(2.25,.177,1.738,.238,1.544,.268);
  path.bezierCurveTo(1.284,.308,1.168,.380,1.048,.568);
  path.bezierCurveTo(.972,.687,.938,.7735,.793,.7735);
  path.lineTo(start,.7735);return path.getPoints(divisions);
}
// A short, even smoothing kernel in arc length blends the curvature of
// adjacent cubics and feathers the two tangencies into the straight sides.
// Keep every sample on the two long flats exactly coplanar.
const dense=contour(0,512);
const distance=[0];
for(let i=1;i<dense.length;i++)distance.push(distance.at(-1)+dense[i].distanceTo(dense[i-1]));
const end=distance.at(-1);
function arc(t) {
  let i=0,j=dense.length-1;
  while(j-i>1){
    const k=(i+j)>>1;
    if(distance[k]<t)i=k;else j=k;
  }
  return dense[i].clone().lerp(dense[j],(t-distance[i])/(distance[j]-distance[i]));
}

function smooth(t) {
  const p=new T.Vector2();
  for(let i=-6;i<=6;i++)p.addScaledVector(arc(t+.004*i),(7-Math.abs(i))/49);
  return p;
}
function sample(t) {
  const p=smooth(t),v=smooth(t+.0001).sub(smooth(t-.0001)).normalize();
  const normal=new T.Vector2(-v.y,v.x);
  return {p,v,normal,t};
}

const startBend=2.46,endBend=end-.765;
const stations=[];
for(let t=startBend;t<endBend-.0002;t+=.005)stations.push(sample(t));
stations.push(sample(endBend));
export function bends() {
  return stations.map(({p,v,normal,t})=>({p:p.clone(),v:v.clone(),normal:normal.clone(),t}));
}
export function offsetRim(d,start=.61) {
  return [new T.Vector2(start,-.7735+d),...stations.map(({p,normal})=>p.clone().addScaledVector(normal,d)),
    new T.Vector2(start,.7735-d)];
}

// Project onto the open rim. This is the lateral distance to the spine,
// tail or bentside, never to an imaginary rail across the front opening.
const edge=offsetRim(0,0);
export function rimClearance(x,z) {
  let best=Infinity,side=1;
  for(let i=1;i<edge.length;i++){
    const a=edge[i-1],b=edge[i],u=b.x-a.x,v=b.y-a.y;
    const X=x-a.x,Z=z-a.y,s=Math.max(0,Math.min(1,(u*X+v*Z)/(u*u+v*v)));
    const d2=(X-s*u)**2+(Z-s*v)**2;
    if(d2<best){best=d2;side=u*Z-v*X;}
  }
  return Math.sign(side)*Math.sqrt(best);
}
