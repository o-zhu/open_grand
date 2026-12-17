import {castEdges} from './casting.mjs';
import {repairTriangulation,repairCaps} from './triangulation.mjs';
// A bevel on the full perimeter of a plate bed is several millimetres
// wide. At a tuning-pin opening the lip is only a few tenths. Keep the
// original edge, retriangulate its top and give the bores their own roll.
import * as T from 'three';
import pins from './pins.json' with {type:'json'};
import { part } from './parts.mjs';
import { course, pinLevel } from './scale.mjs';
import { flushScrew, sinkRadius } from './plate-hardware.mjs';

// Measured from the scale origin. Keep the wound leads aligned with
// the plate. The top of the maple stays below both beds.
export {pinLevel};
const begin=-.389,run=.035;
export const bedStep=Array.from({length:13},(_,i)=>begin+run*i/12);
export const bedBlend=z=>T.MathUtils.smoothstep(z,begin,begin+run);
const rise=pinLevel(true)-pinLevel(false);
function gradient(z){
  const t=T.MathUtils.clamp((z-begin)/run,0,1);
  return 6*t*(1-t)*rise/run;
}
export const lipHeight=bass=>pinLevel(bass)+(bass?.015:.013);
export const blockTop=.8255;

// Estimated centres from the overhead view, grouped by rank. Move individual
// countersinks off the registered pin bores, especially by the bass break.
// Coordinates in mm, slot azimuth in degrees.
const bassRank=[[369,-426,-38],[268,-551,67],[311,-639,-7]];
const outerRank=[
  [287,-189,73],[286,-117,-26],[319,-69,18],[294,-22,-38],[322,20,75],
  [295,51,41],[322,102,-79],[324,182,-23],[349,242,47],[355,318,-61],
  [341,383,82],[351,454,-41],[369,543,26],[379,621,49]
];
// Place treble sockets in the gaps between successive staggered pins,
// on the player side of the sloping feet under the six cloth ramps.
const innerRank=[
  [366,-242,-17],[394,-186,44],[416,-130,-57],[428,-83,14],[432,-25,-24],
  [440,12,9],[447,61,56],[451,106,-39],[443.75,165.5,88],[456,219.5,5],
  [453.5,251.75,-67],[463.75,302.5,51],[457,365.5,-15],[466.5,456.5,-8],[467,514,42],
  [472.75,570.5,-72],[475.5,658.25,16]
];

const divisions=20, radius=.00488, inside=.00449, floor=-.00394;
export {radius as pinMouth};
const circle=n=>Array.from({length:n},(_,i)=>{
  const a=2*Math.PI*i/n;
  return [Math.sin(a),Math.cos(a)];
});
const ring=circle(divisions),rim=circle(32);

// Model only the visible recess. Its shadowed base steps into the shank.
// The actual pin continues through the plate into the wrestplank below.
export const relief=new T.LatheGeometry([
  [inside,-.000312],[inside,-.00368],[inside-.00021,floor],[.00311,floor]
].map(p=>new T.Vector2(...p)),divisions);

// Round the plan at the ends of the pin fields before rolling their
// upper and lower edges. A return must have room for the 2 mm offset.
// Keep the stations at the rising span shared with both drilled flats.
function roundCorners(path){
  const out=[];
  for(const [i,p] of path.entries()){
    if(!i||i===path.length-1){out.push(p);continue;}
    const a=p.clone().sub(path[i-1]),b=path[i+1].clone().sub(p);
    const length=Math.min(a.length(),b.length());
    a.normalize();b.normalize();
    const turn=Math.atan2(a.cross(b),a.dot(b));
    if(Math.abs(turn)<.56){out.push(p);continue;}
    const f=Math.tan(.5*Math.abs(turn));
    const r=Math.min(.0034,.45*length/f),side=Math.sign(turn);
    if(r<(turn<0 ? .0025 : .00024)){out.push(p);continue;}
    const offset=new T.Vector2(a.y,-a.x).multiplyScalar(r*side);
    const center=p.clone().addScaledVector(a,-r*f).sub(offset);
    // Avoid ears shorter than 0.14 mm around the smallest nose.
    const n=Math.max(2,Math.ceil(Math.abs(turn)*Math.min(6,r/.00017)));
    for(let j=0;j<=n;j++)out.push(center.clone().add(offset.clone().rotateAround(new T.Vector2(),turn*j/n)));
  }
  return out;
}

// A single casting, with the 3 mm step eased out under the bass web.
// A second full plate underneath the bass would obstruct the bottoms
// of the bores. Keep one sole, two drilled flats and one continuous roll.
export function pinBeds(g,m,treble){
  const at=(x,z)=>new T.Vector2(x,z);
  const front=.2432,fillet=.002,top=pinLevel(false);
  // Turn into the outer rail at A0. At the other end ease the
  // projection behind the agraffes back into the tenor shoulder.
  const edge=x=>x<=.415?x:x>=.439?.427:x-(x-.415)**2/.048;
  const bass=[at(front,-.7047),at(.413,-.7047),at(.412,-.695),at(.409,-.69),at(.403,-.685),at(.394,-.68)];
  for(let j=0;j<20;j++){
    const {x,z}=course(j);
    bass.push(at(edge(x+.023),z+.009));
  }
  const left=bedStep.map(z=>at(front,z)),right=bedStep.map(z=>at(.427-.017*bedBlend(z),z));
  // The outer contour follows the entire front edge back to A0.
  const low=roundCorners([left[0],...bass,right[0]]);
  const high=roundCorners([right.at(-1),...treble,left.at(-1)]);
  const outline=[...low,...right.slice(1,-1),...high,...left.slice(1,-1).reverse()];
  const e=new T.ExtrudeGeometry(new T.Shape(outline),{
    depth:top-blockTop-2*fillet,bevelThickness:fillet,bevelSize:fillet,bevelSegments:5,steps:1
  });
  repairCaps(e).rotateX(Math.PI/2);
  // Keep one continuous highlight around the upper and lower rolls,
  // including the tangent against the two separately drilled flats.
  castEdges(e);
  const {position:p,normal:n}=e.attributes;
  const xyz=[],norm=[],idx=[];
  const normal=new T.Vector3();
  for(let i=0;i<p.count;i+=3){
    if(Math.min(p.getY(i),p.getY(i+1),p.getY(i+2))>fillet-.000001)continue;
    for(let k=i;k<i+3;k++){
      // Lift the upper roll, retaining the planar underside against
      // the maple. Correct its normals for the slope across the step.
      const z=p.getZ(k),h=p.getY(k),upper=h>-.000001;
      normal.fromBufferAttribute(n,k);
      if(upper)normal.z+=gradient(z)*normal.y;
      idx.push(xyz.length/3);
      xyz.push(p.getX(k),h-fillet+(upper?rise*(1-bedBlend(z)):0),z);
      norm.push(...normal.normalize());
    }
  }
  e.dispose();
  for(const [i,z] of bedStep.entries()){
    const a=xyz.length/3;
    for(const point of [left[i],right[i]]){
      xyz.push(point.x,rise*(1-bedBlend(z)),z);
      norm.push(...normal.set(0,1,gradient(z)).normalize());
    }
    if(i)idx.push(a-2,a,a+1,a-2,a+1,a-1);
  }
  const sole=new T.BufferGeometry();
  sole.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  sole.setAttribute('normal',new T.Float32BufferAttribute(norm,3));
  sole.setIndex(idx);
  part(g,sole,m,0,top,0).name='Wrestplank casting';
  drill(g,m,low,true);
  drill(g,m,high,false);
}

function drill(g,m,outline,bass){
  const top=pinLevel(bass),xyz=[],norm=[],idx=[];
  const stations=[];
  for(const [i,row] of pins.entries()){
    if((i<20)!==bass)continue;
    for(let j=0;j<row.length;j+=2)stations.push([row[j]*.001,row[j+1]*.001]);
  }
  const holes=stations.map(([x,z])=>ring.map(([u,v])=>new T.Vector2(x+radius*u,z+radius*v)));
  const screws=(bass?bassRank:[...outerRank,...innerRank])
    .map(([x,z,angle])=>[x*.001,z*.001,angle]);
  for(const [x,z] of screws)
    holes.push(rim.map(([u,v])=>new T.Vector2(x+sinkRadius*u,z+sinkRadius*v)));
  const border=outline.map(p=>p.clone());
  const faces=T.ShapeUtils.triangulateShape(border,holes);
  let covered=0;
  const points=[...border,...holes.flat()];
  repairTriangulation(points.map(q=>new T.Vector2(Math.fround(q.x),Math.fround(q.y))),faces);
  for(const q of points){
    xyz.push(q.x,0,q.y);
    norm.push(0,1,0);
  }
  for(const [i,j,k] of faces){
    const a=points[i],b=points[j],c=points[k];
    covered+=Math.abs((b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x))*.5;
    idx.push(i,k,j);
  }
  const area=path=>Math.abs(T.ShapeUtils.area(path));
  const target=area(border)-holes.reduce((sum,h)=>sum+area(h),0);
  if(Math.abs(covered-target)>1e-9)throw Error('Pin openings cross the edge of the plate');
  for(const [i,[x,z]] of stations.entries()){
    const start=border.length+divisions*i;
    const lip=xyz.length/3;
    for(const [u,v] of ring){
      xyz.push(x+inside*u,-.000312,z+inside*v);
      norm.push(-u*.942,.3356,-v*.942);
    }
    for(let j=0;j<divisions;j++){
      const k=(j+1)%divisions;
      idx.push(start+j,start+k,lip+k,start+j,lip+k,lip+j);
    }
  }
  // The socket starts at 8.025 mm, exactly between packing samples.
  // Its turned vertices are float32 offsets from the screw centre.
  // Use that same order of operations before storing absolute points.
  const mouth=(centre,d)=>Math.round((centre+Math.fround(d))*1e5)*1e-5;
  for(const [i,[x,z,angle]] of screws.entries()){
    let outer=border.length+divisions*stations.length+i*rim.length;
    for(const [r,h,tilt] of [[.00824,-.00011,.825],[.008025,-.000491,.181]]){
      const inner=xyz.length/3;
      for(const [j,[u,v]] of rim.entries()){
        const k=(j+1)%rim.length;
        if(r===.008025)xyz.push(mouth(x,r*u),h,mouth(z,r*v));
        else xyz.push(x+r*u,h,z+r*v);
        const run=Math.sqrt(1-tilt*tilt);
        norm.push(-u*run,tilt,-v*run);
        idx.push(outer+j,outer+k,inner+k,outer+j,inner+k,inner+j);
      }
      outer=inner;
    }
    flushScrew(g,x,top,z,angle);
  }
  const geom=new T.BufferGeometry();
  geom.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geom.setAttribute('normal',new T.Float32BufferAttribute(norm,3));
  geom.setIndex(idx);
  const o=part(g,geom,m,0,top,0);
  o.userData.recesses=stations.length;
  o.userData.sockets=screws.length;
  o.name=bass?'Raised bass bed':'Main pin bed';
  return o;
}
