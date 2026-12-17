// The raised seat for the wound strings turns back around the last fold
// of wool. At the other end it runs into the descending spine rib. The
// two plan curves are estimates from the overhead view, in millimetres.
import * as T from 'three';
import {fieldHeight,hitchBase} from './casting.mjs';
const pt=(x,z)=>new T.Vector2(x,z);
const outer=new T.CubicBezierCurve(pt(1924,-56),pt(2225,-90),pt(2488,-184),pt(2577,-384));
const inner=new T.CubicBezierCurve(pt(1920,-85.4),pt(2133,-125),pt(2410,-216),pt(2470,-415));
const tip=new T.CubicBezierCurve(inner.v0,pt(1900,-81.68),pt(1904,-53.74),outer.v0);
const heel=new T.CubicBezierCurve(outer.v3,pt(2586,-404.22),pt(2476,-434.9),inner.v3);

// Bisect in plan to find the line across the deck through each peg.
// Keep the original elevation and wire slope along that section, even
// on the shallow curve where a constant x allowance left little metal.
function ruling({P:[x,y,z],pin}){
  const peg=pt(x,z).multiplyScalar(1000);
  let lo=0,hi=1;
  for(let i=0;i<28;i++){
    const t=(lo+hi)/2,a=inner.getPoint(t),b=outer.getPoint(t);
    if(peg.clone().sub(a).cross(b.sub(a))>0)lo=t;
    else hi=t;
  }
  const slope=(y-pin[1])/(x-pin[0]);
  return {t:(lo+hi)/2,height:p=>1000*y-4.16+slope*(p.x-peg.x)};
}

// One continuous rolled edge and flared root. Offsets are measured
// normal to the outline, including the return at the free end.
function section(y){
  const field=fieldHeight*1000;
  const edge=new T.CubicBezierCurve(pt(-1.42,y),pt(1.79,y),pt(3.67,y-1.82),pt(3.88,y-5.79));
  return [...edge.getPoints(14).map(p=>p.toArray()),[4.92,field+7.42],[5.12,field+4.56],
    [5.52,field+2.69],[6.31,field+1.37],[7.57,field+.43],
    [8.29,field+.12],[8.79,field+.044],[9.16,field+.011],[10.12,field-.012],
    [10.42,field-.041],[10.69,field-.17],[10.86,field-.52],[10.86,field-1.39],[10.86,hitchBase*1000]];
}

export function bassSeat(cords){
  const ranks=cords.toReversed().map(ruling);
  const first=ranks[0],last=ranks.at(-1);
  for(let i=1;i<=4;i++){
    ranks.unshift({...first,t:first.t*(1-i/4)});
    ranks.push({...last,t:last.t+(1-last.t)*i/4});
  }
  const positions=[],normals=[],indices=[];
  function vertex(p,h,n){
    positions.push(p.x*.001,h*.001,p.y*.001);
    normals.push(...n);
    return positions.length/3-1;
  }
  function rim(path,t,height,reverse=false){
    const p=path.getPoint(t),dir=path.getTangent(t);
    const axis=pt(-dir.y,dir.x).multiplyScalar(reverse?-1:1);
    const y=height(p),row=section(y);
    const slope=i=>pt(row[i+1][0]-row[i][0],row[i+1][1]-row[i][1]).normalize();
    const ids=row.map(([d,h],j)=>{
      const a=j===0?pt(1,0):j===row.length-1?pt(0,-1):slope(j-1).add(slope(j)).normalize();
      return vertex(p.clone().addScaledVector(axis,d),h,[-axis.x*a.y,a.x,-axis.y*a.y]);
    });
    // The underside shares its position with the side but has a flat normal.
    const [d,h]=row.at(-1);
    ids.push(vertex(p.addScaledVector(axis,d),h,[0,-1,0]));
    return ids;
  }
  const front=ranks.map(({t,height})=>rim(outer,t,height));
  const back=ranks.map(({t,height})=>rim(inner,t,height,true));
  const run=(path,n,height)=>Array.from({length:n-1},(_,i)=>rim(path,(i+1)/n,height));
  const turn=run(tip,24,first.height),foot=run(heel,28,last.height);
  const edges=[...front,...foot,...back.toReversed(),...turn];
  const fill=(a,b,c)=>indices.push(a[0],b[0],c[0],c.at(-1),b.at(-1),a.at(-1));
  for(const [i,a] of edges.entries()){
    const b=edges[(i+1)%edges.length];
    for(let j=1;j<a.length-1;j++)indices.push(a[j-1],a[j],b[j],a[j-1],b[j],b[j-1]);
  }
  for(let i=1;i<ranks.length;i++){
    fill(front[i-1],front[i],back[i]);
    fill(front[i-1],back[i],back[i-1]);
  }
  function cap(path,end,height){
    const p=path.v0.clone().lerp(path.v3,.5).lerp(path.getPoint(.5),.5);
    const v=[vertex(p,height(p),[0,1,0]),vertex(p,hitchBase*1000,[0,-1,0])];
    for(const [i,row] of end.entries())fill(v,row,end[(i+1)%end.length]);
  }
  cap(heel,[front.at(-1),...foot,back.at(-1)],last.height);
  cap(tip,[back[0],...turn,front[0]],first.height);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  geo.setIndex(indices);
  return geo;
}
