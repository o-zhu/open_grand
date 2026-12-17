// Six cast stands under the separate polished treble bars. Keep the
// crown and cloth bed on their working curves. Round the shoulder by
// cutting inside the available metal, then turn onto each end face.
import {Vector3,QuadraticBezierCurve3} from 'three';
import {stockGeometry} from './web.mjs';
import {part} from './parts.mjs';

const towards=(a,b,length)=>a.clone().addScaledVector(b.clone().sub(a).normalize(),length);
const mix=(a,b,t)=>a.clone().lerp(b,t);
function section(top){
  const n=top.length/2;
  const rim=[...top.slice(0,n+1),top.at(-1)].map(p=>new Vector3(...p));
  const cuts=new Map([[0,.00108],[n-1,.00073],[n,.00032],[n+1,.00032]]);
  const ring=[];
  for(const [i,p] of rim.entries()){
    if(!cuts.has(i)){ring.push(p);continue;}
    const a=towards(p,rim.at(i-1),cuts.get(i));
    const b=towards(p,rim[(i+1)%rim.length],cuts.get(i));
    ring.push(...new QuadraticBezierCurve3(a,p,b).getPoints(i===0?6:i===n-1?3:4));
  }
  return [...ring,ring[0]];
}

function endRings(a,b){
  // A small overhang leaves the turned end of the bar complete.
  const span=a[0].distanceTo(b[0]);
  const middle=a.reduce((q,p)=>q.add(p),new Vector3()).divideScalar(a.length);
  return Array.from({length:6},(_,j)=>{
    const angle=j*Math.PI/10;
    const t=(.00035+.0009*(1-Math.cos(angle)))/span;
    return a.map((p,i)=>{
      const q=mix(p,b[i],t),d=middle.clone().sub(p);
      d.z=0;
      return q.addScaledVector(d,.084*(1-Math.sin(angle)));
    });
  });
}

export function bearingSeat(group,metal,stock,name){
  const sections=stock.map(section);
  const rows=[...endRings(sections[0],sections[1]),...sections.slice(1,-1),
    ...endRings(sections.at(-1),sections.at(-2)).reverse()];
  part(group,stockGeometry(rows),metal).name='Counterbearing seat '+name;
}
