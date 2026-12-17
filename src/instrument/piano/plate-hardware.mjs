// Sizes below are inferred from the plan relative to the tuning pins.
// Geometry local to a head is in millimetres, Y zero at its bearing face.
import * as T from 'three';
import {part} from './parts.mjs';
import {mat} from '../materials.mjs';

const steel=mat('tuning',0xd0ced0),shadow=mat('iron',0x3e3530);
const {sin,cos,asin,PI}=Math;

export function turned(profile,steps=32){
  const shape=new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x*.001,y*.001)),steps);
  // Every sector shares a point at the axis. Keep the triangle
  // forming its cap, discard the collapsed half of the end quad.
  if(!profile[0][0]||!profile.at(-1)[0]){
    const faces=[],indices=shape.index.array;
    const pole=i=>profile[i%profile.length][0]===0;
    for(let i=0;i<indices.length;i+=3){
      const a=indices[i],b=indices[i+1],c=indices[i+2];
      if(pole(a)+pole(b)+pole(c)<2)faces.push(a,b,c);
    }
    shape.setIndex(faces);
  }
  return shape;
}

// The steel shoulder takes the weight of the iron. A narrower shank
// continues up into the casting and the fastening above.
const collar=turned([[6.58,-9],[7.21,-9],[7.38,-8.34],[7.78,-6.51],
  [8.48,-5.62],[10.33,-4.93],[11.14,-4.2],[11.35,-3.63],[11.35,-.5],
  [10.96,0],[6.58,0],[6.58,-9]]);
export function boltShoulder(g,x,y,z){
  return part(g,collar,steel,x,y,z);
}

function metal(){
  const p=[],n=[],indices=[];
  const vertex=(x,y,z,u,v,w)=>{
    p.push(x*.001,y*.001,z*.001);n.push(u,v,w);
    return p.length/3-1;
  };
  const quad=(a,b,c,d)=>indices.push(a,b,c,a,c,d);
  const finish=()=>{
    const shape=new T.BufferGeometry();
    shape.setAttribute('position',new T.Float32BufferAttribute(p,3));
    shape.setAttribute('normal',new T.Float32BufferAttribute(n,3));
    shape.setIndex(indices);
    return shape;
  };
  return {vertex,quad,indices,finish};
}

// Two milled cheeks. At every level the ends of the slot lie on the
// intersection of the cutting plane with the turned rim. Leave a floor
// below them, so the slit changes shape with the direction of view.
function head(){
  const {vertex,quad,indices,finish}=metal();
  const levels=[
    // Radius, height, half slot, angle of the radial normal above horizontal
    [7.67,-1.82,.68,0],[7.67,-.45,.68,0],[7.59,-.231,.68,.73],
    [7.43,-.099,.715,1.18],[7.19,-.042,.83,1.541]
  ];
  const steps=14;
  for(const s of [1,-1]){
    let prev,wall;
    for(const [r,h,b,a] of levels){
      const turn=asin(b/r),row=[];
      for(let j=0;j<=steps;j++){
        const theta=turn+(PI-2*turn)*j/steps;
        const u=s*cos(theta),w=s*sin(theta);
        const l=vertex(r*u,h,r*w,cos(a)*u,sin(a),cos(a)*w);
        row.push(l);
        if(j&&prev)quad(prev[j-1],l-1,l,prev[j]);
      }
      // Separate normals at the ends of the cut. A slight arris breaks
      // the light where the screwdriver enters, above the parallel walls.
      const v=h<-.2?0:h<-.06?.63:.99;
      const edge=t=>vertex(t*s*Math.sqrt(r*r-b*b),h,s*b,0,v,-s*Math.sqrt(1-v*v));
      const left=edge(-1),right=edge(1);
      if(wall)quad(wall[0],left,right,wall[1]);
      wall=[left,right];
      prev=row;
    }
    for(let j=1;j<steps;j++)indices.push(prev[0],prev[j+1],prev[j]);
  }
  return finish();
}

export const sinkRadius=.00856;
const split=head(),floor=turned([[8.025,-.491],[8.025,-1.83],[0,-1.83]]);
export function flushScrew(g,x,top,z,angle,scale=1){
  const socket=part(g,floor,shadow,x,top,z);
  socket.scale.setScalar(scale);socket.name='Screw socket';
  const screw=part(g,split,steel,x,top,z);
  screw.rotation.y=angle*PI/180;
  screw.scale.setScalar(scale);
  screw.name=scale===1?'Countersunk plate screw':'Pivot screw';
  screw.userData.countersink=top;
}

// Form six genuinely flat wrench faces. Each facet runs out under a
// shallow cone. The curved boundaries are clearest at grazing incidence.
function hexagon(){
  const {vertex,quad,indices,finish}=metal();
  const cap=vertex(0,8.6,0,0,1,0);
  for(let i=0;i<6;i++){
    const a=i*PI/3,u=cos(a),v=sin(a);
    let prev;
    for(const w of [-1,-.53,0,.53,1]){
      const angle=a+Math.atan(w/Math.sqrt(3)),x=cos(angle),z=sin(angle);
      const r=8.2/cos(angle-a),h=8.44-.591*(r-7.8);
      const row=[
        vertex(x*(r-.42),1.1,z*(r-.42),u,0,v),
        vertex(x*r,1.72,z*r,u,0,v),
        vertex(x*r,h,z*r,u,0,v),
        vertex(x*r,h,z*r,.516*x,.857,.516*z),
        vertex(x*7.8,8.44,z*7.8,.438*x,.899,.438*z),
        vertex(x*7.42,8.6,z*7.42,0,1,0)
      ];
      if(prev){
        for(const k of [0,1,3,4])quad(prev[k],prev[k+1],row[k+1],row[k]);
        indices.push(cap,row[5],prev[5]);
      }
      prev=row;
    }
  }
  return finish();
}
const hex=hexagon(),washer=turned([[10.31,-.23],[10.72,.06],[10.72,1.04],[10.49,1.3],[9.91,1.39],[7.31,1.39]]);
export function bolt(g,x,base,z,angle=0,scale=1){
  const seat=part(g,washer,mat('silver',0x958474),x,base,z);
  seat.scale.setScalar(scale);seat.name='Bolt washer';
  const fastener=part(g,hex,steel,x,base,z);
  fastener.scale.setScalar(scale);
  fastener.rotation.y=angle*PI/180;
  fastener.name='Hex plate bolt';
  return fastener;
}
