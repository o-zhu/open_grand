// Pin centres stay on the drilled plate plan. Back rake, windings and
// the direction of the two openings all follow the individual wire.
import * as T from 'three';
import pins from './pins.json' with {type:'json'};
import {mat} from '../materials.mjs';
import {part,iron} from './parts.mjs';
import {pinLevel,relief} from './pin-bed.mjs';

const {sin,cos,PI,sqrt}=Math;
const tau=2*PI,shank=.00346,pitch=2.011,turnSteps=22;
const nickel=mat('tuning'),steel=mat('musicWire').clone();
steel.roughness=.176;

// Six estimated levels above the plate. A lower coil on the player
// side allows a long lead to slip past the next row of pins.
export function peg(c,j){
  const x=pins[c.i][j*2]*.001,z=pins[c.i][j*2+1]*.001;
  const offset=c.bass?.043:c.i<53?.088:.064;
  const row=Math.round(T.MathUtils.clamp((c.x-x-offset)/.0176,0,5));
  const turns=3+.077*sin((c.i*3+j)*8.145);
  const height=.008079-.000155*row-turns*pitch*c.radius;
  const dz=c.z+(j-.5*(c.count-1))*c.pitch-z;
  // Keep the same plan tangent, including the small allowance for
  // polygonal contact. Rake displaces the coil along that line.
  const radius=shank+c.radius*.909;
  const angle=Math.atan2(dz,c.x-x)-Math.asin(radius/Math.hypot(c.x-x,dz));
  const rake=(c.bass?4:c.i<53?2:3)*PI/180,foot=pinLevel(c.bass);
  const back=height*sin(rake);
  const start=[x-radius*sin(angle)-back*cos(angle),foot+height*cos(rake),
    z+radius*cos(angle)-back*sin(angle)];
  return {x,z,foot,start,angle,rake,height,radius,turns};
}
function surface(pos,normal,tri){
  const s=new T.BufferGeometry();
  s.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  s.setAttribute('normal',new T.Float32BufferAttribute(normal,3));
  s.setIndex(tri);
  return s;
}

// Build around the transverse becket hole. Mill the flats out of a
// round shoulder, then roll them into a low, polished dome. Profile
// measurements in mm relative to the centre of the hole.
function head(eye){
  const pos=[],norm=[],tri=[],n=24;
  // Sample the short length of exposed shaft for the baked light.
  const levels=[
    ...[-4.65,.24,1.92].map(h=>[h-eye*1000,3.46,3.46,0,0]),
    [-1.14,3.46,3.46,0,0],
    [0,3.46,3.46,0,0],[1.14,3.46,3.46,0,0],
    [2.13,3.45,3.265,.8,.132],[3.75,3.43,2.969,.99,.049],
    [11.95,3.338,2.693,.99,.04],[12.79,3.165,2.638,.975,.22],
    [13.51,2.864,2.432,.636,.538],[13.85,2.568,2.275,.435,.709],
    [14.11,2.161,2.037,.22,.824],
    [14.58,1.19,1.19,0,.964]
  ];
  const drill=levels.findIndex(([y])=>y===0);
  const add=(x,y,z,u,v,w)=>{
    pos.push(x*.001,eye+y*.001,z*.001);
    norm.push(u,v,w);
    return pos.length/3-1;
  };
  const link=(i,j,k,l)=>tri.push(i,j,k,i,k,l);
  for(const [k,[y,b,a,m,h]] of levels.entries()){
    const t=T.MathUtils.clamp(Math.acos(a/b),PI/6,.675);
    for(let i=0;i<n;i++){
      const d=Math.floor(i/6)*PI*.5;
      const ang=d+[0,t/2,t,PI/4,PI/2-t,PI/2-t/2][i%6];
      const r=Math.min(b,a/Math.max(Math.abs(cos(ang)),Math.abs(sin(ang))));
      const flat=i%6===3?ang:d+(i%6>3?PI/2:0);
      const edge=i%6===2||i%6===4;
      const u=ang+(flat-ang)*m*(edge?.876:1),v=sqrt(1-h*h);
      add(r*cos(ang),y,r*sin(ang),v*cos(u),h,v*sin(u));
      if(!k)continue;
      // Leave a window on each side for the through drill.
      if((k===drill||k===drill+1)&&(i+2)%12<4)continue;
      const j=(k-1)*n+i,w=i===n-1?j+1-n:j+1;
      link(j,j+n,w+n,w);
    }
  }
  const top=add(0,14.77,0,0,1,0);
  for(let i=0;i<n;i++)tri.push(top,top-n+(i+1)%n,top-n+i);

  const rims=[];
  for(const side of [1,-1]){
    const at=(dy,k)=>(drill+dy)*n+((side>0?n:n/2)+k)%n;
    const border=[...[-2,-1,0,1,2].map(i=>at(1,i)),at(0,2),
      ...[2,1,0,-1,-2].map(i=>at(-1,i)),at(0,-2)];
    let row=border;
    for(const [r,depth,face] of [[.968,0,.944],[.795,.16,0]]){
      const ring=[];
      for(let i=0;i<12;i++){
        const a=(i-2)*tau/12,y=r*cos(a),z=side*r*sin(a);
        const x=sqrt(3.46**2-z*z)-depth,t=sqrt(1-face*face);
        ring.push(add(side*x,y,z,side*face,-t*cos(a),-t*side*sin(a)));
      }
      for(let i=0;i<12;i++){
        const j=(i+1)%12;
        link(row[i],row[j],ring[j],ring[i]);
      }
      row=ring;
    }
    rims.push(row);
  }
  // Match the opposite winding order at the back of the opening.
  const [a,b]=rims;
  for(let i=0;i<12;i++){
    const j=(i+1)%12;
    link(a[i],a[j],b[(16-j)%12],b[(16-i)%12]);
  }
  return surface(pos,norm,tri);
}

// At a steep bearing the outgoing wire would pass through the next
// turn of an evenly pitched coil. Project that turn onto a plane normal
// to the free lead and allow one wire diameter between the centrelines.
function clearance(radius,r,angle){
  const limit=Math.acos(1-2*r/radius),rise=Math.tan(angle);
  let room=0;
  for(let j=0;j<24;j++){
    const a=limit*j/24,d=radius*(1-cos(a));
    const y=sqrt(4*r*r-d*d)/cos(angle)+radius*sin(a)*rise;
    room=Math.max(room,y-pitch*r*(1-a/tau));
  }
  return room+.000032;
}

function wraps({turns,radius},r,angle){
  const pos=[],tri=[],norm=[];
  const room=clearance(radius,r,angle),lay=pitch*r;
  let previous;
  // The first six vertices coincide with the end ring of the lead.
  // Continue with eight-sided sections all the way through the pin.
  function section(x,y,z,azimuth,tilt=0){
    const n=previous?8:6,first=pos.length/3;
    const u=cos(azimuth),v=sin(azimuth);
    for(let i=0;i<n;i++){
      const t=i*tau/n,radial=-sin(t),axial=cos(t)*cos(tilt),along=cos(t)*sin(tilt);
      const a=u*radial-v*along,b=v*radial+u*along;
      pos.push(x+r*a,y+r*axial,z+r*b);
      norm.push(a,axial,b);
    }
    if(previous){
      const [start,m]=previous;
      let i=0,j=0;
      while(i<m||j<n){
        const a=start+i%m,b=first+j%n;
        if((i+1)*n<=(j+1)*m)tri.push(a,start+(++i)%m,b);
        else tri.push(a,first+(++j)%n,b);
      }
    }
    previous=[first,n];
  }
  const count=Math.round(turnSteps*turns),last=PI/2+tau*turns;
  const rise=lay*turns+room;
  for(let i=0;i<=count;i++){
    const t=i*turns/count,a=PI/2+tau*t;
    const h=lay*t+room*T.MathUtils.smoothstep(t,0,.78);
    section(radius*cos(a),h,radius*sin(a),a,i===0?angle:0);
  }
  // Round into the opening and carry the cut wire end just shy of
  // the opposite mouth. Rotate the wrench flats with this same bend.
  const bend=1.24*r,entry=PI/2+Math.asin(bend/(radius-bend));
  const direction=last+entry-PI/2;
  const height=rise+.138*r;
  for(let i=1;i<=6;i++){
    const t=i/6,a=entry*t;
    const u=radius-bend*(1-cos(a)),v=bend*sin(a);
    section(u*cos(last)-v*sin(last),rise+.138*r*t,u*sin(last)+v*cos(last),last+a);
  }
  section(-.00324*cos(direction),height,-.00324*sin(direction),last+entry);
  const [end,n]=previous,cap=pos.length/3;
  for(let i=0;i<n;i++){
    const k=(end+i)*3;
    pos.push(pos[k],pos[k+1],pos[k+2]);
    norm.push(-cos(direction),0,-sin(direction));
    if(i>1)tri.push(cap,cap+i-1,cap+i);
  }
  return {geometry:surface(pos,norm,tri),direction,height};
}

export function tuningPin(g,c,j,seat,{lead,slope}){
  const {x,z,foot,angle,rake,height,turns}=seat;
  const name=(c.i+21)+'/'+j;
  const frame=new T.Quaternion().setFromEuler(new T.Euler(0,-angle,rake,'YXZ'));
  const wrap=wraps(seat,c.radius,slope-rake);
  const eye=height+wrap.height;
  const p=part(g,head(eye),nickel,x,foot,z);
  p.name='Tuning pin '+name;
  p.userData.pin={midi:c.i+21,index:j};
  p.userData.eye=eye;
  p.quaternion.copy(frame);
  p.rotateY(-wrap.direction);
  part(g,relief,iron,x,foot,z).name='Pin recess '+name;
  const centre=new T.Vector3(0,height,0).applyQuaternion(frame);
  wrap.geometry.applyQuaternion(frame).translate(x+centre.x,foot+centre.y,z+centre.z);
  // Share the exact exit ring even at the browser's 10 µm grid.
  for(let i=0;i<6;i++)for(const k of ['position','normal'])
    wrap.geometry.attributes[k].copyAt(i,lead.geometry.attributes[k],(6-i)%6);
  const coil=part(g,wrap.geometry,steel);
  coil.userData.turns=turns;
  coil.userData.turnSteps=turnSteps;
  coil.name='Coil '+name;
}
