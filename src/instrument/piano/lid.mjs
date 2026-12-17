import * as T from 'three';
import {mat} from '../materials.mjs';
import {part,block,group,rod,bead,iron} from './parts.mjs';
import {caseFace,offsetRim} from './case-plan.mjs';
import {pitch,pinY,pinZ,lift,board,roll,margin,foldX,foldRise,seam} from './lid-plan.mjs';
import {stays} from './stays.mjs';
import {lidEye} from './waist.mjs';
import {lidHinges,foldingHinge} from './hinges.mjs';
const {sin,cos,PI}=Math;

// The edge of the lid has two rolled corners. Continuous radial normals
// carry a reflection of the spots around the tail as the observer moves.
function roundedLid(g,outline,name,cx,cz){
  const finish=mat('lid');
  const r=roll,H=board;
  const n=outline.length;
  const profile=[];
  for(const face of [1,-1])for(let j=0;j<=6;j++){
    const t=(face>0?j:6-j)*PI/12;
    profile.push([r*sin(t),face>0?H-r+r*cos(t):r-r*cos(t),sin(t),face*cos(t)]);
  }
  const points=[],normals=[],index=[],rings=[];
  for(const [i,p] of outline.entries()){
    const prev=outline[(i+n-1)%n],next=outline[(i+1)%n];
    const d1=p.clone().sub(prev).normalize(),d2=next.clone().sub(p).normalize();
    const start=Math.atan2(-d1.x,d1.y),end=Math.atan2(-d2.x,d2.y);
    const delta=Math.atan2(sin(end-start),cos(end-start));
    const sharp=Math.abs(delta)>.71;
    const count=sharp?6:0;
    for(let j=0;j<=count;j++){
      const theta=start+(sharp?j/count:.5)*delta;
      const x=cos(theta),z=sin(theta);
      const edge=[];
      for(const [d,y,h,k] of profile){
        // On the axis of a round corner all polar samples share one
        // position. Reuse it so no zero-area faces enter the BVH.
        if(d===0&&j){edge.push(rings.at(-1)[edge.length]);continue;}
        edge.push(points.length/3);
        points.push(p.x+x*d,y,p.y+z*d);normals.push(h*x,k,h*z);
      }
      rings.push(edge);
    }
  }
  for(let i=0;i<rings.length;i++){
    const a=rings[i],b=rings[(i+1)%rings.length];
    for(let j=0;j<a.length-1;j++){
      if(a[j]!==b[j])index.push(a[j],b[j],a[j+1]);
      if(a[j+1]!==b[j+1])index.push(a[j+1],b[j],b[j+1]);
    }
  }
  // Both boards have a point with a clear line to every edge. A fan
  // from that point avoids slivers along the near-straight spine when
  // coordinates are rounded to the packer's 10 micrometre grid.
  const centre=points.length/3;
  points.push(cx,H,cz,cx,0,cz);normals.push(0,1,0,0,-1,0);
  for(let i=0;i<rings.length;i++){
    const a=rings[i],b=rings[(i+1)%rings.length];
    if(a[0]!==b[0])index.push(centre,b[0],a[0],centre+1,a.at(-1),b.at(-1));
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  geo.setIndex(index);
  part(g,geo,finish).name=name;
}

// Compressible buttons register on the top flat. The folded fly rests
// on two more, inside the returning curve of the main board.
function button(g,x,y,z,h){
  rod(g,mat('leather'),[x,y,z],[x,y-h,z],.0089,.0079,24).name='Lid button';
}

function frontLeaf(g){
  const fly=group(g,foldX,board+foldRise);
  fly.name='Fly pivot';
  // Built folded. A half turn about Z puts the two undersides in one
  // plane. The two eased edges have an equal reveal on either side.
  const x0=seam+roll,x1=foldX-.171-roll,z=caseFace+margin-roll;
  const panel=group(fly,0,foldRise);
  roundedLid(panel,[[x0,-z],[x1,-z],[x1,z],[x0,z]].map(p=>new T.Vector2(...p)),'Fly lid',(x0+x1)/2,0);
  for(const side of [-1,1]){
    button(panel,foldX-.25,board+2*lift,side*.739,2*lift);
    button(panel,foldX-.226,0,side*.512,2*foldRise);
  }
  // Front rail fits between the cheeks when unfolded.
  const x=foldX-.198,plated=mat('silver',0xe5dcc8);
  block(panel,mat('lid'),x,board+.005,0,.034,.01,1.372,.0038).name='Fly rail';
  for(let i=0;i<6;i++){
    const u=(i-2.5)*.259;
    rod(panel,iron,[x,board+.0097,u],[x,board+.01023,u],.0062,.0058,24);
    bead(panel,plated,x,board+.0102,u,.00513,.00073,.00513);
    block(panel,iron,x,board+.01087,u,.008,.00023,.001).rotation.y=.139+1.347*i;
  }
  foldingHinge(g,fly);
}

export function lid(g){
  const hinge=group(g,0,pinY,pinZ);
  hinge.name='Open lid';
  hinge.rotation.x=-pitch;
  const panel=group(hinge,0,lift,-pinZ);
  panel.name='Lid underside';
  // Offset the same smoothed bend as the rim along its normals. The
  // final roll brings every edge out to the same 3 mm overhang.
  const edge=offsetRim(.7735-caseFace-margin+roll,foldX+seam+roll);
  roundedLid(panel,edge,'Rolled lid',1.22,-.25);
  for(const p of offsetRim(.025,.669).filter((_,i)=>!(i%136)))
    button(panel,p.x,0,p.y,2*lift);
  button(panel,.669,0,.7485,2*lift);
  frontLeaf(panel);
  lidHinges(g,panel);
  stays(g,panel);
  lidEye(panel);
}
