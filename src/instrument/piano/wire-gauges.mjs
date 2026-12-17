// Small painted gauge numbers at changes of plain wire. Positions are
// fitted to the clear land between each first tuning pin and its leads,
// in mm from the keyboard and the longitudinal centreline.
import * as T from 'three';
import {mat} from '../materials.mjs';
import {part} from './parts.mjs';
import {course} from './scale.mjs';
import {pinLevel} from './pin-bed.mjs';

const stations=[
  [313.4,-314],[328,-256.8],[379,-176.8],[408.6,-81.6],
  [425.6,-2.4],[435.8,102.6],[457,207.6],[441,292.2],
  [461,426.4],[481.6,498],[479.8,553.8],[479.2,612.4]
];
// Hand-drawn numerals in a six by nine unit box. Each contour starts
// with a point, then straight strokes or quadratic control/end pairs.
function oval(x,y,w,h){
  return [[x,y+h],[x+w,y+h,x+w,y],[x+w,y-h,x,y-h],
    [x-w,y-h,x-w,y],[x-w,y+h,x,y+h]];
}
const digits=[
  [oval(3,4.5,3,4.5),oval(3,4.5,1.42,3.1)],
  [[[.4,6.25],[.4,7.56],[2.65,9],[4.05,9],[4.05,0],[2.45,0],[2.45,7.37]]],
  [[[.12,0],[.12,1.25],[3.14,4.36],[4.31,5.56,4.31,6.34],[4.31,7.66,3,7.66],
    [1.66,7.66,1.55,6.12],[0,6.12],[.19,9,3,9],[5.92,9,5.92,6.42],[5.92,5,4.17,3.35],
    [2.21,1.38],[5.98,1.38],[5.98,0]]],
  [[[0,2.74],[1.56,2.74],[1.7,1.34,3.06,1.34],[4.4,1.34,4.4,2.68],[4.4,3.99,2.85,3.99],
    [2.13,3.99],[2.13,5.24],[2.91,5.24],[4.22,5.24,4.22,6.48],[4.22,7.68,3,7.68],
    [1.78,7.68,1.61,6.35],[.12,6.35],[.28,9,3.02,9],[5.78,9,5.78,6.58],
    [5.78,5.27,4.5,4.67],[6,4.26,6,2.62],[6,0,3,0],[.16,0,0,2.74]]],
  [[[0,2.08],[0,3.41],[3.73,9],[5.19,9],[5.19,3.44],[6.21,3.44],[6.21,2.08],
    [5.19,2.08],[5.19,0],[3.68,0],[3.68,2.08]],[[1.59,3.44],[3.68,3.44],[3.68,6.76]]],
  [[[.04,2.52],[1.58,2.52],[1.77,1.31,2.99,1.31],[4.42,1.31,4.42,3.04],[4.42,4.72,3,4.72],
    [2.04,4.72,1.6,3.97],[.31,4.08],[.68,9],[5.62,9],[5.62,7.61],[1.99,7.61],
    [1.79,5.7],[2.42,6.05,3.3,6.05],[6,6.05,6,3.05],[6,0,3,0],[.28,0,.04,2.52]]],
  [[[5.83,6.73],[4.25,6.73],[3.96,7.7,3.03,7.7],[1.62,7.7,1.51,5.19],
    [2.06,5.93,3.34,5.93],[6,5.93,6,3.03],[6,0,3.08,0],[0,0,0,4.23],
    [0,9,3.06,9],[5.54,9,5.83,6.73]],oval(3.03,3,1.42,1.7)],
  [[[.05,9],[6,9],[6,7.8],[3.07,3.62,2.79,0],[1.03,0],[1.5,3.96,4.19,7.55],[.05,7.55]]],
  [[[1.35,4.75],[.19,5.34,.19,6.62],[.19,9,3,9],[5.81,9,5.81,6.62],
    [5.81,5.34,4.65,4.75],[6,4.12,6,2.6],[6,0,3,0],[0,0,0,2.6],[0,4.12,1.35,4.75]],
    oval(3,6.53,1.23,1.2),oval(3,2.68,1.43,1.38)]
];
const slash=[[[0,0],[4.13,9],[5.05,9],[.92,0]]];
function stencil(number){
  const shapes=[];
  function stamp(contours,x,y=0,s=1){
    const shape=new T.Shape();
    for(const [k,points] of contours.entries()){
      const path=k?new T.Path():shape;
      for(const [i,p] of points.entries()){
        const q=p.map((v,j)=>v*s+(j%2?y:x));
        if(!i)path.moveTo(...q);
        else if(p.length===2)path.lineTo(...q);
        else path.quadraticCurveTo(...q);
      }
      if(k)shape.holes.push(path);
    }
    shapes.push(shape);
  }
  stamp(digits[Math.floor(number/10)],0);
  const next=number<20?5.67:7.15;
  const unit=Math.floor(number)%10;
  if(unit===9)stamp(digits[6],next+6,9,-1);
  else stamp(digits[unit],next);
  if(!Number.isInteger(number)){
    stamp(digits[1],next+7,4.31,.52);
    stamp(slash,next+8.28);
    stamp(digits[2],next+12,0,.52);
  }
  const plate=new T.ShapeGeometry(shapes,4).center();
  // Glyphs read left to right from the player's seat.
  return plate.applyMatrix4(new T.Matrix4().makeBasis(
    new T.Vector3(0,0,.00031),new T.Vector3(.00031,0,0),new T.Vector3(0,.00031,0)));
}

export function wireGauges(g){
  const ink=mat('black',0x201913);
  let n=0,previous;
  for(let i=20;i<88;i++){
    const {radius}=course(i);
    if(radius===previous)continue;
    const number=Math.round((2000*radius-.125)*40)/2;
    const [x,z]=stations[n++];
    const label=part(g,stencil(number),ink,x*.001,pinLevel(false)+.000046,z*.001);
    label.name='Wire gauge '+String(number).replace('.5','½');
    label.userData.gauge={number,midi:i+21};
    previous=radius;
  }
}
