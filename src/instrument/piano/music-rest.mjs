import * as T from 'three';
import {block,part,group,black,satin,rod} from './parts.mjs';
import {repairCaps} from './triangulation.mjs';
import {mat} from '../materials.mjs';
import {deskTilt,musicPin,deskBack,deskFront,clevis,deskPoint,homeStop,armSpan,
  rackX,rackZ,braceZ,rackTop,rackCut,toothCount,rodR,rodY,foldedX,ledgeTop,
  tableBottom,tableTop,slideBottom,slideTop,track,railBottom} from './desk-plan.mjs';
import {screw,hinge,shank,bronze} from './desk.mjs';

const {PI}=Math;
function stock(g,shape,z,width,paint,name,r=0){
  const body=new T.ExtrudeGeometry(shape,{depth:width-2*r,bevelEnabled:r>0,
    bevelThickness:r,bevelSize:r,bevelSegments:2,curveSegments:8});
  const item=part(g,body,paint,0,0,z-width/2+r);item.name=name;return item;
}
function eye(shape,x,y,r){
  const p=new T.Path();p.absarc(x,y,r,0,2*PI,true);shape.holes.push(p);
}

function rack(g,z){
  // Keep the notched strips outboard of the high fork of the casting.
  const s=new T.Shape();
  s.moveTo(.448,.954);s.lineTo(.448,rackTop);
  for(let i=0;i<toothCount;i++){
    const x=rackX(i);
    s.lineTo(x-rackCut,rackTop);s.lineTo(x,rackTop-rackCut);s.lineTo(x+rackCut,rackTop);
  }
  s.lineTo(.606,rackTop);s.lineTo(.606,.954);s.closePath();
  stock(g,s,z,.015,satin,'Desk rack');
}

// A pair of captive pivot pins and eyes on each support. Both ends of
// the brace have a real bore and a rounded end beyond the centre line.
function strut(g,back,z,angle,heel){
  const [x,y]=clevis;
  block(back,hinge,deskBack+.001,y,z,.002,.046,.027,.0007).name='Desk bracket';
  for(const dy of [-.016,.016])screw(back,deskBack+.002,y+dy,z);
  const ear=new T.Shape();
  ear.moveTo(deskBack+.002,y-.0075);ear.lineTo(x,y-.0056);
  ear.absarc(x,y,.0056,-PI/2,PI/2,false);
  ear.lineTo(deskBack+.002,y+.0075);ear.closePath();
  eye(ear,x,y,.00292);
  for(const side of [-1,1])stock(back,ear,z+side*.0095,.0036,hinge,'Desk clevis');
  rod(back,shank,[x,y,z-.012],[x,y,z+.012],.00272,.00272,24).name='Brace pivot';
  const [u,v]=deskPoint(clevis,angle);
  const arm=group(g,u,v,z);
  arm.rotation.z=Math.atan2(heel.y-v,heel.x-u);
  const wood=new T.Shape();
  wood.moveTo(0,.00525);wood.absarc(0,0,.00525,PI/2,3*PI/2,false);
  wood.lineTo(armSpan,-.0057);wood.absarc(armSpan,0,.0057,-PI/2,PI/2,false);
  wood.closePath();
  eye(wood,0,0,.00329);eye(wood,armSpan,0,rodR+.00068);
  stock(arm,wood,0,.0138,black,'Desk brace',.00038);
}

function trestle(g,back,z){
  // The height of the eye is measured from the top of the fixed shelf.
  const [x,y]=musicPin,r=.0031;
  block(back,hinge,deskBack+.0009,.013,z,.0018,.022,.060,.00042).name='Hinge upright';
  block(g,hinge,x+.015,ledgeTop+.0009,z,.023,.0018,.060,.00047).name='Hinge foot';
  for(const dz of [-.022,0,.022]){
    screw(back,deskBack+.0018,.017,z+dz);
    screw(g,x+.018,ledgeTop+.0018,z+dz,'up');
  }
  rod(g,shank,[x,y,z-.0306],[x,y,z+.0306],.00136,.00136,18).name='Desk hinge pin';
  const ring=new T.Shape();ring.absarc(0,0,r,0,2*PI,false);eye(ring,0,0,.00148);
  for(let i=0;i<5;i++){
    const t=z+(i-2)*.012;
    const hub=group(g,x,y,t);
    stock(hub,ring,0,.01163,i%2?bronze:hinge,'Desk hinge eye');
    if(i%2)block(back,bronze,deskBack+.00092,.00253,t,.00184,.004,.01162,.00024);
    else block(hub,hinge,.00335,-.00293,0,.0056,.00155,.01162,.00023);
  }
}

function restBoard(g){
  const shape=new T.Shape();
  shape.moveTo(-.456,0);shape.lineTo(.456,0);
  // Short straight feet, hollow sides and a slightly rising centre.
  // The crest sits 21 mm above the shoulders and just above the ears.
  shape.lineTo(.456,.019);
  shape.bezierCurveTo(.456,.033,.435,.044,.435,.080);
  shape.bezierCurveTo(.435,.134,.479,.149,.479,.167);
  // Sample these two small radii separately from the metre-wide
  // arch. Tiny tangent ears would collapse on a 10 µm export grid.
  const corner=new T.QuadraticBezierCurve(new T.Vector2(.479,.196),
    new T.Vector2(.479,.2),new T.Vector2(.475,.2)).getPoints(8);
  for(const p of corner)shape.lineTo(p.x,p.y);
  shape.lineTo(.433,.2);shape.bezierCurveTo(.421,.2,.417,.18266,.395,.185);
  shape.quadraticCurveTo(0,.227,-.395,.185);
  shape.bezierCurveTo(-.417,.18266,-.421,.2,-.433,.2);
  for(const p of corner.reverse())shape.lineTo(-p.x,p.y);
  shape.lineTo(-.479,.167);
  shape.bezierCurveTo(-.479,.149,-.435,.134,-.435,.080);
  shape.bezierCurveTo(-.435,.044,-.456,.033,-.456,.019);
  shape.lineTo(-.456,0);
  const geo=new T.ExtrudeGeometry(shape,{depth:deskBack-deskFront-.0046,bevelSize:.0023,bevelThickness:.0023,
    bevelSegments:6,curveSegments:32});
  const o=part(g,repairCaps(geo),black,deskBack-.0023,-.0013);
  o.rotation.y=-PI/2;o.name='Desk panel';
}

// The end tables span the two rails. Run the broad bends at the player's
// end into a smaller radius at the back, with a continuous lacquer roll
// around both faces. The narrow lands below leave a shadow at the joint.
function endTable(g,side){
  const z=side*.5965,half=.1065,low=tableBottom,high=tableTop,edge=.0026;
  const pos=[],normals=[],indices=[];
  const steps=6,stride=2*(steps+1);
  for(let corner=0;corner<4;corner++){
    const front=corner===1||corner===2,r=front?.056:.0065;
    const x=front?.296+r:.618-r,w=(corner<2?1:-1)*(half-r);
    const arcs=front?16:8;
    for(let j=0;j<=arcs;j++){
      const angle=(corner+j/arcs)*PI/2,u=Math.cos(angle),v=Math.sin(angle);
      for(const top of [false,true])for(let k=0;k<=steps;k++){
        const t=(top?k:k-steps)*PI/(2*steps),c=Math.cos(t),s=Math.sin(t);
        const radius=r-edge+edge*c;
        pos.push(x+radius*u,(top?high-edge:low+edge)+edge*s,w+radius*v);
        normals.push(u*c,s,v*c);
      }
    }
  }
  const base=pos.length/3,top=base+1;
  pos.push(.457,low,0,.457,high,0);normals.push(0,-1,0,0,1,0);
  for(let a=0;a<base;a+=stride){
    const b=(a+stride)%base;
    indices.push(base,a,b,top,b+stride-1,a+stride-1);
    for(let k=0;k<stride-1;k++){
      const i=a+k,j=b+k;
      indices.push(i,i+1,j,j,i+1,j+1);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  geo.setIndex(indices);
  part(g,geo,black,0,0,z).name='Desk end table';

  // Each long edge also bears on a return above its runner. The upper
  // and lower faces already exist on the table and the supporting wood.
  function bearing(x,bottom,centre,width,depth,name){
    const land=new T.BoxGeometry(width,low-bottom,depth);
    const {normal}=land.attributes;
    land.setIndex(Array.from(land.index.array).filter(i=>!normal.getY(i)));
    land.clearGroups();
    part(g,land,black,x,(low+bottom)/2,centre).name=name;
  }
  bearing(.388,ledgeTop,z,.106,.184,'Desk table land');
  bearing(.612,ledgeTop,z,.0056,.184,'Desk table land');
  bearing(.527,railBottom,side*.686,.154,.021,'Desk table return');
}

// The back rail clears the bass strut and its screw boss. Cut the
// relief from below, leaving the top continuous under the folded panel.
function rearRail(g){
  const r=.0007,b=railBottom+r,t=ledgeTop-r;
  const s=new T.Shape();
  s.moveTo(-.701+r,b);s.lineTo(-.402,b);
  s.bezierCurveTo(-.389,b,-.391,.9754,-.376,.9754);
  s.lineTo(-.318,.9754);
  s.bezierCurveTo(-.304,.9754,-.306,.966,-.292,.966);
  s.lineTo(-.185,.966);s.bezierCurveTo(-.166,.966,-.17,b,-.15,b);
  s.lineTo(.701-r,b);s.lineTo(.701-r,t);s.lineTo(.49,t);
  s.bezierCurveTo(.456,t,.46,.9765,.43,.9765);
  s.lineTo(-.43,.9765);s.bezierCurveTo(-.46,.9765,-.456,t,-.49,t);
  s.lineTo(-.701+r,t);s.closePath();
  const geo=new T.ExtrudeGeometry(s,{depth:.012-2*r,bevelSize:r,bevelThickness:r,
    curveSegments:12,bevelSegments:4});
  repairCaps(geo).rotateY(-PI/2);
  part(g,geo,black,.618-r).name='Desk rear rail';
  const y=.9765+r;
  for(const z of [-.09,.09]){
    rod(g,mat('leather'),[.611,y,z],[.611,musicPin[1]-deskBack,z],.004,.0037,24)
      .name='Desk cushion';
  }
}

// The slips, their wear strips and screws remain in the case when the
// piano technician takes out the carriage. An outer fence guides each
// runner along the slip without catching the end of the ledge.
function slides(parent){
  const fixed=group(parent);fixed.name='Desk slides';
  fixed.userData.assembly='Case/Desk slides';
  const y=(slideBottom+slideTop)/2;
  for(const side of [-1,1]){
    block(fixed,satin,.473,y,side*.6965,.410,slideTop-slideBottom,.022,.001)
      .name='Desk slide';
    block(fixed,mat('leather'),.473,(slideTop+track)/2,side*.694,.402,track-slideTop,.014,.00032)
      .name='Desk lining';
    block(fixed,satin,.473,slideTop+.004,side*.7055,.402,.008,.004,.00065)
      .name='Desk guide';
    for(const x of [.29,.43,.649]){
      const q=group(fixed,x,y,side*.6855);q.rotation.y=side*PI/2;
      screw(q,0,0,0);
    }
  }
}

export function musicRest(parent,stop=homeStop){
  slides(parent);
  const rest=group(parent);rest.name='Music rest';
  rest.userData.assembly='Music desk and supports';
  for(const side of [-1,1]){
    block(rest,black,.465,(track+railBottom)/2,side*.686,.300,railBottom-track,.030,.0011)
      .name='Desk runner';
    endTable(rest,side);
  }
  block(rest,black,.381,(railBottom+ledgeTop)/2,0,.134,ledgeTop-railBottom,1.402,.0024)
    .name='Desk ledge';
  rearRail(rest);
  block(rest,black,.322,ledgeTop+.003,0,.010,.006,.974,.0019).name='Score lip';
  block(rest,mat('leather'),.3605,ledgeTop+.0007,0,.065,.0014,.968,.00041).name='Score lining';

  const folded=stop==='folded',angle=folded?PI/2:deskTilt(stop);
  const back=group(rest,...musicPin,0);
  back.name='Music panel';back.rotation.z=-angle;
  restBoard(back);
  for(const z of [-.339,0,.339])trestle(rest,back,z);

  // Join the props at their upper pivot. Separate lower pins ride the
  // teeth and leave the tall fork of the plate between the two props.
  const [x,y]=clevis,w=braceZ-.012;
  rod(back,shank,[x,y,-w],[x,y,w],.0023,.0023,24,true).name='Desk prop spindle';
  const heel=group(rest,folded?foldedX:rackX(stop),folded?rackTop+rodR:rodY);
  heel.name='Desk cross pin';
  for(const side of [-1,1]){
    rack(rest,rackZ*side);
    strut(rest,back,braceZ*side,angle,heel.position);
    const a=side*(braceZ-.008),b=side*(rackZ+.008);
    rod(heel,bronze,[0,0,a],[0,0,b],rodR,rodR,24).name='Desk heel pin';
    rod(heel,shank,[0,0,a],[0,0,a-side*.0017],.0047,.0041,24).name='Brace button';
  }
}
