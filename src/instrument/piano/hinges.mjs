import * as T from 'three';
import { block, part, group, rod } from './parts.mjs';
import { mat } from '../materials.mjs';
import {pinY,pinZ,lift,foldRise} from './lid-plan.mjs';

const brass=mat('hinge',0xbb9353);
const bright=mat('hinge',0xd7ae69);
const pin=mat('hinge',0x98875e);
const dark=mat('iron',0x241e16);
const {PI,sin}=Math;

// Solid brass butt hinge. Nominal width 2 in. The upper leaf
// reaches 4 5/8 in from the axis and the lower one 1 1/2 in.
// Outline and screw locations are approximate.
function tip(){
  const p=new T.Shape();
  p.moveTo(.02516,.0102);
  p.lineTo(.02516,.0313);
  p.quadraticCurveTo(.0254,.0323,.0245,.0324);
  p.lineTo(.0174,.0327);
  p.bezierCurveTo(.0138,.033,.0146,.0346,.0193,.0371);
  p.bezierCurveTo(.0245,.0402,.0254,.0447,.0254,.0498);
  p.bezierCurveTo(.0253,.0616,.0135,.0719,.0097,.0813);
  p.bezierCurveTo(.007,.0873,.0085,.0921,.0123,.0951);
  p.quadraticCurveTo(.014,.0968,.0113,.0976);
  p.bezierCurveTo(.0087,.0986,.0111,.1044,.0067,.1105);
  p.quadraticCurveTo(.0038,.1153,0,.11718);
  const side=p.getPoints(11);
  const half=side.slice(0,-1).reverse().map(a=>new T.Vector2(-a.x,a.y));
  return new T.Shape([...side,...half]);
}
function head(g,x,y,z,angle,scale=1){
  const slot=group(g,x,y,z);
  slot.rotation.y=angle;slot.scale.setScalar(scale);
  rod(slot,brass,[0,-.0021,0],[0,-.00016,0],.0028,.00396,22);
  rod(slot,dark,[0,-.00026,0],[0,-.00007,0],.00378,.0038,20);
  // Two chamfered arcs leave a real slot across the screw head.
  for(const s of [-1,1]){
    const half=new T.Shape();
    const a=.112;
    half.absarc(0,0,.00345,a,PI-a,false);
    half.closePath();
    const geo=new T.ExtrudeGeometry(half,{depth:.00028,bevelSize:.000148,bevelThickness:.000133,bevelSegments:1,curveSegments:7});
    geo.rotateX(PI*.5);
    const h=part(slot,geo,bright,0,.000318,0);
    if(s<0)h.rotation.y=PI;
  }
}
function leaf(owner,shape,zs,angle,scale=1,height=.00229){
  const screws=[];
  for(const [w,z] of zs){
    for(const x of (w?[w,-w]:[0])){
      const hole=new T.Path();
      hole.absarc(x,z,.00383*scale,0,2*PI,true);
      shape.holes.push(hole);
      screws.push([x,z]);
    }
  }
  const t=.00019*scale;
  const geo=new T.ExtrudeGeometry(shape,{depth:height-2*t,bevelSegments:1,
    bevelSize:.00023*scale,bevelThickness:t,curveSegments:7});
  geo.rotateX(PI*.5);
  screws.forEach(([x,z],i)=>head(owner,x,height-.00042*scale,z,angle+.81*i+.62*sin(i+angle),scale));
  return part(owner,geo,brass,0,height-t,0);
}
function barrel(g,x,y,z,profile,m=bright,n=18){
  const geo=new T.LatheGeometry(profile.map(([a,r])=>new T.Vector2(r*.001,a*.001)),n);
  // The turned pin has two poles. Each end fan uses one triangle per
  // sector in place of the lathe's collapsed quad.
  if(!profile[0][1]){
    const stride=6*(profile.length-1);
    geo.setIndex(Array.from(geo.index.array).filter((_,i)=>i%stride>=3&&i%stride<stride-3));
  }
  geo.rotateZ(-PI*.5);
  return part(g,geo,m,x,y,z);
}

// Closed sleeve with a through bore. Axial and radial dimensions in mm.
// Give the knuckle facing the viewer a fine rolled lip at each end.
function sleeve(owner,x,y,z,length,r,bore,m){
  const a=length/2;
  const ring=barrel(owner,x,y,z,[[-a,bore],[-a,r-.52],[.23-a,r-.13],[.55-a,r],
    [a-.55,r],[a-.23,r-.13],[a,r-.52],[a,bore],[-a,bore]],m,24);
  ring.name='Knuckle';
  return ring;
}

export function lidHinges(g,panel){
  // Only the narrow straps bridge the easing on the rim. The full
  // mounting face seats on the flat. The opposite plate bears on the
  // lid and the two central fingers travel with it around the same rod.
  for(const [i,x] of [.749,1.64,2.301].entries()){
    const rail=group(g,x,pinY-lift,pinZ);
    const moving=group(panel,x,0,pinZ);
    moving.rotation.z=PI;
    rail.name='Spine hinge '+(i+1);
    moving.name='Lid hinge '+(i+1);
    const p=new T.Shape([[-.02516,.0148],[.02516,.0148],[.02516,.03786],[-.02516,.03786]]
      .map(v=>new T.Vector2(...v)));
    leaf(rail,p,[[.01586,.02085],[.01586,.03147]],.419+i).name='Brass hinge leaf';
    leaf(moving,tip(),[[.01586,.01646],[.01586,.04832],[0,.0992]],2.499+i).name='Brass hinge leaf';
    barrel(rail,0,lift,0,[[-31.6,0],[-31.35,1.2],[-30.7,2.05],[-29.6,2.39],
      [-28.8,2.19],[-28.4,1.67],[-27.3,1.59],[-26.9,2.87],[-26.2,3.18],
      [-25.74,2.96],[-25.68,1.87],[25.78,1.87],[26.2,1.7],[26.68,.6],[26.73,0]],
      bright,24).name='Spine pin';
    for(let k=-2;k<=2;k++){
      const u=k*.01016,owner=k%2?moving:rail;
      sleeve(owner,u,lift,0,10,4.18,2.02,k%2?brass:bright);
      const start=.00314,end=k%2?.0112:.0158;
      block(owner,brass,u,.00116,(end+start)/2,.00983,.00212,end-start,.00029).name='Hinge strap';
    }
  }
}

// A long, narrow double leaf. All the odd fingers belong to the fly.
// The screws and strap edges stay below the opposing plate when folded.
export function foldingHinge(g,fly){
  const fixed=group(g,fly.position.x,fly.position.y);
  fixed.name='Fold hinge';
  const count=60,L=1.546,step=L/count;
  rod(fixed,pin,[0,0,-L*.5-.0006],[0,0,L*.5+.0006],.00154,.00154,20).name='Fold pin';
  for(const s of [-1,1]){
    const strip=group(s>0?fly:fixed,.0126,s*foldRise);
    if(s>0)strip.rotation.x=PI;
    const h=L/2-.00016,w=.00554;
    const plate=new T.Shape([[-w,-h],[w,-h],[w,h],[-w,h]].map(v=>new T.Vector2(...v)));
    const screws=Array.from({length:count/2},(_,i)=>[0,(2*i+1)*step-L*.5]);
    leaf(strip,plate,screws,s,.69,.00178).name='Fold leaf';
  }
  for(let j=0;j<count;j++){
    const z=(j+.5)*step-L*.5,s=j%2?1:-1,owner=j%2?fly:fixed;
    const ring=sleeve(owner,0,0,z,(step-.00032)*1000,3.31,1.69,j%2?brass:bright);
    ring.rotation.y=-PI/2;
    block(owner,brass,.0051,s*.00131,z,.00535,.00164,step-.00046,.00025).name='Fold strap';
  }
}
