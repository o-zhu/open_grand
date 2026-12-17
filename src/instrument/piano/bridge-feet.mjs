// Vertically laminated maple ring. Two separately capped sections run
// into a low, unnotched return under the casting. The opposite end of
// the bass bridge continues as a short, bevelled tongue on the board.
import * as T from 'three';
import {mat} from '../materials.mjs';
import {sweep} from './web.mjs';
import {boardTop} from './board-plan.mjs';
import {plateLift} from './plate-bores.mjs';

const {lerp}=T.MathUtils;
const maple=mat('bridgeWood',0xc58d58);
const tangent=({side:{x,z}})=>new T.Vector3(-z,0,x);
const base=p=>boardTop(p.x,p.z)-plateLift;

function section({centre,side,width,top}){
  const w=width*.5;
  function half(s){
    const edge=centre.clone().addScaledVector(side,s*w);
    const bottom=base(edge),d=top-bottom;
    if(d<.002)throw Error('Insufficient bridge stock');
    const end=Math.min(.00062,d*.2);
    const at=(inset,y)=>edge.clone().addScaledVector(side,-s*inset).setY(y);
    const sole=inset=>base(at(inset,0));
    return [at(end,sole(end)),at(end*.293,sole(end*.293)+end*.08),
       at(end*.045,bottom+end*.29),at(0,bottom+end*.65),
       at(0,top-end),at(end*.076,top-.617*end),at(end*.293,top-.293*end),
       at(end*.617,top-.076*end),at(end,top)];
  }
  const left=half(-1);
  return [...left,...half(1).reverse(),left[0]].reverse();
}

function body(g,bass){
  const cap=g.getObjectByName(bass?'Bass maple crown':'Treble maple crown');
  const land=cap.userData.sole.map(q=>({...q,top:q.centre.y}));
  const wood=sweep(g,maple,land.map(section),bass?'Bass bridge foot':'Long bridge foot',true);
  // Include the actual cap and the thin extension in the equivalent
  // strip. Plane away the end corners of the tongue.
  const end=land.at(-1),toe=[];
  if(bass){
    for(const [length,width,h] of [[0,32,8.8],[10,32,8.8],[51,32,8.8],
      [58,32,8.6],[62,32,8.2],[66,31.6,7.55],[69,30.8,6.8],
      [71,29.4,6.1],[73,27.2,5.1],[74.4,24.7,4.3],[75,21.6,3.55]]){
      const centre=end.centre.clone().addScaledVector(tangent(end),length*.001);
      toe.push({centre,width:width*.001,side:end.side,top:base(centre)+h*.001});
    }
    sweep(g,maple,toe.map(section),'Bass bridge tongue',true);
  }
  measure(wood,land.map(q=>({...q,top:q.top+.0095})),toe);
  return land[0];
}

function measure(wood,stations,extension=[]){
  const sections=[];
  let length=0,width=0,height=0;
  for(const run of [stations,extension]){
    for(let i=1;i<run.length;i++){
      const a=run[i],b=run[i-1],ds=Math.hypot(a.centre.x-b.centre.x,a.centre.z-b.centre.z);
      length+=ds;
      const rise=q=>q.top-base(q.centre);
      const w=(a.width+b.width)*.5,h=(rise(a)+rise(b))*.5;
      sections.push([w,h]);width+=ds*w;height+=ds*h;
    }
  }
  const path=[...stations,...extension.slice(1)].map(({centre:{x,z}})=>[x,z]);
  wood.userData.foot={path,sections,width:width/length,height:height/length};
}

export function bridgeFeet(g){
  const bass=body(g,true),treble=body(g,false);
  const curve=new T.CubicBezierCurve3(bass.centre,
    bass.centre.clone().addScaledVector(tangent(bass),-.110),
    treble.centre.clone().addScaledVector(tangent(treble),-.132),treble.centre);
  const turn=Array.from({length:49},(_,i)=>{
    const t=i/48,centre=curve.getPoint(t),{x,z}=curve.getTangent(t);
    const side=new T.Vector3(z,0,-x).normalize();
    return {centre,side,width:lerp(bass.width,treble.width,t),top:.847-plateLift};
  });
  const bow=sweep(g,maple,turn.map(section),'Maple bridge return',true);
  measure(bow,turn);
}
