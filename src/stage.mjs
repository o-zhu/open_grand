import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {createInstrument,openView} from './instrument/scene.mjs'
import {diagrams,viewGroups} from './views.mjs'
export {actionViews,pianoViews,viewGroups} from './views.mjs'
import {annotations} from './annotations.mjs'
import {createAction,samePose} from './action/scene.mjs'
const sections=new Set([...Object.keys(viewGroups.Mechanism),...Object.keys(viewGroups.Construction),'underside','pedals','casters','fallboard','checks','treblebell'])
const keyParts={
  side:['Balance pin','Capstan','Jack','Wippen','Knuckle','Hammer','Backcheck','Damper'],
  whole:['Key','Balance pin','Wippen','Hammer','Damper','Underlever'],
  escapement:['Jack','Let-off button','Repetition lever','Knuckle','Wippen'],
  hammer:['Hammer','String','Knuckle','Backcheck','Damper'],
  damper:['Damper','String','Underlever','Backcheck']
}
const $=id=>document.getElementById(id)
const noMotion=matchMedia('(prefers-reduced-motion: reduce)')
const project=new T.Vector3()
function landmarks(model,name,w,h){
  const pts=[]
  const bench=diagrams.has(name)
  for(const {label,position} of model.points(name)){
    if(!bench&&!keyParts[name]?.includes(label))continue
    const p=project.fromArray(position).project(model.camera)
    if(Math.abs(p.x)>.997||Math.abs(p.y)>.97||Math.abs(p.z)>1)continue
    const x=(p.x+1)*w/2,y=(1-p.y)*h/2
    pts.push({label,x,y})
  }
  return pts
}
export async function makeStage(onPlay,onError,gesture,onPedal,requestDraw=()=>{},initial='piano'){
  const canvas=$('stage'),space=$('space'),poster=$('poster')
  const captions=annotations($('leaders'),canvas)
  // Both profiles use the browser's WebGL 2 implementation. The Windows
  // profile avoids a second full geometry pass and forced Retina scaling.
  const windows=navigator.userAgentData?.platform==='Windows'||/^Win/i.test(navigator.platform)||/\bWindows\b/i.test(navigator.userAgent)
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,stencil:true,powerPreference:'high-performance'})
  renderer.setClearColor(0,0);renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1;renderer.outputColorSpace=T.SRGBColorSpace
  // The action is a separate small model. A direct link to it doesn't
  // need the grand's geometry, light maps or retained render surfaces.
  const study=initial==='action'
  let instrument=study?null:await createInstrument(renderer),loading=null
  // Keep the quality choice for the lifetime of the stage. Coarse-pointer
  // devices and smaller CPUs keep the native multisampling and analytical
  // wire filter without the cost of another geometry pass.
  const passes=windows||matchMedia('(pointer: coarse)').matches||(navigator.hardwareConcurrency||4)<=4?1:2
  let action=study?createAction():null,model=action||instrument,name=study?'side':'grand'
  let tab=initial,orbit,active=false,dirty=true,labels=true
  let w=0,h=0,benchHeight=0,focus=null,pointer=null,frame=0,lastLabel=0,lost=false,fade=0
  const ray=new T.Raycaster()
  const dirtyIt=()=>{
    if(dirty)return
    dirty=true
    requestDraw()
  }
  function interrupt(){
    focus=null;fade=0
    instrument?.forget()
  }
  function controls(){
    orbit?.dispose()
    orbit=new OrbitControls(model.camera,canvas)
    orbit.minDistance=model===action?.032:.058
    orbit.maxDistance=model===action?1.8:14
    orbit.enableDamping=false
    orbit.zoomSpeed=.76;orbit.rotateSpeed=.76;orbit.panSpeed=.85
    // Input changes the camera, never the mesh or sampling path. A click
    // alone needs no render. Refit moving callouts once a drag finishes.
    orbit.addEventListener('start',()=>{
      if(focus)dirtyIt()
      interrupt();active=true
    })
    orbit.addEventListener('change',dirtyIt)
    orbit.addEventListener('end',()=>{
      active=false
      if(labels&&(model===action||diagrams.has(name)))dirtyIt()
    })
  }
  function targetFov(preset,inset=0){
    const min=preset.minAspect??preset.aspect??1.4
    const margin=model===action?(w<650?1.08:1.15):(name==='grand'?.985:1.025)
    return Math.atan(Math.tan(preset.fov*Math.PI/360)*Math.max(h/(h-inset),min*h/w)*margin)*360/Math.PI
  }
  function fit(){
    if(!model)return
    const preset=model.presets[name]
    if(w===0||h===0||!preset)return
    const c=model.camera
    c.aspect=w/h
    // Reserve room for the pedal at full stroke above the toolbar.
    // A view offset keeps the camera, pointer ray and labels together.
    benchHeight=diagrams.has(name)?Math.max(0,canvas.getBoundingClientRect().bottom-$('workshop').getBoundingClientRect().top):0
    const inset=name==='grand'?Math.min(h*.16,Math.min(64,Math.max(34,h*.065))):
      name==='backaction'?0:Math.min(.42*h,Math.max(0,benchHeight-(name==='pedalpath'?.075:.016)*h))
    c.fov=targetFov(preset,inset)
    if(inset)c.setViewOffset(w,h,0,inset/2,w,h)
    else c.clearViewOffset()
    dirtyIt()
  }
  let resizePending=true
  function size(){
    w=canvas.clientWidth;h=canvas.clientHeight
    if(!w||!h){dirty=false;return}
    resizePending=true
    captions.invalidate()
    fit()
  }
  function allocate(){
    // Resizing clears the framebuffer. ResizeObserver can run between
    // the draw and the paint, so only allocate as part of the next draw.
    resizePending=false
    // Keep a single sample grid through touch, orbit, playback and rest.
    // Changing the backing store at pointer-down previously shifted every
    // highlight, even when the camera matrix stayed exactly the same.
    const maxSide=renderer.capabilities.maxTextureSize
    const dpr=windows?Math.min(1.25,Math.max(1,devicePixelRatio)):Math.min(2.75,Math.max(2,devicePixelRatio))
    const ratio=Math.min(dpr,Math.sqrt((windows?2073600:6291456)/(w*h)),maxSide/Math.max(w,h))
    if(canvas.width!==Math.floor(w*ratio)||canvas.height!==Math.floor(h*ratio))
      renderer.setDrawingBufferSize(w,h,ratio)
  }
  const fingers=new Map()
  function releaseFinger(id){
    if(!fingers.has(id))return
    const midi=fingers.get(id)
    fingers.delete(id)
    if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id)
    if(midi&&!Array.from(fingers.values()).includes(midi))gesture(midi,false)
  }
  function releaseAll(){for(const id of fingers.keys())releaseFinger(id)}
  const atLid=p=>p==='grand'||p==='lacquer'
  let lid='full',desk=true,glint=true,cover=0
  function dissolve(){
    const start=performance.now()
    fade=1
    focus=t=>{
      fade=1-T.MathUtils.smoothstep(t-start,0,258)
      if(!fade)focus=null
    }
  }
  function setLid(position,animate=true){
    if(position===lid)return
    if(!instrument){lid=position;return}
    const cross=animate&&frame&&!lost&&atLid(name)&&!noMotion.matches
    if(cross)instrument.still(passes,fade)
    instrument.setLid(position)
    lid=position
    if(cross)dissolve()
    dirtyIt()
  }
  function setDesk(on,animate=true){
    if(on===desk)return
    if(!instrument){desk=on;return}
    const cross=animate&&frame&&!lost&&model===instrument&&!openView(name)&&!noMotion.matches
    if(cross)instrument.still(passes,fade)
    desk=on
    instrument.setDesk(desk)
    if(cross)dissolve()
    dirtyIt()
  }
  function setFallboard(closure){
    cover=closure
    if(!instrument||model!==instrument)return
    instrument.setFallboard(closure)
    dirtyIt()
  }
  function preset(to,animate=true){
    releaseAll()
    if(!model){space.dataset.pose=name=to;return}
    if(!model.presets[to])return
    const c=model.camera,p=model.presets[to]
    const motion=animate&&!lost&&!noMotion.matches&&model===instrument&&to!==name
    // A path across a removed lid or through the keybed would cut through
    // solid pieces. Dissolve between these projections, travel within one.
    const cross=motion&&(openView(to)!==openView(name)||sections.has(to)||sections.has(name)||
      lid!=='full'&&atLid(to)!==atLid(name))
    if(cross)instrument.still(passes,fade)
    else interrupt()
    const before=c.position.clone(),oldTarget=orbit.target.clone(),oldFov=c.fov
    const fromInset=c.view?.enabled?c.view.offsetY:0
    name=to
    captions.clear()
    space.dataset.pose=to
    if(model===instrument)instrument.setOpenwork(openView(to),to)
    fit()
    focus=null
    if(motion&&!cross){
      const inset=c.view?.enabled?c.view.offsetY:0
      const dest=new T.Vector3(...p.position),target=new T.Vector3(...p.target)
      const a=new T.Spherical().setFromVector3(before.clone().sub(oldTarget)),b=new T.Spherical().setFromVector3(dest.clone().sub(target))
      if(Math.abs(a.theta-b.theta)>Math.PI)a.theta+=Math.sign(b.theta-a.theta)*2*Math.PI
      const then=performance.now()
      focus=t=>{
        const x=Math.min(1,Math.max(0,(t-then)/660)),s=x*x*(3-2*x)
        orbit.target.lerpVectors(oldTarget,target,s)
        c.position.setFromSphericalCoords(a.radius*(b.radius/a.radius)**s,T.MathUtils.lerp(a.phi,b.phi,s),T.MathUtils.lerp(a.theta,b.theta,s)).add(orbit.target)
        c.fov=T.MathUtils.lerp(oldFov,targetFov(p,inset*2),s)
        if(inset||fromInset)c.setViewOffset(w,h,0,T.MathUtils.lerp(fromInset,inset,s),w,h)
        c.updateProjectionMatrix()
        if(x===1)focus=null
      }
    }else{
      c.position.fromArray(p.position);orbit.target.fromArray(p.target)
      if(cross)dissolve()
    }
    orbit.update();dirtyIt()
  }
  function needGrand(){
    if(loading)return
    loading=createInstrument(renderer).then(grand=>{
      instrument=grand
      grand.setLid(lid);grand.setDesk(desk);grand.setHighlight(glint)
      grand.setFallboard(cover)
      // Users may have returned to the action or selected a different
      // camera during the load. Only show the current choice.
      if(tab==='piano'||tab==='score'){select(tab,name);requestDraw()}
    }).catch(error=>{
      loading=null
      if(!model)document.body.dataset.scene='fallback'
      onError(error)
    })
  }
  function select(view,pose){
    releaseAll()
    active=false;interrupt();pointer=null
    tab=view
    if(tab==='board'){releaseCaches();return}
    if(tab==='action'){
      releaseCaches()
      action??=createAction()
    }
    model=tab==='action'?action:instrument
    if(!model){
      orbit?.dispose();orbit=null;captions.clear()
      space.dataset.pose=name=pose
      frame=0;canvas.style.visibility='hidden'
      document.body.dataset.scene='loading'
      needGrand()
      return
    }
    if(!orbit||orbit.object!==model.camera)controls()
    captions.clear()
    name=pose;size();preset(pose,false)
  }
  // Keep at most two submissions in flight on fast displays or Windows. A zero
  // timeout probes completion without waiting for the GPU. Drop the
  // obsolete pose if busy and retry from the audio clock next refresh.
  const gl=renderer.getContext(),pending=[]
  function releaseCaches(){
    if(lost)return
    for(const sync of pending)gl.deleteSync(sync)
    pending.length=0
    instrument?.releaseCaches()
    dirty=true
  }
  function busy(fast){
    if(fast&&pending.length<2)return false
    if(fast&&gl.clientWaitSync(pending[0],0,0)===gl.TIMEOUT_EXPIRED)return true
    while(pending.length>(fast?1:0))gl.deleteSync(pending.shift())
    return false
  }
  let previousPose
  function update(notes,pedal,time,selected,force,aux){
    if(lost||!model||tab==='board'||!w||!h)return
    const t=performance.now()
    if(!dirty&&!force&&!focus)return
    const throttle=windows||aux.fastDisplay
    if(busy(throttle)){dirty=true;return}
    if(resizePending)allocate()
    // OrbitControls already applies input events synchronously (no
    // damping). Recomputing a stationary orbit every frame can drift by
    // a few ulps, defeating exact camera-matrix comparisons.
    if(focus){focus(t);orbit.update();if(!focus)dirty=true}
    let paint=true
    if(model===action){
      const pose={soft:aux.soft,concert:aux.concert,...selected}
      paint=dirty||!samePose(previousPose,pose)
      if(paint){
        model.update(pose.midi,pose)
        renderer.render(model.scene,model.camera)
        previousPose=pose
      }
    }else{
      model.update(notes,pedal,time,aux)
      model.prepareCamera()
      instrument.draw(passes,fade)
    }
    if(throttle&&paint){
      const sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0)
      if(sync)pending.push(sync)
    }
    if(!frame++){canvas.style.visibility='';poster.style.opacity='0';document.body.dataset.scene='ready'}
    if(labels&&(model===action||diagrams.has(name))&&(dirty||t-lastLabel>40)){
      captions.show(name,landmarks(model,name,w,h),w,h,active||!!focus);lastLabel=t
    }
    if(labels&&diagrams.has(name))$('leaders').style.opacity=1-fade
    else if(model===action)$('leaders').style.opacity=1
    dirty=false
  }
  controls();size();preset(name,false)
  const observer=new ResizeObserver(size)
  observer.observe(canvas);observer.observe($('workshop'))
  document.fonts.ready.then(()=>{captions.invalidate();dirtyIt()})
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();pending.length=0;lost=true;onError('Graphics interrupted. Waiting for the device to recover.')})
  canvas.addEventListener('webglcontextrestored',()=>{lost=false;dirty=true;requestDraw()})
  function pick(e,pedal=false){
    const rect=canvas.getBoundingClientRect()
    ray.setFromCamera({x:2*(e.clientX-rect.left)/rect.width-1,y:1-2*(e.clientY-rect.top)/rect.height},model.camera)
    return pedal?model.pedalAt(ray):model.pick(ray)
  }
  function pressFinger(e,midi){
    const id=e.pointerId,previous=fingers.get(id)
    if(midi===previous)return
    fingers.set(id,midi)
    if(previous&&!Array.from(fingers.values()).includes(previous))gesture(previous,false)
    if(midi)gesture(midi,true,e.pointerType==='pen'?Math.round(e.pressure*127):0)
  }
  // On the keyboard the key descends at touch-down. A pointer that starts
  // outside the keys still belongs to the orbit and zoom controls.
  canvas.addEventListener('pointerdown',e=>{
    if(e.button||!model||name!=='keys'||model!==instrument||!gesture)return
    const midi=pick(e)
    if(!(midi>=21&&midi<=108))return
    e.stopImmediatePropagation();pointer=null;interrupt()
    canvas.setPointerCapture(e.pointerId)
    pressFinger(e,midi)
  },true)
  canvas.addEventListener('pointermove',e=>{
    if(!fingers.has(e.pointerId))return
    e.stopImmediatePropagation()
    const m=pick(e)
    pressFinger(e,m>=21&&m<=108?m:null)
  },true)
  for(const type of ['pointerup','pointercancel','lostpointercapture']){
    canvas.addEventListener(type,e=>{
      if(!fingers.has(e.pointerId))return
      e.stopImmediatePropagation()
      releaseFinger(e.pointerId)
    },true)
  }
  window.addEventListener('blur',releaseAll)
  canvas.addEventListener('pointerdown',e=>{pointer=e.button===0&&e.isPrimary?[e.clientX,e.clientY]:null})
  // A one-pixel pan at the tuning pins can be smaller than the controls'
  // world-space change threshold. Present it on that first input as well.
  canvas.addEventListener('wheel',dirtyIt,{passive:true})
  canvas.addEventListener('pointermove',e=>{
    if(active)dirtyIt()
    if(pointer&&Math.hypot(pointer[0]-e.clientX,pointer[1]-e.clientY)>6)pointer=null
  })
  canvas.addEventListener('pointercancel',()=>{pointer=null})
  canvas.addEventListener('pointerup',e=>{
    if(!pointer||!model)return
    pointer=null
    if(model===action){onPlay(null);return}
    if(onPedal&&(name==='pedals'||name==='pedalpath')){
      const code=pick(e,true)
      if(code){onPedal(code);return}
    }
    const midi=pick(e)
    if(midi>=21&&midi<=108)onPlay(midi)
  })
  return {select,preset,setLid,setDesk,setFallboard,update,releaseCaches,refresh:dirtyIt,
    pending:()=>!!model&&!lost&&tab!=='board'&&w>0&&h>0&&(dirty||!!focus),
    setLights:v=>{glint=v;instrument?.setHighlight(v);dirtyIt()},labels:v=>{labels=v;captions.clear();dirtyIt()}}
}
