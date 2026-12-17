// Transverse sections of the decoded casting in local mm. These are
// fixed points on the unfilleted junctions, the wall's outward normal,
// then the bed normal where it departs from vertical. No lookups by
// fillet ID. Both the silhouette and the normal field have to turn.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Box3,Ray,Triangle,Vector3} from 'three';
import {unpack} from '../src/instrument/model.mjs';
import {clearSurfaces} from './clear-surfaces.mjs';
import {plateLift} from '../src/instrument/piano/plate-bores.mjs';
const sections=[
  // Tail vault #1 – Spine rib #2
  [2259.23,875.6,-458.64,0.116,0.114,-0.987],
  [2331.55,875.6,-450.2,0.115,0.057,-0.992],
  [2405.2,875.6,-441.99,0.107,0.053,-0.993],
  [2478.11,875.6,-433.55,0.129,0.052,-0.99],
  [2549.82,875.6,-419.01,0.4,0.04,-0.915],
  // Tail vault #1 – Bass rib #2
  [2327.89,875.6,-577.58,0.247,0.045,0.968],
  [2383.85,875.6,-592.62,0.278,0.043,0.959],
  [2439.86,875.6,-610.98,0.406,0.039,0.913],
  [2493.57,875.6,-634.67,0.369,0.032,0.929],
  // Spine rib #2 – Hitch bed 21 #1
  [2488.21,867.39,-415.32,-0.114,0.175,0.978],
  [2528.4,867.03,-409.12,-0.26,0.05,0.964],
  [2564.55,866.72,-391.7,-0.51,0.042,0.859],
  // Plate base #1 – Tenor rib #1
  [1723.79,831.9,-64.31,0.241,0.18,-0.954],
  [1826.43,831.9,-27.91,0.512,0.055,-0.857],
  [1893.37,831.9,31.6,-0.608,0.032,0.793],
  [1948.73,831.9,63.16,0.648,0.032,-0.761],
  // Plate base #1 – Treble rib #1
  [1096.87,831.9,146,0.044,0.183,-0.982],
  [1160.88,831.9,166.55,-0.113,0.117,0.987],
  [1224.68,831.9,176.72,-0.211,0.065,0.975],
  [1286.09,831.9,197.29,-0.407,0.064,0.911],
  // Plate base #1 – High rib #1
  [868.07,831.9,433.84,-0.296,0.167,0.94],
  [903.94,831.9,449.3,-0.467,0.182,0.865],
  [947.2,831.9,482.16,-0.566,0.160,0.806],
  // Main pin bed #1 – Short rib #2
  [302.42,832,133.87,0.013,0.155,-0.988],
  [371.49,832,145.86,0.001,0.142,0.99],
  [451.48,832,145.8,0.002,0.14,0.99],
  // Main pin bed #1 – Short rib #3
  [303.6,832,422.11,0.013,0.154,0.988],
  [375.51,832,409.61,-0.024,0.142,-0.99],
  [449.63,832,419.79,0.003,0.14,0.99],
  // Plate base #1 – Hitch bed 45 #1
  [1028.94,831.9,47.53,-0.587,0.079,-0.806],
  [1372.47,831.9,-136.37,-0.437,0.063,-0.897],
  [1997.77,831.9,-379.34,-0.301,0.004,-0.954],
  // Plate base #1 – Hitch bed 74 #1
  [874.38,831.9,179.39,-0.846,0.061,-0.53],
  [795.86,831.9,278.68,-0.78,0.066,-0.622],
  [740.77,831.9,391.31,-0.837,0.098,-0.538],
  // Plate base #1 – Hitch bed 92 #1
  [720.64,831.9,466,-0.853,0.123,-0.508],
  [672.78,831.9,538.01,-0.835,0.085,-0.544],
  [647.77,829.73,633.21,-0.971,-0.062,-0.233,-0.165,0.986,0],
  // Main pin bed #1 – Counterbearing seat 54 #1
  [476.16,832,171.81,0.96,0.158,-0.23],
  [469.87,832,226.75,-0.972,0,0.235],
  // Raised bass bed #1 – Front bearing 1 #1
  [336.98,835,-684.4,0.153,0,-0.988],
  [342.83,835,-683.5,0.153,0,-0.988],
];
// The flange turns obliquely into the web. Keep both original face
// normals here so a 60° sweep and a 125° sweep have distinct limits.
const returns=[
  // Tail end wall #1 – Bass rib #2
  [2527.19,837.17,-647.61,0.402,0.007,0.916,0.488,0.217,-0.846],
  // Tail end wall #1 – Spine rib #2
  [2598.31,842.71,-392.72,0.511,0.006,-0.86,0.999,0.035,0.024],
  // Rolled aperture #5 – Tenor rib #1
  [1799.55,834.24,-24.56,-0.373,0.038,0.927,0.176,0.887,-0.426],
  // Rolled plate flange #1 – Bass rib #2
  [2531.85,842.98,-670.53,-0.397,0.01,-0.918,-0.48,0.09,0.873],
  // Rolled plate flange #1 – Spine rib #2
  [2625.73,836.31,-375.79,0.548,0.014,-0.837,-0.928,0.374,0.008],
  // Rolled plate flange #1 – Tenor rib #1
  [1989.53,842.11,106.58,-0.121,0.09,-0.989,-0.109,0.99,-0.094],
  // Rolled plate flange #1 – Treble rib #1
  [1331.52,846.13,212.75,-0.306,0.249,-0.919,0.007,1.0,0.003],
  // Rolled plate flange #1 – High rib #1
  [972.81,842.66,497.67,-0.615,0.014,0.789,-0.832,0.09,-0.548],
  // Rolled plate flange #1 – Short rib #4
  [402.73,843.7,693.23,-0.0,0.019,1.0],
  // Rolled plate flange #1 – Treble return rib #1
  [539.69,843.88,694.77,-0.071,0.078,0.994,-0.011,1.0,-0.001],
  // Rolled plate flange #1 – Hitch bed 92 #1
  [674.13,835.27,690.98,-0.039,0.205,-0.978,0.033,0.999,0.0],
  // Raised bass bed #1 – Short rib #1
  [320.16,835.0,-693.04,0.029,0.234,0.972],
  // Web boss #1 – Short rib #1
  [270.44,841.4,-688.76,0.543,0.027,0.84,0.994,0.062,-0.087],
  // Web boss #2 – Short rib #2
  [273.42,832.45,146.59,0.04,0.08,0.996,0.168,0.983,0.078],
  // Web boss #3 – Short rib #3
  [273.42,832.45,422.59,0.04,0.08,0.996,0.168,0.983,0.078],
  // Web boss #4 – Short rib #4
  [269.29,836.26,681.45,0.065,0.03,-0.997,0.89,0.191,-0.415],
  // Treble rib #1 – Web boss #7
  [1035.04,854.68,143.07,0.095,0.008,-0.995,0.981,0.196,-0.0],
  // Bass web #1 – Wrestplank return #1
  [251.41,838.21,-359.36,0.992,0.123,0.011,0.165,0.986,0.0],
  // Bass web #1 – Web boss #5
  [268.29,837.71,-419.0,0.081,0.377,0.923,-0.059,0.981,0.184],
  // Bass web #1 – Web boss #6
  [279.04,842.2,-332.32,0.906,0.028,-0.422,-0.011,0.098,-0.995],
  // Main pin bed #1 – Counterbearing seat 78 #1
  [482.31,832.0,550.21,-0.992,0.0,0.127],
  // Main pin bed #1 – Counterbearing seat 84 #1
  [484.36,832.0,632.68,-0.991,0.0,0.134],
  // Front bearing 21 #1 – Agraffe rail 21 #1
  [477.26,833.66,-105.17,0.934,0.0,-0.357],
];
const saved=globalThis.fetch;
let pack;
try{
  globalThis.fetch=async path=>new Response(readFileSync(new URL('../assets/'+path,import.meta.url)));
  pack=await unpack(()=>{});
}finally{globalThis.fetch=saved}
clearSurfaces(pack);
const profiles=sections.concat(returns).map(([x,y,z,a,b,c,u=0,v=1,w=0],i)=>{
  const centre=new Vector3(x,y+1000*plateLift,z);
  const wall=new Vector3(a,b,c).normalize(),bed=new Vector3(u,v,w).normalize();
  const outward=wall.clone().add(bed).normalize(),across=wall.clone().sub(bed).normalize();
  // Main beds use the original right-angle bounds. The added
  // returns instead follow their dihedral on the original surface.
  const sweep=i<sections.length?90:wall.angleTo(bed)*180/Math.PI;
  return {centre,outward,across,sweep,box:new Box3().expandByPoint(centre).expandByScalar(15),faces:[]};
});
// Scan the side of the bell support and the narrow treble return.
// A corner buried inside a neighbouring casting can project a dark
// wedge across an otherwise smooth, illuminated face.
const strips=[
  ...[132,134,136].map(z=>[1004.5,893.5,z,-1,0,0,45]),
  ...[551.4,552.8,553.3,555.2].map(x=>[x,864.8,686.5,0,0,-1,9])
].map(([x,y,z,a,b,c,half])=>{
  const centre=new Vector3(x,y,z);
  return {centre,half,outward:new Vector3(a,b,c),across:new Vector3(0,1,0),
    box:new Box3().expandByPoint(centre).expandByScalar(13),faces:[]};
});
const checks=profiles.concat(strips);
// Cull the packed batches to small boxes at the stations. Do this after
// quantization and triangle reordering, just as they reach the viewer.
const iron=new Set([15,63,65,72,80]);
for(const name of ['wrest-left','wrest-right','cast','bridge','tail']){
  const {attributes:{position,normal,tags},index}=pack.geometries[name];
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),bounds=new Box3();
  const get=(v,i)=>v.fromBufferAttribute(position,index.getX(i)).multiplyScalar(1000);
  const n=i=>new Vector3().fromBufferAttribute(normal,index.getX(i));
  for(let i=0;i<index.count;i+=3){
    if(!iron.has(tags.getY(index.getX(i))))continue;
    get(a,i);get(b,i+1);get(c,i+2);
    bounds.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(c);
    for(const {box,faces} of checks){
      if(!box.intersectsBox(bounds))continue;
      const t=new Triangle(a.clone(),b.clone(),c.clone());
      if(box.intersectsTriangle(t))faces.push({t,normals:[n(i),n(i+1),n(i+2)],
        light:new Vector3(tags.getZ(index.getX(i)),tags.getZ(index.getX(i+1)),tags.getZ(index.getX(i+2)))});
    }
  }
}
function sample({centre,outward,across,faces},offset){
  const origin=centre.clone().addScaledVector(across,offset).addScaledVector(outward,12);
  const ray=new Ray(origin,outward.clone().negate()),p=new Vector3();
  let closest=Infinity,normal,ambient;
  for(const {t,normals,light} of faces){
    if(!ray.intersectTriangle(t.a,t.b,t.c,true,p))continue;
    const d=p.distanceTo(origin);
    if(d>22||d>=closest)continue;
    closest=d;
    ambient=t.getBarycoord(p,new Vector3()).dot(light);
    normal=t.getInterpolation(p,...normals,new Vector3()).normalize();
  }
  assert.ok(normal,'No surface at '+centre.toArray());
  return {h:12-closest,n:normal,ambient};
}
const degrees=(a,b)=>a.angleTo(b)*180/Math.PI;
let steepest=0,flattest=180,rays=0;
for(const profile of profiles){
  const {h}=sample(profile,0);
  const at=profile.centre.toArray().join(', ');
  assert.ok(h>.4&&h<3.4,'Missing or obstructed fillet at '+at);
  // Follow a broader arc on the large shoulders and a narrower one
  // around the bearing seats. A split normal, a flat chamfer, and a
  // soft-shaded right angle fail different parts of this test.
  // A shallow dihedral rises less for the same radius. Give it
  // enough room to show the curvature either side of the contact.
  const {sweep}=profile;
  const half=Math.max(6,Math.min(26,Math.round(h*(sweep<70?18:12))));
  const span=Array.from({length:2*half+1},(_,i)=>sample(profile,(i-half)*.1));
  const steps=span.slice(1).map(({n},j)=>degrees(n,span[j].n));
  const turn=degrees(span[0].n,span.at(-1).n);
  const bend=(span[0].h+span.at(-1).h)*.5-h;
  const worst=Math.max(...steps);
  assert.ok(bend>.06,'Flat profile at '+at);
  assert.ok(turn>Math.min(37,.45*sweep)&&turn<Math.max(103,sweep+9),'Insufficient or reversed arc at '+at);
  assert.ok(worst<9,'Normal jump of '+worst+' degrees at '+at);
  steepest=Math.max(steepest,worst);
  flattest=Math.min(flattest,turn);
  rays+=span.length;
}
console.log('Packed fillet profiles',{sections:profiles.length,rays,
  maxStepDeg:+steepest.toFixed(2),minArcDeg:+flattest.toFixed(2)});

// Follow the exposed shoulders across the join. A narrow dark
// seam can survive a test of the geometric normals alone.
let lightRays=0,maxJump=0,maxSpread=0;
for(const profile of strips){
  const {half,centre}=profile;
  const strip=Array.from({length:2*half+1},(_,i)=>sample(profile,(i-half)*.1).ambient);
  const step=Math.max(...strip.slice(1).map((l,i)=>Math.abs(l-strip[i])));
  const spread=Math.max(...strip)-Math.min(...strip);
  lightRays+=strip.length;
  maxJump=Math.max(step,maxJump);maxSpread=Math.max(spread,maxSpread);
  assert.ok(step<.05&&spread<.16,'Lighting discontinuity at '+centre.toArray());
}
console.log('Packed fillet lighting',{sections:strips.length,rays:lightRays,
  maxJump:+maxJump.toFixed(4),maxSpread:+maxSpread.toFixed(4)});
