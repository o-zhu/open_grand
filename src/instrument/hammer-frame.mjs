import * as T from 'three';
import {rankWidth} from '../action/shift.mjs';
import {button} from '../action/linkage.mjs';
import {assembly,part,profile,block,spindle,pin,fastener,finish,
        brass,bronze,cloth,maple,endGrain,nickel,screw} from './hardware.mjs';

// Each section follows its own end guides. Straight lines through the
// three plain-wire groups minimize the worst departure at the centre
// pins. In the tenor two lines meet with a short tangent blend.
export const sections=[[0,19],[20,52],[53,70],[71,87]];
export function railLine(i,z){
  const a=.600-.0995*(z+.334643),b=.572387-.05484*z;
  const blend=Math.max(0,.002-Math.abs(a-b));
  const x=i<20?.61812-.05979*(z+.637):i<53?Math.max(a,b)+blend*blend/.008:
    i<71?.565238-.04492*z:.57905-.06039*z;
  const y=i<20?.87464+.0051*(z+.637):.87261;
  return {x,y};
}

const tilt=.31;
const eyeX=button[0]-Math.sin(tilt)*26;
const eyeY=button[1]+Math.cos(tilt)*26;
const seats=[[306,134,6.95],[eyeX,eyeY,5.85],[413,54,6.01]];
const tempered=[0x514943,0x514d4b,0x605751,0x4d4b49,0x615951,0x514b4b,0x565352]
  .map(hex=>finish(hex,0,.36,.69));
function flange(g,offset,i){
  const leaf=assembly(g,offset);
  // Broad flange at the fixing screw, narrowing to a tongue between
  // the hammer cheeks. The tongue and the wippen forks have open bores.
  const arch=Array.from({length:9},(_,k)=>{
    const a=(k-4)*Math.PI/12;
    return [306+8.2*Math.sin(a),134+8.2*Math.cos(a)];
  });
  profile(leaf,maple,[[296,141.1],...arch,[317,139.4],[321.3,140.1],[321.3,145.6],
    [317.3,147.1],[296,147.1]],13,0,.3);
  profile(g,maple,[[317+offset,139],[333,139],[333.91,140],[333.91,144],[332,145],[317+offset,145]],
    5.51,0,0,[332,142,1.61]);
  pin(leaf,brass,306,133,144,0,1.76);
  fastener(leaf,306,147.38,0,4.47,i*1.417+.31,tempered[i%tempered.length]);
  // Drop regulating screw at the front pad of the repetition lever.
  pin(g,screw,327,134.24,146.04,0,1.11);
  spindle(g,screw,327,133.04,0,[[0,0],[1.2,.08],[1.83,.44],[1.87,1.23],[1.18,1.37]]);
  fastener(g,327,146.06,0,1.48,.73*i,nickel);

  for(const s of [-1,1])profile(g,maple,[[408+offset,58],[419,58],[425,66],[425,77],
    [422,78],[419,77],[419,69],[408+offset,63]],1.85,s*4.71,0,[422,75,1.79]);
  block(leaf,maple,411,61.15,0,12.6,6.5,10.98,.34);
  fastener(leaf,411,64.45,0,2.86,i*1.32,nickel);

  const eye=assembly(g,...button);
  eye.rotation.z=tilt;
  // Clear the moving rounded edge of the jack tender. Coordinates in
  // linkage.mjs describe the contact point inside that rounded end.
  pin(eye,cloth,0,1.18,2.21,0,4.55);
  spindle(eye,maple,0,2.19,0,[[0,-.1],[4.58,-.1],[4.58,3.63],[4.16,4.17],[0,4.17]]);
  pin(eye,brass,0,6.22,34.92,0,1.05);
  for(let k=0;k<5;k++)pin(eye,bronze,0,8+k*1.3,8.52+k*1.3,0,1.24,1.12,9);
  part(eye,new T.TorusGeometry(2.18,.69,6,14),brass,0,36.85,0).rotation.y=Math.PI/2;
}

// A thin strip of red cloth surrounds the upper flutes beneath the
// hammer flanges. Keep its seams at the support brackets.
function railFelt(g,i,z0,z1,cx,cy){
  const arc=r=>Array.from({length:17},(_,k)=>{
    const a=(k+4)*Math.PI/24;
    return [r*Math.cos(a),r*Math.sin(a)];
  });
  const section=[...arc(7.95),...arc(6.55).reverse()];
  const strip=profile(g,cloth,section,(z1-z0)*1000,500*(z0+z1));
  const p=strip.geometry.attributes.position;
  for(let j=0;j<p.count;j++){
    const {x,y}=railLine(i,p.getZ(j)===0?z0:z1);
    p.setXY(j,p.getX(j)+1000*x-462+cx,p.getY(j)+1000*y-190+cy);
  }
  strip.geometry.computeVertexNormals();
}

function tube(g,i,z0,z1,cx,cy,r){
  const pts=[],tri=[],n=48;
  const rings=i===20?[z0,-.18,-.15,-.14,-.13,-.12,-.11,-.10,z1]:[z0,z1];
  for(const [k,z]of rings.entries()){
    const {x,y}=railLine(i,z);
    if(k&&cx===306)railFelt(g,i,rings[k-1],z,cx,cy);
    for(let j=0;j<n;j++){
      const a=j*2*Math.PI/n,rr=r*(1+.056*Math.cos(8*a));
      pts.push(1000*x-462+cx+rr*Math.cos(a),1000*y-190+cy+rr*Math.sin(a),1000*z);
      if(k){
        const l=k*n+j,q=k*n+(j+1)%n;
        tri.push(l-n,q-n,q,l-n,q,l);
      }
    }
    if(!k||k===rings.length-1){
      const end=assembly(g,1000*x-462+cx,1000*y-190+cy,1000*z);
      end.rotation.x=k?Math.PI/2:-Math.PI/2;
      pin(end,bronze,0,-.29,.04,0,r*.98);
      pin(end,endGrain,0,.03,.13,0,r*.81);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pts,3));
  geo.setIndex(tri);geo.computeVertexNormals();part(g,geo,brass);
}

// Hangers drop between the banks and stand on the keyframe. At the
// bass break a single taller casting carries both sets of rail ends.
export function hangerZ(frames){
  const z=i=>frames[i].impact.z;
  return [z(0)-.0158,...[19,52,70].map(i=>(z(i)+z(i+1))*.5),z(87)+.016];
}
function hanger(g,z,k){
  const i=[0,20,52,70,87][k];
  const {x,y}=railLine(i,z);
  const h=assembly(g,1000*x-462,1000*y-190,1000*z);
  const foot=1000*(.692-y)+190;
  // The high-treble sticks finish their lateral jog under the front leg.
  const fore=Math.max(278,870-1000*x),aft=433;
  const top=k===1?149:145.6;
  const shaft=[[fore-9,foot+.74],[fore-9,foot+8],[fore-6,foot+9],[290,65],[288,91],[290,110],
    [294,top-9],[298,top-2],[304,top],[313,top-1],[317,top-5],[317,top-14],
    [307,top-30],[310,84],[321,65],[396,65],[407,k===1?68:65],[423,k===1?64:61],
    [424,48],[aft+7,foot+6],[aft+7,foot+.74],[aft-6,foot+.74],[416,31],[397,46],[372,51],
    [340,51],[322,46],[fore+8,foot+.74]];
  profile(h,bronze,shaft,8,0,.74);
  for(const end of [fore,aft]){
    block(h,bronze,end,foot+3.325,0,27,6.65,12.4,.72);
    fastener(h,end+(end===fore?-9:9),foot+6.65,0,2.94,k+.17,nickel);
  }
  for(const s of [-1,1]){
    if(k===0&&s<0||k===4&&s>0)continue;
    const note=sections[s<0?k-1:k][0],p=railLine(note,z);
    const socket=assembly(h,(p.x-x)*1000,(p.y-y)*1000,s*3.8);
    for(const [a,b,r]of seats){
      const boss=assembly(socket,a,b);
      boss.rotation.x=s*Math.PI/2;
      pin(boss,bronze,0,-1.3,1.6,0,r+2.65,r+2.65,24);
      pin(boss,brass,0,1.55,2.76,0,r+2.73,r+1.44,24);
    }
  }
  for(const s of [-1,1]){
    const boss=assembly(h,304,58,s*4.4);boss.rotation.x=s*Math.PI/2;
    fastener(boss,0,0,0,2.47,k*.46,nickel);
    // Cast fillets along the front standard and under the wippen rail.
    const outline=[[fore,foot+7],[301,56],[294,91],[297,top-9],[305,top-5]];
    const rib=points=>part(h,new T.TubeGeometry(new T.CatmullRomCurve3(
      points.map(([x,y])=>new T.Vector3(x,y,s*4.39))),30,1.24,8,false),brass);
    rib(outline);
    rib([[309,58],[338,58],[378,58],[407,55],[417,42],[aft,foot+7]]);
    if(k===0&&s<0||k===4&&s>0)for(const [a,b,r]of seats){
      const cap=assembly(h,a,b,s*4.4);cap.rotation.x=s*Math.PI/2;
      pin(cap,bronze,0,-.58,1.76,0,r+2.58,r+1.8,24);
      pin(cap,brass,0,1.75,2.32,0,r+1.81,r+1.03,24);
      pin(cap,endGrain,0,2.31,2.35,0,r*.85,r*.84,24);
      fastener(cap,0,2.36,0,2.37,a*.84);
    }
  }
}

export function hammerFrame(frames){
  const root=assembly(new T.Group());root.scale.setScalar(.001);
  const ends=hangerZ(frames);
  for(const [k,[i]]of sections.entries()){
    for(const [x,y,r]of seats)tube(root,i,ends[k]+.003,ends[k+1]-.003,x,y,r);
  }
  for(const [i,{impact:p,stackY}]of frames.entries()){
    const a=assembly(root,p.x*1000-462,stackY*1000-190,p.z*1000);a.scale.z=rankWidth;
    flange(a,(railLine(i,p.z).x-p.x)*1000,i);
  }
  for(const [k,z] of ends.entries())hanger(root,z,k);
  return root.parent;
}
