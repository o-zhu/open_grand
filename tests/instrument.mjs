// Run with node tests/instrument.mjs. Starts a private loopback-only scene,
// renders the camera catalogue, then verifies contacts, note IDs and cleanup.
import {chromium} from 'playwright-core';
import {build} from 'esbuild';
import {createServer} from 'node:http';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import * as T from 'three';
import {register} from '../src/instrument/register.mjs';
import {course} from '../src/instrument/piano/scale.mjs';
import {frontDuplex,tensionField} from '../src/instrument/piano/strings.mjs';

process.chdir(fileURLToPath(new URL('../',import.meta.url)));
mkdirSync('private/instrument',{recursive:true});

// The extractor and renderer must follow the same free segment. Read its
// actual endpoints from the two six-sided rings just before the capo bend.
function checkFrontDuplex(){
  const g=new T.Group();
  tensionField(g);g.updateMatrixWorld(true);
  const pins=g.children.filter(o=>o.userData.pin);
  assert.equal(pins.length,243);
  const spans=[];
  for(let i=53;i<88;i++)for(let j=0;j<3;j++){
    const c=course(i),id=(i+21)+'/'+j;
    const pos=g.getObjectByName('Lead '+id).geometry.getAttribute('position');
    function ring(k){
      const centre=new T.Vector3();
      const base=k<0?pos.count+6*k:6*k;
      for(let a=0;a<6;a++)centre.add(new T.Vector3().fromBufferAttribute(pos,base+a));
      return centre.divideScalar(6);
    }
    const start=ring(0),back=ring(-3),front=ring(-2),end=ring(-1);
    const length=frontDuplex(i,j),angle=Math.asin((back.y-front.y)/length)*180/Math.PI;
    assert(length>=.025&&length<=.055&&angle>9.9&&angle<10.1,id);
    assert(Math.abs(length-front.distanceTo(back))<1e-7,id);
    assert(end.distanceTo(new T.Vector3(c.x,c.y,c.z+(j-1)*c.pitch))<1e-7,id);
    spans.push(length);
    const step=54+6*Math.floor((i-53)/6);
    for(const [name,point] of [['Counterbearing '+step,back],['Capo '+(i<71?54:72),front]]){
      const rod=g.getObjectByName(name);
      assert(rod.material.metalness>.5);
      const {height,radiusBottom,radiusTop}=rod.geometry.parameters;
      const axis=new T.Line3(...[-.5,.5].map(v=>rod.localToWorld(new T.Vector3(0,v*height,0))));
      const t=axis.closestPointToPointParameter(point,false);
      const gap=point.distanceTo(axis.at(t,new T.Vector3()))-c.radius-T.MathUtils.lerp(radiusBottom,radiusTop,t);
      assert(t>0&&t<1&&Math.abs(gap)<.00007,id+' '+name);
    }
    const plan=new T.Line3(start.setY(0),end.setY(0));
    for(const p of [back,front]){
      p.y=0;
      assert(plan.closestPointToPoint(p,true,new T.Vector3()).distanceTo(p)<1e-7,id);
    }
    for(const pin of pins){
      if(pin.name==='Tuning pin '+id)continue;
      const p=pin.position.clone().setY(0);
      const clearance=plan.closestPointToPoint(p,true,new T.Vector3()).distanceTo(p)-.00346-c.radius;
      assert(clearance>.0015,id+' near '+pin.name);
    }
  }
  assert.equal(spans.length,105);
  assert.throws(()=>frontDuplex(52,0),RangeError);
  assert.throws(()=>frontDuplex(87,3),RangeError);
  return {count:spans.length,min:Math.min(...spans),max:Math.max(...spans)};
}
const treble=checkFrontDuplex();
const entry=`
import * as T from 'three';
import {createInstrument,openView} from './src/instrument/scene.mjs';
import {register} from './src/instrument/register.mjs';
import {headBank} from './src/instrument/rank.mjs';
import {stateAt,strike} from './src/action/action.mjs';
import pins from './src/instrument/piano/pins.json';
const renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
renderer.toneMapping=T.ACESFilmicToneMapping;
renderer.setClearColor(0,0);
renderer.setSize(innerWidth,innerHeight);
document.body.appendChild(renderer.domElement);
const app=await createInstrument(renderer);
const {scene,camera,presets}=app;
const ray=new T.Raycaster();
function draw(k) {
  const p=presets[k];camera.position.fromArray(p.position);camera.lookAt(...p.target);
  camera.aspect=innerWidth/innerHeight;
  camera.fov=360/Math.PI*Math.atan(Math.tan(Math.PI*p.fov/360)*Math.max(1,p.minAspect/camera.aspect)*(k==='grand'?.985:1.025));
  app.prepareCamera(camera);
  app.setOpenwork(openView(k),k);
  const p0=camera.projectionMatrix.clone(),q0=camera.projectionMatrixInverse.clone();
  app.draw(2);
  if(!p0.equals(camera.projectionMatrix)||!q0.equals(camera.projectionMatrixInverse))
    throw Error('Subpixel shift leaked into picking');
  return renderer.getContext().getError();
}
function pick(world) {
  ray.setFromCamera(world.clone().project(camera),camera);
  return app.pick(ray);
}
// Compare actual unhighlighted WebGL images in addition to checking
// channel and motion data. A missing shader branch cannot pass by tags alone.
function pixels(k,channel) {
  app.update(new Map(),channel===2,0,{soft:channel===0,sostenuto:channel===1});
  if(draw(k))throw Error('WebGL error in '+k);
  const gl=renderer.getContext(),buf=new Uint8Array(innerWidth*innerHeight*4);
  gl.readPixels(0,0,innerWidth,innerHeight,gl.RGBA,gl.UNSIGNED_BYTE,buf);
  return buf;
}
function changes(k){
  const rest=pixels(k,-1);
  return [0,1,2].map(channel=>{
    const live=pixels(k,channel);
    let n=0;
    for(let i=0;i<rest.length;i+=4){
      if(Math.abs(rest[i]-live[i])+Math.abs(rest[i+1]-live[i+1])+Math.abs(rest[i+2]-live[i+2])>18)n++;
    }
    return n;
  });
}
function run() {
  const result={};
  const tests=Object.keys(presets);
  result.gl=tests.map(draw);
  draw('grand');
  const visible=()=>scene.children.filter(o=>o.visible).map(o=>o.name).sort().join();
  const start=visible();
  // The sustain demonstration reuses the live spoon, link and damper
  // meshes. Probe the ends of all three spoons at rest and at depth.
  const arm=scene.getObjectByName('Sustain pedal').geometry;
  const set=scene.getObjectByName('pedals').geometry;
  if(set.attributes.position!==arm.attributes.position)throw Error('Detached pedal copy');
  const subset=Array.from(set.index.array).filter(i=>set.attributes.tags.getW(i)%128===2);
  if(subset.length!==arm.index.count||subset.some((i,k)=>arm.index.getX(k)!==i))throw Error('Wrong pedal linkage');
  const spoons=()=>[-.066,.023,.112,.066].map(z=>{
    ray.set(new T.Vector3(.254,.12,z),new T.Vector3(0,-1,0));
    return app.pedalAt(ray);
  });
  result.mechanics=[];
  for(const down of [false,true]){
    app.update(new Map(),down,0,{soft:down,sostenuto:down});
    draw('pedals');result.mechanics.push(spoons());
    draw('pedalpath');result.mechanics.push(spoons());
    draw('exploded');app.update(new Map(),down,0,{soft:down,sostenuto:down});
    const lines=scene.getObjectByName('Alignment').geometry.attributes.position;
    for(let k=6;k<12;k+=2)if(Math.abs(lines.getY(k)-.749-.005*Number(down))>1e-6)
      throw Error('Detached alignment guide');
  }
  app.update(new Map(),false,0);
  for(const name of ['panel','bracing','keybed','regulation','pedalpath','backaction','exploded']){
    draw(name);
    if(scene.getObjectByName('blocks').visible)throw Error('Blocks still present in '+name);
    draw('grand');
    if(visible()!==start)throw Error('Failed to reassemble after '+name);
  }
  for(const pose of ['short','closed','full']){
    app.setLid(pose);draw('lacquer');
    const desk=scene.getObjectByName('rest'),mirror=scene.getObjectByName('mirror');
    if(desk.visible===(pose==='closed'))throw Error('Music desk in wrong pose');
    const matrix=mirror.matrix.clone();
    draw('plate');
    if(mirror.visible)throw Error('Lid obscures the plate');
    draw('grand');
    if(!matrix.equals(mirror.matrix)||!mirror.visible)throw Error('Lid did not return');
  }
  draw('ribs');
  if(visible()!=='spruce'||app.pick(ray)!==null)throw Error('The isolated board must hide every other part');
  draw('grand');
  if(visible()!==start||scene.getObjectByName('spruce').rotation.x!==0)throw Error('Failed to reassemble the piano');
  result.stringCount=scene.getObjectByName('strings').geometry.instanceCount;
  result.damperCount=new Set(Array.from(scene.getObjectByName('dampers').geometry.attributes.tags.array)
    .filter((_,i)=>i%4===3)).size;
  draw('keys');
  result.keys=[];
  const times=[];
  for(const [midi,z,black] of app.keys) {
    const v=new T.Vector3(black?.145:.07,black?.763:.7515,z);
    const now=performance.now();
    const note=pick(v);times.push(performance.now()-now);
    if(note!==midi||Math.abs(v.project(camera).x)>1)result.keys.push([midi,note]);
  }
  result.keyPickMS=times.sort((a,b)=>a-b)[44];
  draw('pins');
  result.pinCount=0;
  result.missedPins=[];
  const vertical=new T.Vector3(0,-1,0);
  for(const [i,row] of pins.entries()){
    for(let j=0;j<row.length;j+=2){
      const top=new T.Vector3(row[j]/1000,i<20?.893:.879,row[j+1]/1000);
      ray.set(top,vertical);
      const midi=app.pick(ray);
      if(midi!==i+21)result.missedPins.push([i+21,j/2,midi]);
      result.pinCount++;
    }
  }
  const chord=new Map();
  for(let i=0;i<88;i++){
    const m=i+21,v=88,p=strike(m,v);
    chord.set(m,{...stateAt(m,v,p.delay),velocity:v,elapsed:p.delay,delay:p.delay});
  }
  app.update(chord,false,0);
  const M=new T.Matrix4();
  result.headError=0;
  for(let i=0;i<88;i++){
    const head=headBank(scene,i);
    head.getMatrixAt(i-head.userData.first,M);
    result.headError=Math.max(result.headError,new T.Vector3(0,i<20?54.35:48,0).applyMatrix4(M).distanceTo(register(i).impact));
  }
  app.update(new Map(),false,0);
  for(const k of ['hammers','checks','dampers','pins','strings','plate']){
    draw(k);
    const t0=performance.now(),hits=[];
    for(let y=-4;y<=4;y++)for(let x=-4;x<=4;x++){
      ray.setFromCamera(new T.Vector2(x*.13,y*.145),camera);
      const midi=app.pick(ray);if(midi)hits.push(midi);
    }
    result[k]={hits:hits.length,notes:new Set(hits).size,averageMS:(performance.now()-t0)/81};
  }
  app.update(chord,true,0,{soft:true,sostenuto:true,captured:new Set([21,64,100])});
  result.motion=tests.map(draw);
  app.setHighlight(false);
  result.spoons=changes('pedals');
  result.levers=changes('trapwork');
  const object=name=>scene.getObjectByName(name);
  const uniforms=object('keys').material.uniforms;
  const lifts=()=>Array.from(uniforms.notes.value).flatMap((v,i)=>i%4===1&&v>0?[21+(i-1)/4]:[]);
  result.sustain=lifts().length;
  app.update(new Map(),false,0,{sostenuto:true,captured:new Set([21,60,91,92,103])});
  result.captured=lifts();
  app.update(new Map(),false,0,{soft:true,captured:new Set([21,60])});
  result.released=lifts();
  result.shift=['keys','keyframe','Rails','Key sticks','action Hammer head','dampers','strings','case']
    .map(k=>object(k).position.z);
  draw('keys');
  result.shiftedKeys=[];
  for(const [midi,z,black] of app.keys){
    const v=new T.Vector3(black?.145:.07,black?.763:.7515,z+.00255);
    const note=pick(v);
    if(note!==midi)result.shiftedKeys.push([midi,note]);
  }
  draw('exploded');
  result.layers=['case','base','spruce','cast','strings','guide','dampers'].map(k=>object(k).position.y);
  result.explodedKeys=[];
  for(const [midi,z,black] of app.keys){
    const v=new T.Vector3(black?.145:.07,black?.763:.7515,z).add(object('keys').position);
    ray.set(v.add(new T.Vector3(0,.105,0)),vertical);
    const note=app.pick(ray);
    if(note!==midi)result.explodedKeys.push([midi,note]);
  }
  result.explodedPins=[];
  for(const [i,row] of pins.entries())for(let j=0;j<row.length;j+=2){
    const v=new T.Vector3(row[j]/1000,i<20?.893:.879,row[j+1]/1000).add(object('cast').position);
    ray.set(v,vertical);
    const m=app.pick(ray);
    if(m!==i+21)result.explodedPins.push([i+21,m]);
  }
  app.update(new Map(),false,0);draw('grand');
  result.returned=scene.children.every(o=>o.position.length()===0);
  result.tags=[...new Set(Array.from(object('pedals').geometry.attributes.tags.array)
    .filter((_,i)=>i%4===3))].sort((a,b)=>a-b);
  result.chord=chord.size;
  return result;
}
window.probe={app,run,draw,renderer};
`;
const bundle=(await build({stdin:{contents:entry,resolveDir:process.cwd()},bundle:true,format:'esm',write:false})).outputFiles[0].contents;
const server=createServer((req,res)=>{
  if(req.url==='/')return res.end('<style>body{margin:0}</style><script type="module" src="./probe.js"></script>');
  if(req.url==='/probe.js'){
    res.setHeader('content-type','application/javascript');return res.end(bundle);
  }
  if(/^\/instrument\/(grand|light|rank)\.bin$/.test(req.url))return res.end(readFileSync('assets'+req.url));
  res.statusCode=204;res.end();
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({channel:'chrome',headless:true});
const errors=[],result={};
try{
  for(const [w,h]of [[1440,742],[390,578]]){
    const page=await browser.newPage({viewport:{width:w,height:h}});
    page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())});
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto('http://127.0.0.1:'+server.address().port+'/');
    await page.waitForFunction(()=>window.probe);
    const report=await page.evaluate(()=>probe.run());result[w]=report;
    if(process.env.EVIDENCE){
      for(const k of ['exploded','pedals','trapwork','keys']){
        for(const pressed of [false,true]){
          await page.evaluate(([k,pressed])=>{
            const {app,draw}=probe;
            app.update(new Map(),pressed,0,{soft:pressed,sostenuto:pressed,captured:new Set([21,60,91])});
            draw(k);
          },[k,pressed]);
          const name='private/instrument/'+w+'-'+k+(pressed?'-pressed':'')+'.png';
          await page.screenshot({path:name,omitBackground:true});
        }
      }
      await page.evaluate(()=>probe.app.update(new Map(),false,0));
    }
    if(process.env.POSTER&&w>1000){
      const image=await page.evaluate(()=>{
        const {renderer,app}=probe;
        renderer.setSize(5400,2700);
        const p=app.presets.grand,c=app.camera;
        c.position.fromArray(p.position);c.lookAt(...p.target);
        c.aspect=2;c.fov=360/Math.PI*Math.atan(Math.tan(Math.PI*p.fov/360)*.985);app.prepareCamera(c);
        app.setOpenwork(false);app.draw(2);
        return renderer.domElement.toDataURL();
      });
      writeFileSync('private/instrument/postergrand.png',Buffer.from(image.split(',')[1],'base64'));
    }
    await page.evaluate(()=>{probe.app.dispose();probe.renderer.dispose()});
    await page.close();
  }
}finally{
  await browser.close();server.close();
}
console.log(JSON.stringify({treble,result,errors},null,2));
assert.deepEqual(errors,[]);
for(const report of Object.values(result)){
  assert(report.gl.every(x=>x===0)&&report.motion.every(x=>x===0));
  assert.deepEqual(report.mechanics,[[67,66,64,null],[null,null,64,null],[67,66,64,null],[null,null,64,null]]);
  assert.equal(report.stringCount,243);assert.equal(report.damperCount,71);
  assert.deepEqual(report.keys,[]);
  assert.equal(report.pinCount,243);assert.deepEqual(report.missedPins,[]);
  assert(report.headError<.000001);
  assert.equal(report.shift.length,8);
  report.shift.forEach((dx,i)=>assert.ok(Math.abs(dx-(i<5?.00255:0))<1e-12));
  assert.equal(report.sustain,71);assert.deepEqual(report.captured,[21,60,91]);assert.deepEqual(report.released,[]);
  assert.deepEqual(report.tags,[0,1,2,384,385,386,512,513,514,640,641,642,768,769,770,1665,1792,1793,1794]);
  assert(report.spoons.every(n=>n>30)&&report.levers.every(n=>n>8));
  assert.deepEqual(report.shiftedKeys,[]);assert.deepEqual(report.explodedKeys,[]);assert.deepEqual(report.explodedPins,[]);
  const [base,ribs,board,iron,strings,guide,dampers]=report.layers;
  assert(base===0&&ribs>0&&ribs<board&&board<iron&&iron===strings&&strings<guide&&guide===dampers);
  assert(report.returned);
  for(const k of ['hammers','checks','dampers','pins','strings','plate'])assert(report[k].notes>=2,k);
}
for(let i=0;i<88;i++){
  const {impact,at}=register(i),{x,y,z,end,radius,wound}=course(i);
  assert(at>0&&at<1);
  assert(Math.abs(impact.x-(x+at*(end[0]-x)))<1e-7);
  assert(Math.abs(impact.z-(z+at*(end[2]-z)))<1e-7);
  assert(Math.abs(impact.y+(wound||radius)-.031-(y+at*(end[1]-y)))<1e-7);
}
