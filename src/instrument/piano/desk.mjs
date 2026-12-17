// The nameboard turns on the two removable keyblocks. The upper
// lock rail stays fixed under the front leaf of the lid.
import * as T from 'three';
import {block,group,part,rod,black,satin,iron} from './parts.mjs';
import {mat} from '../materials.mjs';
import {repairCaps} from './triangulation.mjs';
import {axle,lean,endZ,earZ,wing,fixingU,fixingV} from './fallboard-plan.mjs';
import {coverStock} from './fallboard-stock.mjs';
import {plateSeat} from './keyblock.mjs';
const hinge=mat('brass',0xc9a45b),bronze=mat('bronze',0xbf935a);
const shank=mat('silver',0xbaac92),blued=mat('iron',0x373638);

function screw(g,x,y,z,axis){
  const a=group(g,x,y,z);
  if(axis==='up')a.rotation.z=Math.PI/2;
  else if(axis==='front')a.rotation.z=Math.PI;
  rod(a,bronze,[-.00048,0,0],[.00016,0,0],.00218,.00196,12);
  rod(a,shank,[.00007,0,0],[.00051,0,0],.00181,.00159,12);
  const slot=block(a,iron,.00054,0,0,.00021,.00047,.00242);
  slot.rotation.x=z*118.+x*43.;
}

const {PI}=Math;
function oval(shape,x,r,run){
  shape.moveTo(x+r,-run);
  shape.lineTo(x+r,run);
  shape.absarc(x,run,r,0,PI,false);
  shape.lineTo(x-r,-run);
  shape.absarc(x,-run,r,PI,2*PI,false);
  shape.closePath();
  return shape;
}

// A separate stretcher behind the moving leaf. The overhanging cap
// carries the keeper, which stays put throughout the fallboard swing.
function stretcher(g){
  const fixed=group(g);
  fixed.name='Stretcher';fixed.userData.assembly='Case/Lock rail';
  const s=new T.Shape();
  s.moveTo(.2325,.764);
  s.quadraticCurveTo(.2325,.76,.2353,.76);
  s.lineTo(.238,.76);
  s.quadraticCurveTo(.2403,.76,.2403,.764);
  s.lineTo(.2403,.902);
  s.bezierCurveTo(.2403,.918,.253,.919,.253,.935);
  s.lineTo(.253,.964);
  s.lineTo(.2325,.964);
  s.closePath();
  const timber=new T.ExtrudeGeometry(s,{depth:1.415,bevelEnabled:false,curveSegments:11});
  part(fixed,timber,satin,0,0,-.7075).name='Stretcher web';
  // The heel swings through the space in front of the stretcher.
  // Step the rail down onto the cheek blocks, then return between
  // them below the sweep, above the key sticks, to close the sightline.
  block(fixed,satin,.22875,plateSeat+.009,0,.0075,.018,1.415).name='Stretcher foot';
  block(fixed,satin,.21875,plateSeat-.0013,0,.0275,.0026,1.236).name='Stretcher return';
  const cap=new T.Shape();
  const x=.207;
  cap.moveTo(.1895,-.70626);
  cap.lineTo(.253,-.70626);cap.lineTo(.253,.70626);
  cap.lineTo(.1895,.70626);cap.closePath();
  cap.holes.push(oval(new T.Path(),x,.01135,.04995));
  const layer=(shape,finish,low,high,round,name)=>{
    const geo=new T.ExtrudeGeometry(shape,{depth:high-low-2*round,bevelEnabled:round>0,
      bevelThickness:round,bevelSize:round,bevelSegments:6,curveSegments:20});
    geo.rotateX(-PI/2);
    return part(fixed,geo,finish,0,low+round,0).name=name;
  };
  layer(cap,black,.964,.976,.00124,'Stretcher cap');

  // Recessed brass, a real opening through its centre and a dark
  // pocket below it. The short sides follow the radius of the plate.
  const keeper=oval(new T.Shape(),x,.00983,.04995);
  keeper.holes.push(oval(new T.Path(),x,.00397,.01045));
  layer(keeper,hinge,.97418,.97604,.00014,'Lock strike');
  layer(oval(new T.Shape(),x,.010095,.04995),iron,.965,.9668,0,'Keeper pocket');
  const liner=oval(new T.Shape(),x,.010095,.04995);
  liner.holes.push(oval(new T.Path(),x,.00456,.01057));
  layer(liner,blued,.9668,.97418,0,'Keeper lining');
  for(const z of [-.04995,.04995])screw(fixed,x,.97595,z,'up');
  fixed.traverse(o=>{if(o.isMesh)o.userData.train='blocks';});
}

// Offset the trunnion on a short brass strap so the nose can line up
// with the case when shut. The strap and the two screws rotate with the
// end grain. Only the pierced bearing on the keyblock stays put.
function swivel(frame,sign){
  const mount=group(frame,...axle,0);
  mount.rotation.z=-lean;
  const land=new T.Shape(),r=.00505;
  land.moveTo(0,-r);
  land.lineTo(fixingV,-r);
  land.absarc(fixingV,0,r,-PI/2,0,false);
  land.lineTo(fixingV+r,fixingU[1]);
  land.absarc(fixingV,fixingU[1],r,0,PI,false);
  land.lineTo(fixingV-r,.010);
  land.bezierCurveTo(fixingV-r,.0058,.0048,r,0,r);
  land.absarc(0,0,r,PI/2,3*PI/2,false);
  for(const u of fixingU){
    const hole=new T.Path();
    hole.absarc(fixingV,u,.00147,0,2*PI,true);
    land.holes.push(hole);
  }
  const form=new T.ExtrudeGeometry(land,{depth:wing,bevelEnabled:false,curveSegments:12});
  repairCaps(form);
  part(mount,form,bronze,0,0,sign>0?endZ:-endZ-wing).name='Trunnion strap';
  const z=sign*(endZ+wing);
  for(const u of fixingU){
    rod(mount,shank,[fixingV,u,sign*(endZ-.010)],[fixingV,u,z],.00118,.00123,24)
      .name='Strap fixing';
    rod(mount,bronze,[fixingV,u,z],[fixingV,u,z+sign*.00033],.00221,.00191,28);
    block(mount,iron,fixingV,u,z+sign*.00034,.0036,.00034,.00004).rotation.z=.4-27*u;
  }
  const back=sign*(earZ+.0021);
  rod(mount,shank,[0,0,z],[0,0,back],.003,.003,36).name='Fallboard trunnion';
  rod(mount,bronze,[0,0,back],[0,0,back+sign*.00056],.00422,.00378,32).name='End washer';
}

export function nameboard(g){
  stretcher(g);
  const frame=group(g);
  frame.name='Fallboard';frame.userData.assembly='Case/Fallboard and cheeks';
  const [x,y]=axle;
  const leaf=part(frame,coverStock(),black,x,y);
  leaf.name='Nameboard';
  leaf.rotation.z=-lean;
  for(const sign of [-1,1])swivel(frame,sign);
}
export {screw,hinge,shank,bronze};
