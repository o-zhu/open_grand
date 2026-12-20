import {shiftMm} from '../action/shift.mjs';
import * as T from 'three';
import {assemble} from './assembly.mjs';
import {glue} from './piano/belly-datum.mjs';
import {swing} from './piano/fallboard-plan.mjs';
import {optics} from './optics.mjs';
import {lidPoses} from './lid-poses.mjs';
import {solidVertex,solidFragment} from './finish.mjs';
import {makeWires} from './wires.mjs';
import {rank,drawer} from './rank.mjs';
import {keyPivots} from './register.mjs';
import {alignment,displacement,sustainBench} from './guides.mjs';
import {landmarks} from './workshop.mjs';
import {picker,spoonPicker} from './pick.mjs';
import {stage} from './floor.mjs';
import {sampling} from './sampling.mjs';
import {damage} from './damage.mjs';
import {stationary} from './stationary.mjs';

const pose=(position,target,fov,minAspect)=>({position,target,fov,minAspect});
export const presets={
  grand:pose([-5.26,2.35,7.64],[1.05,.765,-.16],12.94,1.28),
  lacquer:pose([-1.89,1.44,3.09],[1.06,.924,-.06],13.63,1.23),
  fallboard:pose([-.74,1.481,1.407],[.13,.832,.117],27.7,1.66),
  keys:pose([-.617,1.225,0],[.111,.794,0],32.4,2.86),
  strings:pose([1.865,1.515,.522],[.94,.867,-.199],31.8,1.13),
  dampers:pose([.822,1.057,.158],[.591,.884,-.019],23.8,1.28),
  pins:pose([.242,1.198,.531],[.401,.858,.35],30,1.23),
  bassweb:pose([.08,1.545,-.669],[.367,.876,-.362],24.5,1.34),
  casting:pose([.562,1.159,.392],[.855,.873,.515],33.8,1.37),
  tailwindow:pose([2.648,1.159,-.16],[2.462,.881,-.492],26.1,.904),
  plate:pose([1.354,3.114,0.001],[1.354,.842,0],42.7,1.74),
  hammers:pose([.293,.915,.291],[.562,.814,-.022],29.7,1.34),
  checks:pose([.883,.869,.32],[.545,.812,-.024],27.5,1.33),
  exploded:pose([-4.724,3.224,8.262],[.568,1.182,-.172],17.47,1.36),
  trapwork:pose([1.18,.146,.221],[.542,.525,.011],42.5,1.37),
  regulation:pose([-.32,1.322,1.42],[.368,.704,.113],32.2,1.57),
  pedalpath:pose([-.429,.762,1.50],[.52,.451,.039],38.5,1.02),
  backaction:pose([.036,.816,.302],[.632,.75,.115],32,1.35),
  keybed:pose([-.556,1.442,1.181],[.38,.65,0],31.6,1.8),
  panel:pose([1.686,4.086,.67],[1.676,glue+.002,-.047],29.4,1.48),
  bracing:pose([1.71,-2.22,.107],[1.687,.726,-.016],34,1.5),
  treblebell:pose([.76,.309,.206],[1.088,.65,.234],37,1.31),
  casters:pose([.25,.097,-1.071],[.394,.074,-.701],28,1.1),
  pedals:pose([-.407,.291,.355],[.411,.206,.018],35.5,1.12),
  underside:pose([2.582,-.922,1.43],[1.42,.694,-.134],40,1.27),
  ribs:pose([.204,1.116,.528],[1.37,glue,.24],23.67,1.32)
};
export const openView=name=>!['grand','lacquer','keys','fallboard','pedals','casters','underside','trapwork'].includes(name);
export async function createInstrument(renderer,onProgress=()=>{}){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(30,1,.003,35);
  const pending=assemble(onProgress);
  const notes=new Float32Array(88*4);
  const uniforms={materialMap:{value:null},installedAction:{value:1},section:{value:0},separated:{value:0},highlight:{value:1},notes:{value:notes},levers:{value:new T.Vector3()},ambientPass:{value:null},
    timberPass:{value:null},plugs:{value:null},openBelly:{value:0},
    deskLight:{value:null},deskPresent:{value:0},
    keyMotion:{value:keyPivots},caught:{value:new T.Vector3()},trayLift:{value:0},shiftTravel:{value:0},
    micro:{value:null},wireLight:{value:null},reflection:{value:null},keyboard:{value:null},upper:{value:null},
    leafUV:{value:new T.Vector4()},boardUV:{value:new T.Vector4()},rimUV:{value:new T.Vector4()},
    floorUV:{value:new T.Vector4()},floorLight:{value:null},
    mirrorOffset:{value:new T.Vector2()},
    clip:{value:new T.Vector4(0,0,0,1)},viewport:{value:new T.Vector2()}};
  const surface=new T.ShaderMaterial({uniforms,side:T.DoubleSide,vertexShader:solidVertex,fragmentShader:solidFragment});
  // Only mirrors and the cutaway need fragment discard. The ordinary
  // solid pass can use early depth rejection on tile-based GPUs.
  const clipped=new T.ShaderMaterial({uniforms,side:T.DoubleSide,vertexShader:solidVertex,fragmentShader:solidFragment,defines:{CLIP_SOLIDS:1}});
  const strings=makeWires(uniforms),floor=stage(uniforms);
  // Submit both solid variants while geometry is in flight. These empty
  // meshes only select shader programs. No extra draw or GPU readback.
  if(renderer?.isWebGLRenderer){
    const warm=new T.Scene(),g=new T.BufferGeometry();
    warm.add(new T.Mesh(g,surface),new T.InstancedMesh(g,surface,1),floor,strings);
    renderer.compile(warm,camera);
  }
  const {geometries,materials,ambient,timber,keys,shade,wireLight,deskLight,plugs,action,donor,micro}=await pending;
  uniforms.materialMap.value=materials;
  uniforms.ambientPass.value=ambient;
  uniforms.timberPass.value=timber;
  uniforms.plugs.value=plugs;
  uniforms.wireLight.value=wireLight;
  uniforms.micro.value=micro;
  uniforms.deskLight.value=deskLight;
  const objects={};
  for(const [name,geo] of Object.entries(geometries)){
    const mesh=new T.Mesh(geo,surface);mesh.name=name;scene.add(mesh);objects[name]=mesh;
  }
  objects.ground=floor;
  scene.add(floor,strings);
  const array=rank(scene,surface,keys,shade,action,donor);
  const frame=drawer(keys,surface,shade,action),guides=alignment();
  scene.add(frame,guides);
  const moving=scene.children.filter(o=>o===frame||o.isInstancedMesh||['Rails','Key sticks','keys','keyframe'].includes(o.name));
  const sustain=sustainBench(objects.pedals);
  scene.add(sustain);
  const mechanism=[sustain,objects.backaction,objects.dampers,objects.guide];
  const benches={
    regulation:moving,
    pedalpath:mechanism,backaction:mechanism,
    keybed:[objects.case,objects.bed,objects.backaction,objects.pedals,objects.base,objects.spruce],
    panel:[objects.spruce],ribs:[objects.spruce],
    bracing:[objects.base,objects.spruce],treblebell:[objects.base,objects.spruce]
  };
  const lid=lidPoses(objects);
  const solids=scene.children.filter(o=>o.material===surface)
  const mirrors=optics(renderer,scene,objects,uniforms,solids,clipped);
  const samples=sampling(renderer);
  const layers=stationary(renderer,scene);
  let region;
  const resetRegion=()=>region?.invalidate();
  const drawLayer=i=>mirrors.drawCached(camera,i,layers);
  function draw(count=1,alpha=0,useLayers=true){
    uniforms.deskPresent.value=Number(objects.rest.visible);
    // A changed projection rebuilds the exact same layers used by a held
    // pose. Switching to a direct MSAA render for navigation changes the
    // resolved depth where a wire or a hammer crosses a static silhouette.
    // Cutaway benches have too little fixed geometry to justify caching.
    const cache=useLayers&&count<=2&&objects.cast.visible&&layers?.fits(count)&&!renderer.getRenderTarget();
    // Reuse the two-pass sampler's existing texture. Keep the single-pass
    // and direct fallbacks free of any extra full-size image allocation.
    const reuse=cache&&count===2;
    if(reuse)region??=damage(scene,objects,uniforms,array,strings,layers);
    else resetRegion();
    samples.draw(scene,camera,count,uniforms.mirrorOffset.value,cache?drawLayer:undefined,reuse?region:undefined);
    samples.dissolve(alpha);
  }
  function still(count,alpha){
    draw(count,alpha);
    samples.remember();
  }
  function prepareCamera(c=camera){
    const {x,y,z}=c.position;
    const d=Math.hypot(Math.max((exploded?-1.22:0)-x,x-2.75,0),Math.max(-y,y-(exploded?2.61:1.86),0),Math.max(Math.abs(z)-.80,0));
    c.near=Math.max(.0025,d*.45);
    c.far=Math.max(12,d+9);
    c.updateProjectionMatrix();
  }
  function invalidate(){mirrors.invalidate();layers?.invalidate();resetRegion()}
  function setLid(position){lid.setLid(position);invalidate()}
  function setDesk(on){lid.setDesk(on);invalidate()}
  function setHighlight(on){
    uniforms.highlight.value=Number(!!on);
    mirrors.invalidate();resetRegion();
  }
  const choose=picker(objects,scene,renderer.domElement,keys,notes);
  const pedalAt=spoonPicker(objects.pedals,sustain,uniforms);
  let open=false,rankVisible=false,exploded=false,turned=false,soft=0,travel=0;
  // The keyframe, all 88 mechanisms, shanks and heads move as a unit.
  // The dampers, wire scale and case do not follow the shift pedal.
  function placeAction(){
    for(const obj of moving)obj.position.set(exploded?displacement.slide:0,exploded?displacement.drawer:0,.001*travel);
  }
  let cover=0;
  objects.board.matrixAutoUpdate=false;
  function setFallboard(amount){
    resetRegion();cover=Math.max(0,Math.min(1,amount));
    swing(cover,objects.board.matrix);
    objects.board.matrixWorldNeedsUpdate=true;
  }
  function setOpenwork(visible,name){
    invalidate()
    if(!['grand','lacquer','keys','fallboard'].includes(name)&&cover)setFallboard(0);
    const section=visible&&name==='hammers',back=visible&&name==='checks';
    exploded=visible&&name==='exploded';
    turned=visible&&name==='ribs';
    uniforms.separated.value=turned||name==='panel'?2:Number(exploded);
    uniforms.openBelly.value=Number(visible&&(exploded||['panel','ribs','bracing','treblebell','keybed'].includes(name)));
    floor.visible=objects.keys.visible=objects.keyframe.visible=strings.visible=!turned;
    frame.visible=section||back||exploded;
    guides.visible=exploded;
    sustain.visible=false;
    objects.bed.visible=objects.backaction.visible=!section&&!back;
    for(const key of ['case','wrest-left','wrest-right'])objects[key].visible=!section;
    objects.blocks.visible=objects.board.visible=!section&&!exploded;
    for(const key of ['base','spruce','bridge','tail','pedals'])objects[key].visible=!back&&!section;
    objects.guide.visible=objects.dampers.visible=!back;
    for(const key of ['wrest-left','wrest-right','cast','bridge','tail'])objects[key].position.y=exploded?displacement.harp:0;
    strings.position.y=objects.cast.position.y;
    objects.base.position.y=exploded?displacement.braces:0;
    // Turn over the isolated board about the glue face, as on the bench.
    // Keep its local coordinates for the grain and the baked light maps.
    objects.spruce.rotation.x=turned?Math.PI:0;
    objects.spruce.position.y=turned?2*glue:exploded?displacement.panel:0;
    objects.guide.position.y=objects.dampers.position.y=exploded?displacement.dampers:0;
    placeAction();
    uniforms.section.value=back?2:section?1:0;
    for(const o of solids)o.material=back?clipped:surface
    objects.cast.visible=!section&&!back;
    open=visible;rankVisible=section||back||exploded||name==='regulation';array.show(rankVisible);
    uniforms.installedAction.value=Number(!rankVisible);
    lid.view(visible,name);
    // Apply the bench filter last. The next view restores every layer,
    // including the normally hidden sticks and the detached keyframe.
    const bench=visible&&benches[name];
    if(bench)for(const o of scene.children)o.visible=bench.includes(o);
    objects.shiftstop.visible=objects.blocks.visible;
    if(!objects.cast.visible)layers?.release();
  }
  function update(sounding,pedal,time,aux={}){
    const prior=travel
    soft=Number(!!aux.soft);travel=soft*shiftMm(aux.concert);
    if(prior!==travel)layers?.invalidate();
    const sostenuto=!!aux.sostenuto;
    uniforms.levers.value.set(soft,Number(sostenuto),Number(aux.depth??pedal));
    uniforms.trayLift.value=Number(pedal);
    uniforms.shiftTravel.value=travel*.001;
    objects.shiftstop.position.z=(shiftMm(aux.concert)-shiftMm(false))*.001;
    // Each float stores exactly 24 latch bits, including any held silent notes.
    const mask=uniforms.caught.value.set(0,0,0);
    if(sostenuto)for(let i=0;i<71;i++)if(aux.captured?.has(i+21)){
      const j=Math.floor(i/24);
      mask.setComponent(j,mask.getComponent(j)+(1<<(i%24)));
    }
    placeAction();
    array.update(sounding);notes.fill(0);
    for(const [midi,voice] of sounding){
      const i=midi-21;if(i<0||i>87)continue;
      const t=(voice.elapsed??time)-(voice.delay||0),gain=(voice.velocity??80)/127;
      notes[i*4]=voice.key||0;
      const lift=sostenuto&&aux.captured?.has(midi)?1:Math.max(+pedal,voice.damper||0);
      notes[i*4+1]=i<71?lift:0;
      notes[i*4+2]=t*(66+.88*i);
      notes[i*4+3]=t<0?0:Math.sqrt(gain)*Math.exp(-t*(.74+.018*i))*(i>=71?1:lift);
    }
    if(pedal||sostenuto)for(let i=0;i<71;i++){
      notes[i*4+1]=sostenuto&&aux.captured?.has(i+21)?1:Math.max(+pedal,notes[i*4+1]);
    }
    if(exploded)guides.update(notes,travel);
  }
  function pick(raycaster){return turned||cover>0?null:choose(raycaster,open,rankVisible,exploded);}
  function releaseCaches(){
    region?.release();region=null;
    layers?.release();mirrors.release();samples.release();
  }
  renderer.domElement?.addEventListener?.('webglcontextrestored',resetRegion)
  function dispose(){
    renderer.domElement?.removeEventListener?.('webglcontextrestored',resetRegion)
    region?.release();layers?.dispose();mirrors.dispose();samples.dispose();materials.dispose();ambient.dispose();timber.dispose();wireLight.dispose();deskLight.dispose();micro.dispose();array.dispose();
    for(const o of scene.children){o.geometry.dispose();if(o.material!==surface)o.material.dispose();}
    clipped.dispose();surface.dispose();scene.clear();
  }
  camera.position.fromArray(presets.grand.position);
  camera.lookAt(...presets.grand.target);
  onProgress(1);
  const points=landmarks(objects.dampers,uniforms);
  return {scene,camera,draw,still,forget:samples.forget,update,pick,pedalAt,points,dispose,releaseCaches,presets,setOpenwork,setFallboard,setLid,setDesk,setHighlight,prepareCamera,keys};
}
