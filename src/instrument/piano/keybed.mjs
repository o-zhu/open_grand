// The action rests on the upper surface of a vented spruce bed. Keep the
// exterior apron separate. In particular no decorative skin spans a bore.
import * as T from 'three';
import {toCreasedNormals} from 'three/addons/utils/BufferGeometryUtils.js';
import Delaunator from 'delaunator';
import {block,group,part,rod,filled,black,satin,iron} from './parts.mjs';
import {mat} from '../materials.mjs';
import {backAction} from './back-action.mjs';
import {ports} from './trap-motion.mjs';
import {offsetRim} from './case-plan.mjs';
import {shoulder,soffit} from './joinery.mjs';
import {register} from '../register.mjs';
import {frontGlides} from '../keyframe.mjs';
import {hangerZ} from '../hammer-frame.mjs';
import {guidePlates,shiftStop} from './keyblock.mjs';
import {keyslipPins} from './keyslip.mjs';

const underside=.63455,top=.679;
const birch=mat('spruce',0xd7ae78),maple=mat('oak',0xc49660);
const steel=mat('silver',0x958b78);

function rail(g,name,material,x0,x1,z0,z1,y0,y1,bores=ports){
  // Bearing and clearance dimensions are in world metres. Reject a bore
  // divided by a glue joint. The port in a stretcher must also be free.
  const holes=[];
  const outline=new T.Shape([
    [x0,z0],[x1,z0],[x1,z1],[x0,z1]
  ].map(p=>new T.Vector2(...p)));
  for(const {x,z,r} of bores){
    const inside=Math.min(x-x0,x1-x,z-z0,z1-z);
    if(inside<=-r)continue;
    if(inside<r)throw Error(name+' intersects the edge of a bore');
    holes.push({x,z,r});
    const hole=new T.Path();
    hole.absarc(x,z,r,0,2*Math.PI,true);outline.holes.push(hole);
  }
  if(y1===top){
    part(g,deck(x0,x1,z0,z1,y0,y1,holes),material).name=name;
    return;
  }
  const geo=new T.ExtrudeGeometry(outline,{depth:y1-y0,bevelEnabled:false,curveSegments:12});
  geo.rotateX(Math.PI/2);
  part(g,geo,material,0,y1).name=name;
}

// The exposed rail tops receive shadows from the case and back action.
// Give them a 20 mm sampling grid so the shading beside a small circular
// opening does not run in a long triangle across the entire keybed.
function deck(x0,x1,z0,z1,y0,y1,holes){
  const p=[],n=[],faces=[],points=[],loops=[],empty=new Set();
  const add=(x,z)=>points.push([x,z])-1;
  const mx=Math.ceil((x1-x0)/.020),mz=Math.ceil((z1-z0)/.020);
  const x=i=>T.MathUtils.lerp(x0,x1,i/mx),z=j=>T.MathUtils.lerp(z0,z1,j/mz);
  const rim=[];
  for(let i=0;i<mx;i++)rim.push(add(x(i),z0));
  for(let j=0;j<mz;j++)rim.push(add(x1,z(j)));
  for(let i=mx;i>0;i--)rim.push(add(x(i),z1));
  for(let j=mz;j>0;j--)rim.push(add(x0,z(j)));
  loops.push(rim);
  for(const {x,z,r} of holes){
    empty.add(add(x,z));
    loops.push(Array.from({length:24},(_,i)=>{
      const a=-Math.PI*i/12;
      return add(x+r*Math.cos(a),z+r*Math.sin(a));
    }));
  }
  for(let i=1;i<mx;i++)for(let j=1;j<mz;j++){
    const u=x(i),v=z(j);
    if(!holes.some(h=>Math.hypot(h.x-u,h.z-v)<h.r+.002))add(u,v);
  }
  // The centre of each bore generates exactly its fan of 24 triangles.
  // Discard those faces and connect the two skins with closed walls.
  const {triangles}=Delaunator.from(points);
  const index=points.map(([x,z],i)=>{
    if(empty.has(i))return;
    p.push(x,y1,z,x,y0,z);n.push(0,1,0,0,-1,0);
    return p.length/3-2;
  });
  let removed=0;
  for(let i=0;i<triangles.length;i+=3){
    const a=index[triangles[i]],b=index[triangles[i+1]],c=index[triangles[i+2]];
    if(a===undefined||b===undefined||c===undefined){removed++;continue;}
    faces.push(a,b,c,a+1,c+1,b+1);
  }
  if(removed!==24*holes.length)throw Error('Open keybed port');
  for(const loop of loops)for(const [i,j] of loop.entries()){
    const [x,z]=points[j],[u,v]=points[loop[(i+1)%loop.length]];
    const d=Math.hypot(u-x,v-z),k=p.length/3;
    p.push(x,y0,z,x,y1,z,u,y1,v,u,y0,v);
    for(let j=0;j<4;j++)n.push((v-z)/d,0,(x-u)/d);
    faces.push(k,k+1,k+2,k,k+2,k+3);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(n,3));
  geo.setIndex(faces);
  return geo;
}

// The black apron projects beyond the rear bearer only across the fan
// of braces. Its upper step seats first on the heel, then on the five
// brace ends. Keep the bearer itself intact for the two lyre stays.
function rearApron(g){
  const bottom=.5975,heel=.624,end=shoulder+.064;
  const radius=.072,round=.002,start=.815+round;
  const bass=-.622,treble=-.036;
  const cove=(z,side)=>Array.from({length:17},(_,i)=>{
    const t=Math.PI*i/32;
    return new T.Vector2(start+.006+radius*(1-Math.cos(t)),z+side*radius*(1-Math.sin(t)));
  });
  const outline=[new T.Vector2(start,bass-radius),...cove(bass,-1),
    new T.Vector2(end,bass),new T.Vector2(end,treble),...cove(treble,1).reverse(),
    new T.Vector2(start,treble+radius)];
  const apron=filled(g,satin,outline,bottom,heel-bottom,round);
  apron.name='Keybed rear apron';
  // Average only across the coves. Work in mm so the normal utility
  // can distinguish both edges of the 2 mm roundover.
  toCreasedNormals(apron.geometry.scale(1000,1000,1000),.22).scale(.001,.001,.001);
  const fillet=.0016;
  const step=[[shoulder+fillet,bass],[end-fillet,bass],[end-fillet,treble],[shoulder+fillet,treble]];
  filled(g,satin,step.map(p=>new T.Vector2(...p)),heel,soffit-heel,fillet).name='Apron bearing';
}

function bedStock(g){
  // Freely joined rails with a narrow visible line at the meeting edges.
  // The upper face and internal space are different widths. A birch strip
  // runs along each lower joint. The vent grooves open at the back.
  const edges=[-.7075,-.556,-.466,-.396,-.271,-.172,-.086,.026,.115,
    .211,.297,.377,.478,.566,.7075];
  // Maple sockets under the actual glides. Centre the bearing across
  // the 2.55 mm span of the two extreme positions of the keyboard.
  const ends=hangerZ(Array.from({length:88},(_,i)=>register(i)));
  // Nominal balance screw seats, in the stationary bed. Verify the
  // actual five moving glide rings against these seats after the bake.
  const balance=[[.3644,-.6484],[.3527,-.3466],[.326,.1340],[.3185,.399],[.3108,.6526]];
  const caps=[...balance,...ends.map(z=>[.593,z]),...frontGlides.map(z=>[.061,z*.001])]
    .map(([x,z])=>({x,z:z+.001275,r:.0102}));
  for(const {x,z,r} of caps)
    rod(g,maple,[x,.647,z],[x,top,z],r,r,24).name='Maple plug';
  const tones=[0xe3bb87,0xe7c08a,0xe5be8c,0xdfb681,0xe2bb86];
  for(let i=1;i<edges.length;i++){
    const a=edges[i-1],b=edges[i],z=(a+b)/2;
    const stock=mat('spruce',tones[i%tones.length]);
    rail(g,'Spruce keybed rail '+i,stock,.034,.747,a+.00009,b-.00009,.647,top,[...caps,...ports]);
    rail(g,'Vented birch web',birch,.034,.747,a+.004,b-.004,.637,.647);
    rail(g,'Ebonised underside',satin,.034,.747,a,b,underside,.637);
    if(i>1){
      block(g,maple,.370,.657,a,.671,.005,.00019).name='Keybed spline';
      block(g,birch,.382,.642,a,.696,.010,.0035).name='Birch divider';
    }
  }
  // Keep the glossy case outside the working area. These side landings
  // carry the two front legs. The rear blocks pick up the lyre stays.
  rail(g,'Keyslip seating',maple,.003,.034,-.7075,.7075,.658,.679,keyslipPins);
  block(g,black,.0015,.6595,0,.003,.039,1.415,.00085).name='Keyslip sill';
  block(g,satin,.0185,.649,0,.031,.018,1.415).name='Keyslip bearer';
  block(g,black,.017,.6255,0,.034,.029,1.415,.003).name='Keybed front apron';
  block(g,satin,.0845,.616025,0,.101,.03705,1.415,.003).name='Front apron backing';
  for(const s of [-1,1]){
    // The removable end blocks are fastened from below.
    rod(g,iron,[.103,.59745,s*.664],[.103,.5968,s*.664],.011,.011,28).name='Keyblock washer';
    rod(g,steel,[.103,.5968,s*.664],[.103,.594,s*.664],.008,.0074,26).name='Keyblock screw';
    block(g,iron,.103,.59392,s*.664,.00142,.00016,.0125).rotation.y=s*1.28;
    block(g,black,.4075,.6255,s*.742,.815,.029,.069,.0035).name='Keybed side apron';
    block(g,black,.4075,.609,s*.766,.815,.004,.017,.0017).name='Skirt moulding';
    block(g,satin,.446,.60425,s*.664,.602,.0135,.184,.002).name='Leg bearer';
    block(g,satin,.446,.622775,s*.638,.602,.02355,.132,.002).name='Bearer spacer';
    // Small crossbearers against the underside, with through-fasteners.
    const z=s*.421;
    block(g,satin,.431,.616,z,.572,.0371,.032,.003).name='Keybed stiffener';
    for(const x of [.192,.385,.579,.691]){
      rod(g,iron,[x,.5978,z],[x,.596,z],.0083,.0083,12).name='Bed washer';
      rod(g,steel,[x,.596,z],[x,.593,z],.0058,.0056,6).name='Bed bolt';
    }
  }
  block(g,satin,.781,.616025,0,.068,.03705,1.415,.0034).name='Rear stay bearer';
  rearApron(g);
  // Trim the treble end to the bend. A square return would run
  // through the lining just where the straight key arm ends.
  const path=offsetRim(.066,.747),i=path.findIndex(q=>q.y>0&&q.x<.815);
  const a=path[i-1],b=path[i],corner=a.clone().lerp(b,(.815-a.x)/(b.x-a.x));
  const landing=[path[0],new T.Vector2(.815,path[0].y),corner,...path.slice(i)];
  filled(g,maple,landing,underside,top-underside,0).name='Crossblock seating';
}

// Five fixed hold-downs cover the tails of the five rear runners. The
// veneer lies on the flat beyond the hammer hanger and above its glide.
// Leave space behind the runner for fore-and-aft regulation.
function rearStops(g){
  const axes=hangerZ(Array.from({length:88},(_,i)=>register(i)));
  const graphite=mat('iron',0x46413b),wool=mat('wool',0xccaf7e);
  const profile=new T.Shape([[608,693.4],[609.2,692.2],[620,692.2],[620,679],
    [632,679],[632,696.8],[609.2,696.8],[608,695.6]].map(a=>new T.Vector2(...a)));
  const wood=new T.ExtrudeGeometry(profile,{depth:19,bevelEnabled:false}).scale(.001,.001,.001);
  for(const axis of axes){
    const z=axis+.001275;
    part(g,wood,maple,0,0,z-.0095).name='Keyframe dag';
    block(g,graphite,.6136,.6921,z,.0086,.0002,.0188).name='Graphited bearing';
  }
  // The left return stop bears on the bass runner. The slim felt faces
  // inwards, across from the spring on the right-hand side of the case.
  const side=axes[0]-.0155,face=side-.00191;
  block(g,maple,.485,.68545,(face-.7075)/2,.146,.0129,.7075+face,.00045).name='Keyframe rest block';
  block(g,wool,.485,.68575,(face+side)/2,.144,.0114,side-face,.00015).name='Keyframe rest felt';
}

export function keybed(parent){
  const stock=group(parent);
  stock.name='Keybed';stock.userData.assembly='Case/Spruce keybed and painted apron';
  bedStock(stock);rearStops(stock);
  stock.traverse(o=>{if(o.isMesh)o.userData.train='bed';});
  const guides=group(parent);
  guides.name='Cheek guides';
  guidePlates(guides);
  guides.traverse(o=>{if(o.isMesh)o.userData.train='blocks';});
  shiftStop(guides);
  backAction(parent);
}
