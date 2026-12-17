// A lift-off keyslip and two removable keyblocks. The blind holes belong
// to the bed, the dowels and the V mortises travel with the slip. World m.
import * as T from 'three';
import {part,group,block,rod,black,satin,iron} from './parts.mjs';
import {repairCaps} from './triangulation.mjs';
import {axle,earZ as pivotZ} from './fallboard-plan.mjs';
import {cheekBlock,blockTop,plateSeat} from './keyblock.mjs';
import {turned} from './plate-hardware.mjs';
import {sweepGeometry} from './web.mjs';
import {mat} from '../materials.mjs';

const brass=mat('brass',0xb29465),nickel=mat('silver',0xbcb59e);
export const keyslipPins=[-.578,-.3,.012,.315,.578].map(z=>({x:.0138,z,r:.00236}));
export const earZ=.663;
export const railBottom=plateSeat;

// The player's side has a full bullnose, the narrow ledge under the
// lid only a small easing. The strip meets the mortised back at X 16.5.
function slipFront(){
  const rows=[],r=.85;
  for(const s of [-1,1])for(let k=0;k<=6;k++){
    const angle=Math.PI*(s>0?k:6-k)/12,d=r*(1-Math.cos(angle));
    const z=s*(706.5-r+r*Math.sin(angle)),ring=[];
    const roll=(x,y,r,q,n=6)=>{
      for(let j=0;j<=n;j++){
        const a=Math.PI*.5*(q+j/n);
        ring.push(new T.Vector3(x+(r-d)*Math.cos(a),y+(r-d)*Math.sin(a),z).multiplyScalar(.001));
      }
    };
    roll(15,680.5,1.5,-1);
    roll(15.1,723.6,1.4,0);
    roll(5.8,713.2,11.8,1,24);
    roll(-3.65,681.35,2.35,2);
    ring.push(ring[0]);rows.push(ring);
  }
  return sweepGeometry(rows,true,[0,rows.length-1],true);
}

function slip(g){
  // The front bead gives purchase just above the sill. The V is open
  // through the lower edge, leaving the entire front face uninterrupted.
  part(g,slipFront(),black).name='Keyslip';
  const back=new T.Shape();
  back.moveTo(-.704,.679);
  for(const z of [-earZ,earZ]){
    back.lineTo(z-.015,.679);
    back.lineTo(z-.0078,.698);
    back.bezierCurveTo(z-.0055,.705,z+.0055,.705,z+.0078,.698);
    back.lineTo(z+.015,.679);
  }
  back.lineTo(.704,.679);back.lineTo(.704,.7236);
  back.lineTo(-.704,.7236);back.closePath();
  const core=new T.ExtrudeGeometry(back,{depth:.016,bevelEnabled:false,curveSegments:8});
  core.rotateY(-Math.PI/2);
  part(g,core,satin,.0325).name='Mortised keyslip';
  for(const {x,z} of keyslipPins){
    rod(g,nickel,[x,.665,z],[x,.679,z],.00182,.002,18).name='Keyslip pin';
  }
}

function shoe(g,s){
  const z=earZ*s;
  // The fixing under the slip is independent of the swivel bearing.
  cheekBlock(g,s);
  rod(g,iron,[.029,.694,z],[.034,.694,z],.0038,.0038,20).name='Slip screw neck';
  rod(g,nickel,[.0265,.694,z],[.029,.694,z],.006,.0064,24).name='Slip screw';
  block(g,iron,.02645,.694,z,.0001,.0012,.0098).rotation.x=.6*s;

  const [x,y]=axle,station=s*pivotZ;
  const eye=new T.Shape();
  eye.moveTo(x-.0178,railBottom);eye.lineTo(x-.0178,railBottom+.0021);
  eye.quadraticCurveTo(x-.0178,railBottom+.003,x-.0168,railBottom+.003);
  eye.lineTo(x-.011,railBottom+.003);
  eye.bezierCurveTo(x-.0058,railBottom+.003,x-.0067,y-.002,x-.0067,y);
  eye.absarc(x,y,.0067,Math.PI,0,true);
  eye.bezierCurveTo(x+.0067,y-.002,x+.0058,railBottom+.003,x+.011,railBottom+.003);
  eye.lineTo(x+.0168,railBottom+.003);
  eye.quadraticCurveTo(x+.0178,railBottom+.003,x+.0178,railBottom+.0021);
  eye.lineTo(x+.0178,railBottom);eye.closePath();
  const bore=new T.Path();
  // Counter-clockwise inside the clockwise bearing. Keep the bore
  // circular even though the small foot needs fewer curve samples.
  for(let k=0;k<40;k++){
    const a=Math.PI*k/20;
    bore[k?'lineTo':'moveTo'](x+.00334*Math.cos(a),y+.00334*Math.sin(a));
  }
  bore.closePath();eye.holes.push(bore);
  const geo=new T.ExtrudeGeometry(eye,{depth:.0042,bevelEnabled:false,curveSegments:7});
  part(g,repairCaps(geo),brass,0,0,station-.0021).name='Fallboard bearing';
  for(const dx of [-.014,.014]){
    rod(g,nickel,[x+dx,.75257,station],[x+dx,.75311,station],.00188,.00166,20);
    block(g,iron,x+dx,.75313,station,.00251,.00008,.00036).rotation.y=s*.7+dx*40;
  }
  // Two domed rubber buttons on the removable blocks support the
  // moving face. At closure the rolled lip still clears the keyslip.
  const dome=turned([[0,0],[4.81,0],[4.92,.03],[5,.105],[5.05,.25],[5,.54],[4.87,.86],
    [4.56,1.28],[4.16,1.64],[3.56,2.05],[2.9,2.38],[2.1,2.58],[1.12,2.7],[0,2.7]]);
  part(g,dome,mat('black',0x24201f),.058,blockTop,s*.68).name='Fallboard cushion';
}

export function keyslip(parent){
  const set=group(parent);
  set.name='Keyslip and end blocks';
  set.userData.assembly='Case/Removable keyslip and blocks';
  slip(set);
  for(const s of [-1,1])shoe(set,s);
  set.traverse(o=>{if(o.isMesh)o.userData.train='blocks';});
}
