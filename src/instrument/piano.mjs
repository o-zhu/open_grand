// Concert grand in the recital setting, 274 cm from rail to tail.
// Local x goes from the front rail to the tail, z bass to treble, y up.
// These are original splines and solids, not a scanned or downloaded piano.
import {block,rod,part,group,iron} from './piano/parts.mjs';
import { musicRest } from './piano/music-rest.mjs';
import { nameboard } from './piano/desk.mjs';
import { lid } from './piano/lid.mjs';
import { keyboard } from './piano/keyboard.mjs';
import { contour } from './piano/case-plan.mjs';
import { casework } from './piano/case.mjs';
import { shiftSpring } from './piano/shift-spring.mjs';
import { keybed } from './piano/keybed.mjs';
import { keyslip } from './piano/keyslip.mjs';
import { legs } from './piano/legs.mjs';
import { pedals } from './piano/lyre.mjs';
import { underBoard } from './piano/foundation.mjs';
import { plate } from './piano/plate.mjs';
import * as T from 'three';
import { mat } from './materials.mjs';
const {sin,cos,PI}=Math;
// Keybed at 679 mm. The middle of the plain scale is roughly 194 mm
// above it. Keep the board, casting and the entire scale registered.
import {plateLift as lift} from './piano/plate-bores.mjs';

function body(g){
  casework(g);
  underBoard(g);
  keybed(g);
  shiftSpring(g);
  keyslip(g);
  for(const s of [-1,1]){
    // Fasteners pick up a row of points along the bottom of the cheek.
    for(const x of [.052,.181,.31,.439,.569,.70,.81]){
      rod(g,mat('silver',0x958b78),[x,.63,.775*s],[x,.63,.7772*s],.0026,.002,8);
      block(g,iron,x,.63,.7772*s,.0029,.00063,.00042).rotation.z=2.29*x;
    }
  }
  musicRest(g);
  nameboard(g);
  keyboard(group(g,0,.009,0));
}
function roundedLoops(g,m,levels,steps=4){
  // (height, half-width, half-depth, corner radius, x offset, z offset)
  const circle=4*(steps+1),pos=[],normals=[],idx=[];
  for(let j=0;j<levels.length;j++){
    const [y,w,d,r,x=0,z=0]=levels[j];
    const lo=levels[Math.max(j-1,0)],hi=levels[Math.min(j+1,levels.length-1)];
    for(let k=0;k<circle;k++){
      const c=Math.floor(k/(steps+1)),t=(c+k%(steps+1)/steps)*PI*.5;
      const s=c===0||c===3?1:-1,b=c<2?1:-1;
      const dx=cos(t),dz=sin(t);
      const ax=s*(w-r)+dx*r,az=b*(d-r)+dz*r;
      const dy=hi[0]-lo[0],rise=(hi[1]-lo[1])*Math.abs(dx)+(hi[2]-lo[2])*Math.abs(dz);
      const n=new T.Vector3(dx*dy,-rise,dz*dy).normalize();
      pos.push(x+ax,y,z+az);normals.push(n.x,n.y,n.z);
      const a=j*circle+k,i=j*circle+(k+1)%circle;
      if(j>0)idx.push(a-circle,a,i,i,i-circle,a-circle);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));geo.setIndex(idx);
  return part(g,geo,m);
}
export function buildPiano(){
  const g=new T.Group();g.name='Concert grand · 274 cm';
  body(g);
  const works=group(g,0,lift,0);works.name='Scale and plate';
  plate(works,contour);lid(g);legs(g,roundedLoops);
  pedals(group(g,.089,0,.023),roundedLoops);
  return g;
}
