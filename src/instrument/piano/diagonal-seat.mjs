// The end of the removable diagonal is screwed to a high ledge. Just
// behind it, on the lower part of the same casting, the bell tie comes
// through a hex nut. Both sit on the string side of the treble bar.
import * as T from 'three';
import {bellBore} from './plate-bores.mjs';
import {part} from './parts.mjs';
import {bolt,flushScrew,turned} from './plate-hardware.mjs';
import {sweepGeometry,rolledStock} from './web.mjs';
import {mat} from '../materials.mjs';

const {x,z}=bellBore;
const pad=.8498,step=.8756;
const centre=x-.034;
const nickel=mat('tuning',0xc2b8a3);

// Transverse slices. The top field blends into the first wall of the
// treble bar, then drops to the seat for the nut. Both steps share a
// foot flared against the plate. Distances from the bell axis in mm.
function shoulder(){
  const rows=[
    [-48.6,-3.2,14,10],[-48.2,-4.8,14.8,18],[-47.1,-7.6,16.3,22],
    [-45.6,-10.3,17.9,24.5],[-43.5,-12.4,18.8,25.46],[-41.1,-13.45,19.6,25.8],
    [-37,-14.1,20,25.8],[-33,-14.26,20,25.8],[-28,-14.5,20,25.8],
    [-24.9,-14.7,20,25.79],[-22.6,-14.8,20,25.47],[-21.3,-14.9,20,24.8],
    [-20.3,-15,20,23.7],[-19.6,-15.1,20,21.8],[-18.3,-15.3,20,6.6],
    [-17.7,-15.4,20,3.6],[-16.7,-15.55,20,1.7],[-15,-15.66,20,.56],
    [-12.6,-15.78,20,.08],[-10.7,-15.9,20,0],[-6,-16,20,0],[0,-16.1,20,0],
    [4.5,-15.7,20,0],[8.2,-14.45,19.9,0],[11,-12.5,19.65,0],[13.44,-9.88,19.1,0],
    [15.28,-6.83,18.25,-.29],[16.56,-3.3,17.5,-1.14],[17.22,-.4,16.34,-2.9],
    [17.38,2.2,15.75,-4.9]
  ].map(([u,lo,hi,h])=>{
    const flank=(a,s)=>{
      const at=(d,v)=>new T.Vector3(u,v,a+d*s).multiplyScalar(.001);
      return [at(-3.45,-19.4),at(-4.32,-18.55),at(-4.35,-17.72),
        at(-3.84,-17.38),at(-2.14,-16.9),at(-.98,-16.14),
        at(-.22,-14.78),at(.07,-12.8),at(.5,h-4.15),at(.68,h-2.49),
        at(1.23,h-1.32),at(2.1,h-.51),at(3.34,h-.10),at(4.68,h)];
    };
    const a=flank(lo,1),b=flank(hi,-1);
    return [...a,...b.reverse(),a[0]];
  });
  return rolledStock(rows,.00034,{height:.18,fan:false});
}

// One outline runs up both sides of the strut and around the two eyes.
// The bevel follows that same path, so the edge stays unbroken even as
// the web dives to meet the lower screw. Stations in mm from the pivot:
// distance, half width, top and underside in the plate coordinate system.
function diagonalArm(u,v){
  const dx=centre-u,dz=z-v,L=1000*Math.hypot(dx,dz);
  const sections=[
    [0,11.75,932.4,921.7],[11,11.75,932.4,921.7],[23,11.65,932.36,920.9],
    [56,11.16,931.93,916],[157,10.45,929,904],[291,10.13,925,896],
    [507,10.16,917,883],[L-100,10.28,913.2,879],[L-73,10.42,911.7,878],
    [L-58,10.52,910.3,877.5],[L-48,10.61,907.4,877.1],
    [L-32,10.78,895.4,876.5],[L-25,10.86,891.3,876.33],
    [L-19,10.91,889.65,876.22],[L-12,10.94,889.2,876.2],[L,10.94,889.2,876.2]
  ];
  const spline=new T.CubicInterpolant(sections.map(q=>q[0]),sections.flatMap(q=>q.slice(1)),3);
  const line=[sections[0]];
  for(let i=1;i<sections.length;i++){
    const start=sections[i-1][0],span=sections[i][0]-start;
    const steps=Math.max(4,Math.ceil(span/22));
    for(let j=1;j<=steps;j++){
      const t=start+span*j/steps;
      line.push([t,...spline.evaluate(t)]);
    }
  }
  const bevel=1.65;
  function side([s,w,h,b],angle){
    const at=(r,y)=>new T.Vector3(s+r*Math.cos(angle),y,r*Math.sin(angle)).multiplyScalar(.001);
    const arc=(y,d)=>Array.from({length:7},(_,i)=>{
      const a=Math.PI*i/12;
      return at(w-bevel+bevel*Math.sin(a),y+d*bevel*(1-Math.cos(a)));
    });
    return [at(w-bevel-.7,b),...arc(b,1),...arc(h,-1).reverse(),at(w-bevel-.7,h)];
  }
  const q=Math.PI/2,n=24,k=line.length-1;
  const turn=(end,angle)=>Array.from({length:n-1},(_,i)=>side(end,angle+Math.PI*(i+1)/n));
  const rim=[...line.map(r=>side(r,-q)),...turn(line.at(-1),-q),
    ...line.toReversed().map(r=>side(r,q)),...turn(line[0],q)];
  // Share the sweep's perimeter with both broad faces. Close each
  // semicircle on its own level, joining opposite stations in between.
  const geo=sweepGeometry([...rim,rim[0]]),indices=Array.from(geo.index.array);
  const stride=rim[0].length,last=2*k+n;
  const normal=geo.attributes.normal,a=new T.Vector3(),b=new T.Vector3();
  for(let j=0;j<stride;j++){
    const end=j+rim.length*stride;
    a.fromBufferAttribute(normal,j).add(b.fromBufferAttribute(normal,end)).normalize();
    normal.setXYZ(j,...a);normal.setXYZ(end,...a);
  }
  function face(a,b,c){
    const i=a*stride,j=b*stride,k=c*stride,h=stride-1;
    indices.push(i,j,k,i+h,k+h,j+h);
  }
  for(let i=0;i<k;i++){
    face(i,i+1,last-i);
    face(last-i,i+1,last-i-1);
  }
  for(const end of [k,last])for(let i=1;i<n;i++)face(end,end+i,end+i+1);
  geo.setIndex(indices);
  return geo.rotateY(-Math.atan2(dz,dx)).translate(u,0,v);
}

// A thin circular seat under each eye and a short bright shank above.
// The thread is concealed. Leave the screwdriver slot open to its floor.
function pivot(g,gold,a,b,base,h,name,angle,scale,rise){
  const foot=turned([[0,-.31],[8.83,-.31],[9.13,-.12],[9.22,.29],
    [9.17,.81],[8.92,1.19],[0,1.19]],40);
  part(g,foot,gold,a,base,b).name=name;
  const neck=turned([[0,-.26],[5.84,-.26],[6.15,.01],[6.32,.26],
    [6.38,.53],[6.38,rise-.65],[6.23,rise-.39],[6.01,rise-.28],
    [7.52*scale,rise-.35],[7.52*scale,rise-2.06*scale],[0,rise-2.06*scale]],40);
  part(g,neck,nickel,a,h,b).name='Pivot shank';
  flushScrew(g,a,h+.001*rise,b,angle,scale);
}

export function diagonalSeat(g,gold,u,v){
  part(g,shoulder(),gold,x,pad,z).name='Web boss';
  part(g,diagonalArm(u,v),gold).name='Diagonal rib';
  pivot(g,gold,u,v,.92116,.9324,'Diagonal eye',31,.758,2.38);
  pivot(g,gold,centre,z,step,.8892,'Diagonal shoe',68,.782,3.52);

  const size=1.09;
  bolt(g,x,pad,z,19,size);
  // Short bright neck, two shoulders and a centre drilling. Flare the
  // lower collar over the top face, leaving the six flats accessible.
  const crown=turned([[0,-.23],[6.36,-.23],[6.61,.1],[6.63,1.13],
    [6.34,1.55],[5.86,1.83],[5.71,2.35],[5.71,6.09],[6.14,6.77],
    [7.96,7.53],[8.49,7.98],[8.65,8.55],[8.66,9.27],[8.32,9.87],
    [7.58,10.16],[7.17,10.29],[6.94,10.92],[6.58,11.24],[2.72,11.24],
    [2.09,10.72],[1.76,10.01],[1.76,7.91],[0,7.25]],44);
  part(g,crown,nickel,x,pad+.0086*size,z).name='Bell nut crown';
}
