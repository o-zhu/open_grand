// The end pins slide across the fixed plates as the entire action shifts.
// Dimensions in mm. Only the cross rail shares the keyboard's 9 mm offset.
import * as T from 'three';
import {block,part,black,iron} from './parts.mjs';
import {mat} from '../materials.mjs';
import {shiftMm} from '../../action/shift.mjs';
import {turned} from './plate-hardware.mjs';

const steel=mat('silver',0xb2aca0),bronze=mat('bronze',0xc99855),felt=mat('wool',0xc3965c);
const {PI,cos,sin}=Math;
const axis=87,pinY=699,radius=2.5,railEnd=612.5,stopX=122,pad=.50;
const cheekFace=618,plateFace=616.2,lip=615.5;
const screws=[[-12,695.5],[12,695.5],[-10.4,705.9],[10.4,705.9]];

// The broad roll at the front of the keyblock ends level with the
// sharps. At the rear a rebate clears the swinging heel and carries
// the pivot plate. The section runs counterclockwise from the sole.
export const blockTop=.76168,plateSeat=.7498,stepEnd=.1825;
function stock([x,y,z],[w,h,d],r,ends,notch=false){
  const p=[],n=[],shape=[];
  const left=x-w/2,right=x+w/2,lo=y-h/2,hi=y+h/2;
  const a=axis-5,b=axis+5,roof=704,back=627.5;
  const vertex=(q,m)=>{p.push(...q);n.push(...m);};
  const arc=(cx,cy,radius,quarter,steps=6)=>{
    const turn=Math.sign(radius);
    for(let j=0;j<=steps;j++){
      const t=PI/2*(quarter+turn*j/steps),u=cos(t),v=sin(t);
      shape.push([cx+radius*u,cy+radius*v,u,v]);
    }
  };
  let opening=-1;
  if(notch){
    opening=shape.push([a,lo,0,-1])-1;
    shape.push([b,lo,0,-1]);
  }
  const rr=r*1.65;
  arc(right-rr,lo+rr,rr,-1);
  arc(right-rr,hi-rr,rr,0);
  if(notch){
    const shoulder=stepEnd*1000,top=blockTop*1000;
    arc(shoulder,hi+4.4,-4.4,1,10);
    arc(shoulder-9.4,top-5,5,0,10);
    arc(left+12,top-12,12,1,20);
  }else arc(left+rr,hi-rr,rr,1);
  arc(left+rr,lo+rr,rr,2);

  // Roll both long arrises into their end faces. The notch for the
  // guide pin breaks the foot on the inner end only. Use the very same
  // samples for the curved ends of the notch as for the outer bevel.
  const rows=[];
  function section(f,t){
    const m=cos(t),cut=r*(1-m);
    const row=shape.map(([x,y,u,v])=>[[x-cut*u,y-cut*v,f+r*sin(t)],[u*m,v*m,sin(t)]]);
    if(rows.length){
      const last=rows.at(-1);
      for(let i=0;i<shape.length;i++){
        if(i===opening&&last[i][0][2]<back)continue;
        const j=(i+1)%shape.length;
        for(const [pt,nm] of [last[i],last[j],row[j],last[i],row[j],row[i]])vertex(pt,nm);
      }
    }
    rows.push(row);
  }
  for(let k=6;k>=0;k--)section(z-d/2+r,-PI*k/12);
  if(notch)section(back,0);
  for(let k=0;k<=6;k++)section(z+d/2-r,PI*k/12);
  function face(points,out,holes=[]){
    const m=new T.Vector3(...out);
    const plane=row=>row.map(([a,b,c])=>new T.Vector2(m.x?b:a,m.z?b:c));
    const all=[points,...holes].flat().map(q=>new T.Vector3(...q));
    for(const [i,j,k]of T.ShapeUtils.triangulateShape(plane(points),holes.map(plane))){
      const A=all[i],B=all[j],C=all[k];
      const aligned=B.clone().sub(A).cross(C.clone().sub(A)).dot(m)>0;
      for(const q of aligned?[A,B,C]:[A,C,B])vertex(q,m);
    }
  }
  for(const [sign,bores]of ends){
    const f=z+sign*d/2,holes=[];
    for(const [cx,cy,rad,depth]of bores){
      const ring=t=>Array.from({length:24},(_,i)=>[cx+rad*cos(i*PI/12),cy+rad*sin(i*PI/12),t]);
      const start=ring(f),end=ring(f-sign*depth);
      holes.push(start);
      for(let i=0;i<24;i++){
        const j=(i+1)%24,t=(i+.5)*PI/12;
        const out=[-cos(t),-sin(t),0];
        const q=[start[i],start[j],end[j],end[i]];
        for(const k of (sign>0?[0,1,2,0,2,3]:[0,2,1,0,3,2]))vertex(q[k],out);
      }
      face(end,[0,0,sign]);
    }
    const rim=rows.at(sign<0?0:-1).map(([point])=>point);
    if(notch&&sign<0)rim.splice(opening+1,0,[a,roof,f],[b,roof,f]);
    face(rim,[0,0,sign],holes);
  }
  if(notch){
    const f=cheekFace;
    face([[a,lo,back],[b,lo,back],[b,roof,back],[a,roof,back]],[0,0,-1]);
    face([[a,roof,f],[b,roof,f],[b,roof,back],[a,roof,back]],[0,-1,0]);
    for(const [i,q] of [a,b].entries()){
      const sole=rows.filter(row=>row[opening][0][2]<=back).map(row=>row[opening+i][0]);
      face([...sole,[q,roof,back],[q,roof,f]],[i?-1:1,0,0]);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(n,3));
  return geo.scale(.001,.001,.001);
}

export function cheekBlock(g,s){
  const bores=screws.map(([dx,y])=>[axis+dx,y,1.55,10]);
  if(s>0)bores.push([stopX,pinY,1.86,13]);
  const wood=stock([133,(679+plateSeat*1000)/2,662.25],[198,plateSeat*1000-679,88.5],1.95,[[-1,bores],[1,[]]],true);
  const cheek=part(g,wood,black);
  cheek.name='Cheek block';cheek.scale.z=s;
}

export function frontKeyframe(g,top){
  const holes=[[axis,pinY,2.5,10.5]],height=top-692;
  const rail=stock([91,692+height/2,0],[109,height,2*railEnd],.7,[[-1,holes],[1,holes]]);
  part(g,rail,mat('spruce',0xf3d3ad),0,-.009).name='Key frame';
  const moving=(o,name)=>{o.name=name;o.userData.train='keyframe';};
  for(const s of [-1,1]){
    const shaft=turned([[0,602],[radius,602],[radius,621.35],[2.39,621.6],[2.14,621.8],[0,621.8]],24);
    const pin=part(g,shaft,steel,.001*axis,.001*(pinY-9));
    pin.rotation.x=s*PI/2;
    moving(pin,'Keyframe end pin');
  }
  moving(block(g,felt,stopX*.001,(pinY-9)*.001,(railEnd+pad/2)*.001,
    .010,.010,pad*.001,.00012),'Shift stop pad');
}

function plate(g,s,shape,inboard,outboard,name){
  const form=new T.ExtrudeGeometry(shape,{depth:outboard-inboard,bevelEnabled:false,curveSegments:8});
  const at=s>0?inboard:-outboard;
  part(g,form.scale(.001,.001,.001),bronze,axis*.001,0,at*.001).name=name;
}

// A raised bronze throat, flared at the mouth. The narrower flat bears
// lightly on the top of the pin. Side-entry slots receive the upper pair
// of screws. The lower two pass through round holes.
export function guidePlates(g){
  for(const s of [-1,1]){
    const base=new T.Shape();
    base.moveTo(-15.8,691);base.lineTo(-5.65,691);base.lineTo(-3.1,693.55);
    base.lineTo(-3.1,702.52);base.lineTo(3.1,702.52);base.lineTo(3.1,693.55);
    base.lineTo(5.65,691);base.lineTo(15.8,691);base.lineTo(15.8,704);
    base.lineTo(10.4,704);base.absarc(10.4,705.9,1.9,-PI/2,-3*PI/2,true);
    base.lineTo(15.8,707.8);base.lineTo(15.8,710.55);
    base.quadraticCurveTo(15.8,712.2,14.15,712.2);base.lineTo(-14.15,712.2);
    base.quadraticCurveTo(-15.8,712.2,-15.8,710.55);base.lineTo(-15.8,707.8);
    base.lineTo(-10.4,707.8);base.absarc(-10.4,705.9,1.9,PI/2,-PI/2,true);
    base.lineTo(-15.8,704);base.closePath();
    for(const [u,y]of screws.slice(0,2)){
      const hole=new T.Path();hole.absarc(u,y,1.9,0,2*PI,true);
      base.holes.push(hole);
    }
    plate(g,s,base,plateFace,cheekFace,'Keyblock guide plate');
    const throat=new T.Shape();
    throat.moveTo(-9.22,691);throat.lineTo(-4.64,691);throat.lineTo(-2.64,693);
    throat.lineTo(-2.64,pinY+radius);throat.lineTo(2.64,pinY+radius);
    throat.lineTo(2.64,693);throat.lineTo(4.64,691);throat.lineTo(9.22,691);
    throat.lineTo(5.96,694.26);throat.lineTo(5.96,702.55);
    throat.quadraticCurveTo(5.96,703.45,5.06,703.45);throat.lineTo(-5.06,703.45);
    throat.quadraticCurveTo(-5.96,703.45,-5.96,702.55);throat.lineTo(-5.96,694.26);
    throat.closePath();
    plate(g,s,throat,lip,plateFace,'Guide plate bearing');
    for(const [dx,y]of screws){
      const x=(axis+dx)*.001;
      const screw=turned([[0,615.39],[2.17,615.39],[2.55,615.69],[2.69,616.2],
        [1.52,616.2],[1.52,628],[0,628]],20);
      const head=part(g,screw,steel,x,y*.001);
      head.name='Guide plate screw';head.rotation.x=s*PI/2;
      block(g,iron,x,y*.001,s*.61538,.00365,.00052,.00004).rotation.z=dx*.63+y;
    }
  }
}

// The right-hand screw is screwed farther into the cheek for the longer
// shift. Only its axial setting changes, independently of pedal movement.
export function shiftStop(g){
  const z=railEnd+pad+shiftMm(false);
  const profile=[[0,z],[1.25,z],[2.28,z+.18],[3.13,z+.66],[3.31,z+.96],[3.31,z+1.29],[1.46,z+1.29]];
  for(let i=0;i<4;i++){
    const q=z+1.32+i*.68;
    profile.push([1.46,q],[1.77,q+.22],[1.77,q+.30],[1.46,q+.47]);
  }
  profile.push([1.46,630.6],[0,630.6]);
  const screw=part(g,turned(profile,24),steel,stopX*.001,pinY*.001);
  screw.rotation.x=PI/2;
  screw.name='Shift stop screw';screw.userData.train='shiftstop';
}
