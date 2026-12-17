import * as T from 'three';
import {register} from './register.mjs';
import {plateSeat} from './piano/belly-datum.mjs';
import {rimBores} from './piano/plate-bores.mjs';
import {axle,postArm,postBias,bankX} from './piano/trap-motion.mjs';

export const displacement={slide:-1.176,drawer:.49,braces:.457,panel:.867,harp:1.336,dampers:1.651};

export function post(i){
  const z=register(i).impact.z+postBias;
  return [bankX(axle[0]-postArm,z),z];
}

// Follow real bolt centres and the ends of three removable damper wires.
// All endpoints are in metres. The guides follow individual keys and
// partial pedal travel even while the stack is separated.
export function alignment(){
  const {slide,drawer,braces,harp,dampers}=displacement;
  const p=[];
  for(const i of [1,6,12]){
    const {x,z}=rimBores[i];
    p.push(x,plateSeat+braces,z,x,plateSeat+harp,z);
  }
  const wires=[0,49,70].map(i=>{
    const [x,z]=post(i),j=p.length/3;
    p.push(x,.749,z,x,.745+dampers,z);
    return {i,j};
  });
  const joints=p.length/3;
  for(const z of [-.606,.606])p.push(.556+slide,.693+drawer,z,.556,.693,z);
  const geometry=new T.BufferGeometry();
  const pos=new T.Float32BufferAttribute(p,3);
  geometry.setAttribute('position',pos);
  const material=new T.LineDashedMaterial({color:0xffcf8f,dashSize:.018,gapSize:.012,
    depthWrite:false,toneMapped:false,transparent:true,opacity:.52});
  const lines=new T.LineSegments(geometry,material);
  lines.name='Alignment';lines.computeLineDistances();lines.visible=false;
  lines.update=(notes,travel)=>{
    for(const {i,j} of wires){
      const d=.005*notes[4*i+1];
      pos.setY(j,.749+d);pos.setY(j+1,.745+dampers+d);
    }
    for(let i=0;i<2;i++)pos.setZ(joints+2*i,(i?1:-1)*.606+travel*.001);
    pos.needsUpdate=true;
  };
  return lines;
}

// The right pedal, pivot, spring and pitman already exist in the instrument.
// Share their vertex attributes, baked light, motion and material. Only the
// list of visible triangles differs when the lyre is taken out of the way.
export function sustainBench(pedals){
  const {attributes,index}=pedals.geometry,g=new T.BufferGeometry();
  for(const [key,value] of Object.entries(attributes))g.setAttribute(key,value);
  const path=[];
  for(let j=0;j<index.count;j+=3){
    if(attributes.tags.getW(index.getX(j))%128!==2)continue;
    path.push(index.getX(j),index.getX(j+1),index.getX(j+2));
  }
  g.setIndex(path);
  const arm=new T.Mesh(g,pedals.material);
  arm.visible=false;arm.name='Sustain pedal';
  return arm;
}
