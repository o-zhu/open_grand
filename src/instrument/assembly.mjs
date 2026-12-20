// The hosted build and the portable file each provide one self-contained
// script. Running it twice overlaps the fixed action with the packed case.
// Source-only renderers, Node tests and worker-restricted pages stay local.
import * as T from 'three';
import {unpack} from './model.mjs';
import {surfaceGrain} from './surface.mjs';
import {createStackCompanion} from '../action/scene.mjs';
import {fixedAction,fixedLight} from './rank.mjs';

// One palette for the whole case, packed once per instrument. Store the
// original float values here, including the exact byte-to-float shade
// conversion, so the shader does no colour conversion or approximation.
function materialMap(materials,swatches){
  const table=new Float32Array(512*2*4);
  // First half: the packed case. Second half: fixed action assemblies.
  // The lower row contains the metal fractions and the two different
  // light curves indexed by their original bytes.
  if(materials.length>256||swatches.length>256)throw Error('Unexpected instrument palette');
  for(let j=0;j<256;j++){
    table[2048+j*4+1]=j/255;
    table[2048+(j+256)*4+1]=fixedLight(j);
  }
  for(const [j,[hex,rough,metal]] of materials.entries()){
    table.set(new T.Color(hex).toArray(),j*4);
    table[j*4+3]=rough;
    table[2048+j*4]=metal;
  }
  for(const [j,[r,g,b,rough,metal]] of swatches.entries()){
    table.set([r,g,b,rough],(j+256)*4);
    table[2048+(j+256)*4]=metal;
  }
  const texture=new T.DataTexture(table,512,2,T.RGBAFormat,T.FloatType);
  texture.needsUpdate=true;
  return texture;
}

function receive({swatches,...parts}){
  const result=swatches?{swatches}:{};
  for(const [name,{index,attributes,sphere,picking}] of Object.entries(parts)){
    const g=result[name]=new T.BufferGeometry();
    for(const [key,array,n] of attributes)g.setAttribute(key,new T.BufferAttribute(array,n));
    if(!g.attributes.finish)g.setAttribute('finish',g.attributes.tags);
    g.setIndex(new T.BufferAttribute(index,1));
    if(sphere)g.boundingSphere=new T.Sphere(new T.Vector3(...sphere.center),sphere.radius);
    if(picking)g.userData.picking=picking;
  }
  return result;
}

function job(expected){
  if(typeof OPEN_GRAND_ASSEMBLY==='undefined'||!OPEN_GRAND_ASSEMBLY||typeof Worker!=='function')return;
  let worker,timer,finish;
  try{worker=new Worker('./assembly.js',{type:'module'});}
  catch{return;}
  const result=new Promise(resolve=>{finish=resolve;});
  function stop(parts){
    if(!worker)return;
    clearTimeout(timer);
    worker.terminate();
    worker=null;
    finish(parts);
  }
  worker.onmessage=({data})=>{
    try{stop(data?.[expected]?receive(data):null);}
    catch{stop();}
  };
  worker.onmessageerror=()=>stop();
  worker.onerror=e=>{e.preventDefault();stop();};
  function send(input,transfer=[]){
    if(worker){
      // Start the deadline at handoff. Slow instrument downloads don't
      // count against a worker that has yet to receive its input.
      timer=setTimeout(stop,4000);
      try{worker.postMessage(input,transfer);}catch{stop();}
    }
    return result;
  }
  return {send,stop};
}

export async function assemble(progress){
  const casework=job('case'),frame=job('rails');
  let donor,micro;
  function start(data,keys){
    const pending=Promise.all([casework?.send({data},[data.buffer]),frame?.send({keys})]);
    // The central mechanism also owns live kinematics, so construct it on
    // the page in parallel with the two purely geometric jobs.
    donor=createStackCompanion();
    micro=surfaceGrain();
    return pending;
  }
  try{
    const model=await unpack(progress,undefined,start);
    const swatches=[];
    const action=model.action?.swatches?model.action:{swatches,...fixedAction(model.keys,swatches)};
    const materials=materialMap(model.materials,action.swatches);
    return {...model,materials,action,donor,micro};
  }finally{
    casework?.stop();
    frame?.stop();
  }
}
