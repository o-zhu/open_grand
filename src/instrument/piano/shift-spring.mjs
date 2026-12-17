// The treble spring returns the frame. Its two turned-in toes bear on
// the maple runner. A clamped middle stays on the cheek as the frame
// slides or is withdrawn. Metres, with +Z toward the treble cheek.
import * as T from 'three';
import {block,group,part,rod,iron} from './parts.mjs';
import {mat} from '../materials.mjs';
import {register} from '../register.mjs';
import {hangerZ} from '../hammer-frame.mjs';

import {springShape} from './trap-motion.mjs';

const steel=mat('iron',0x46505c),bright=mat('silver',0xada8a0);
const {axis,root,free}=springShape,turn=.0069;
const wall=.70750,seat=.7069,thick=.00208,centre=.686;
const width=.01270,lip=.00012;
const toe=root+free,length=toe+turn;
const side=hangerZ(Array.from({length:88},(_,i)=>register(i))).at(-1)+.0155;

// Stock comparable to Schaff 959. Bend radii, toe length and the
// unloaded set are estimates. The body is eased into two short returns.
export function shiftSpring(parent){
  const support=group(parent);
  support.name='Keyframe spring';
  support.userData.assembly='Case/Una corda return spring';
  block(support,iron,axis,centre,(seat+wall)/2,.024,.012,wall-seat,.00012).name='Spring seat';
  const count=30;
  const stations=[-length,-toe-turn*.75,-toe-turn*.5,-toe-turn*.25];
  for(let i=count;i>=0;i--)stations.push(-root-free*i/count);
  stations.push(...stations.slice().reverse().map(x=>-x));
  const vertices=[],normals=[],indices=[],section=[];
  for(let k=0;k<4;k++)for(let i=0;i<=4;i++){
    const a=(k+i/4)*Math.PI/2,ny=Math.cos(a),nz=Math.sin(a);
    const y=(k===0||k===3?1:-1)*(width/2-lip)+ny*lip;
    const z=(k<2?thick-lip:lip)+nz*lip;
    section.push({y,z,ny,nz});
  }
  const n=section.length;
  for(const x of stations){
    const d=Math.abs(x),u=T.MathUtils.clamp((d-root)/free,0,1);
    const rise=u*u*(3-2*u),t=Math.max(0,(d-toe)/turn);
    const z=T.MathUtils.lerp(seat-thick,side,rise)+.00155*t*t;
    const slope=Math.sign(x)*((side-seat+thick)*6*u*(1-u)/free+.0031*t/turn);
    const base=vertices.length/3;
    for(const [i,q] of section.entries()){
      vertices.push(axis+x,q.y,z+q.z);
      normals.push(...new T.Vector3(-slope*q.nz,q.ny,q.nz).normalize());
      const a=base+i,b=base+(i+1)%n;
      if(base)indices.push(a-n,b-n,a,b-n,b,a);
    }
  }
  for(const s of [-1,1]){
    const start=s<0?0:n*(stations.length-1),j=vertices.length/3;
    for(let i=0;i<n;i++){
      const k=(start+(s<0?n-1-i:i))*3;
      vertices.push(...vertices.slice(k,k+3));normals.push(s,0,0);
      if(i>1)indices.push(j,j+i-1,j+i);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  geo.setIndex(indices);
  const leaf=part(support,geo,steel,0,centre,0);
  leaf.name='Double-ended shift spring';
  leaf.userData.motion=[16,0];
  for(const s of [-1,1]){
    const x=axis+s*.0072,z=seat-thick;
    rod(support,iron,[x,centre,z],[x,centre,z-.00049],.00346,.00346,28).name='Shift spring washer';
    rod(support,bright,[x,centre,z-.00049],[x,centre,z-.00166],.00311,.00266,28).name='Shift spring screw';
    block(support,iron,x,centre,z-.00169,.00475,.00066,.000066).rotation.z=.23*s+.5;
  }
  support.traverse(o=>{if(o.isMesh)o.userData.train='bed';});
}
