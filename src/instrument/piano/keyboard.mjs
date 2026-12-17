// 88 separate key bodies, with actual playing surfaces and recesses.
// Local Y is measured from the same key frame as the fallboard.
import * as T from 'three';
import {frontKeyframe} from './keyblock.mjs';
import {part,block,filled,rod} from './parts.mjs';
import {frontPocket,bushing} from '../key-bushings.mjs';
import {mat} from '../materials.mjs';
import {keyLevel,lipThickness,naturalTop,naturalBase,sharpStep,sharpGuide,frontRailTop} from '../register.mjs';

const local=y=>(y-9)*.001;

function blackKey(){
  // At the top of the key the shoulders taper and the front recedes.
  // The eased roll is wider in front than along the sides.
  // Heights below the finished top, followed by X, half-width and corner radius.
  const rows=[
    [naturalTop+sharpStep-naturalBase-sharpGuide,96.54,5.45,.57],[17.26,96.54,5.45,.58],[12.66,96.58,5.42,.58],
    [11.26,96.79,5.34,.60],[9.26,97.47,5.2,.64],[2.49,99.88,4.75,.71],
    [1.42,100.46,4.62,.78],[0.84,101.03,4.42,.86],[0.41,101.73,4.04,.92],
    [0.13,102.68,3.43,1.12],[0.04,103.64,2.67,1.35],[0,104.39,1.51,.96]];
  const steps=3,count=4*(steps+1),P=[],I=[],N=[];
  for(const [j,[y,x,w,r]] of rows.entries()){
    for(let k=0;k<count;k++){
      const j0=Math.floor(k/(steps+1)),t=(j0+k%(steps+1)/steps)*Math.PI*.5;
      const back=j0===0||j0===3;
      const X=(back?198.78-r:x+r)+Math.cos(t)*r;
      const Z=(j0<2?w-r:r-w)+Math.sin(t)*r;
      const a=j*count+k,b=j*count+(k+1)%count;
      const top=naturalTop+sharpStep-y;
      P.push(X*.001,local(top),Z*.001);
      if(j)I.push(a-count,a,b,b,b-count,a-count);
      if(k>1){
        if(j===0)I.push(0,k-1,k);
        if(j===rows.length-1)I.push(j*count,a,a-1);
      }
    }
  }
  const p=(j,k)=>new T.Vector3().fromArray(P,3*(j*count+(k+count)%count));
  for(let j=0;j<rows.length;j++)for(let k=0;k<count;k++){
    const up=p(Math.min(j+1,rows.length-1),k).sub(p(Math.max(j-1,0),k));
    const a=p(j,k).sub(p(j,k-1)).normalize(),b=p(j,k+1).sub(p(j,k)).normalize();
    const normal=up.cross(a.add(b)).normalize();
    if(j===rows.length-1)normal.set(0,1,0);
    N.push(...normal.toArray());
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(P,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(N,3));geo.setIndex(I);
  // Only the upper shoe is ebonized. Keep the pale spruce support on the
  // same indexed outline so there is no seam between the two materials.
  const underside=Array.from({length:count},(_,k)=>p(0,k).toArray());
  const extra=frontPocket(geo,underside,.116,local(naturalBase+sharpGuide),0);
  const stock=3*(count-2)+6*count+extra;
  geo.addGroup(0,stock,0);
  geo.addGroup(stock,geo.index.count-stock,1);
  return geo;
}

export function keyboard(g){
  const iv=mat('ivorine'),eb=mat('sharps'),felt=mat('wool',0xc3182a);
  // The bare cross rail rides on the runners. Its face carries both
  // staggered rows of felt punchings on the moving keyframe.
  frontKeyframe(g,frontRailTop);
  const ebony=blackKey(),w=1.225/52,spruce=mat('spruce',0xf6e3c2);
  const next=i=>i>=0&&i!==51&&i%7!==1&&i%7!==4;
  const off=i=>[.00122,0,-.00165,.00165,0,-.00191,0][i%7];
  const pads=bushing(true).scale(.001,.001,.001);
  function line(midi,x,y,z){
    const liners=part(g,pads,felt,x,local(y),z);
    liners.name='Front bushing '+midi;
    liners.userData.train='keys';liners.userData.motion=[1,midi];
  }
  // Illustrative weigh-off plugs under the covering, fitted to the
  // irregular widths left between neighbouring sharps.
  const lead=mat('iron',0x827f7d);
  const insert=(midi,y,lo,hi,sharp=false)=>{
    for(const x of (sharp?[.143,.179]:[.114,.161]).slice(0,midi<74?2:1)){
      const a=rod(g,lead,[x,local(y),lo],[x,local(y),hi],.00532,.00532,18);
      a.name='Key lead '+midi;
      a.userData.train='keys';a.userData.motion=[1,midi];
    }
  };
  let midi=21;
  for(let i=0;i<52;i++){
    const z=(i-25.5)*w,b=w*.5-.000934;
    // Separate L and T shaped naturals allow for each neighbouring sharp.
    // Clearance for the lower front corner of a fully dipped sharp.
    const shoulder=.0946;
    const plan=[];
    if(next(i))plan.push([shoulder,b],[shoulder,w*.5+off(i)-.00648],[.201,w*.5+off(i)-.00648]);
    else plan.push([.201,b]);
    if(next(i-1))plan.push([.201,-w*.5+off(i-1)+.00648],[shoulder,-w*.5+off(i-1)+.00648],[shoulder,-b]);
    else plan.push([.201,-b]);
    const {rise,lip}=keyLevel(midi-21,z);
    // Cut the spruce key and the one-piece covering to the same notch
    // pattern. A short front facing stops under the overhanging lip.
    const cut=x=>[[x,-b],[x,b],...plan].map(([u,q])=>new T.Vector2(u,z+q));
    const seat=naturalTop-lipThickness;
    const blank=cut(.03845);
    const white=filled(g,spruce,blank,local(naturalBase+rise),
      (seat-naturalBase)*.001,.00025);
    const bottom=local(naturalBase+rise)-white.position.y;
    frontPocket(white.geometry,blank.map(v=>[v.x,bottom,v.y]),.060,bottom,z);
    line(midi,.060,naturalBase+rise,z);
    white.name='Natural '+midi;
    white.userData.key={midi,black:false};
    const [[,high],[,low]]=plan.filter(([x])=>x===.201);
    insert(midi,naturalBase+rise+8.67,z+low-.00029,z+high+.00029);
    // The perimeter fillet grows the outline by its own radius.
    const edge=.000548;
    const cover=filled(g,iv,cut((lip-1.59)*.001+edge),local(seat+rise),lipThickness*.001,edge);
    cover.name='Key lip '+midi;
    const face=block(g,iv,.037325,local((naturalBase+seat)/2+rise),
      z,.00175,(seat-naturalBase)*.001,w-.00088,.00028);
    face.name='Natural facing '+midi;
    face.userData.train='keys';face.userData.motion=[1,midi++];
    if(next(i)){
      const at=z+w*.5+off(i);
      const step=keyLevel(midi-21,at).rise;
      const sharp=part(g,ebony,[spruce,eb],0,step*.001,at);
      line(midi,.116,naturalBase+sharpGuide+step,at);
      insert(midi,naturalBase+sharpGuide+step+8.67,at-.00549,at+.00549,true);
      sharp.name='Sharp '+midi;
      sharp.userData.key={midi:midi++,black:true};
    }
  }
  // The cloth is fixed to the nameboard. Even the tips of the sharps
  // clear its front face, leaving room for both una corda settings.
  const strip=block(g,felt,.20093,local(753.65),0,.00314,.0039,1.233,.00042);
  strip.name='Nameboard felt';strip.userData.train='board';
  strip.userData.assembly='Case/Keyboard felt';
}
