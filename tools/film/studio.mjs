import * as T from 'three'
import {createInstrument,openView} from '../../src/instrument/scene.mjs'
import {at,smooth,cuts} from './cameras.mjs'
import {fps,duration} from './timeline.mjs'
import {performance as scoreClock} from './perform.mjs'
import {plate} from './board.mjs'
import {softbox} from './light.mjs'
import {exposure} from './exposure.mjs'
import {titles} from './titles.mjs'
import {portraitTitles,reframe} from './portrait.mjs'
const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h})
function paper(w,h){
  const c=canvas(w,h).getContext('2d',{alpha:false})
  c.scale(w,h)
  function wash(x,y,r,colors){
    const g=c.createRadialGradient(x,y,0,x,y,r)
    for(const [f,value]of colors)g.addColorStop(f,value)
    c.fillStyle=g;c.fillRect(0,0,1,1)
  }
  wash(.53,.53,.71,[[0,'#4e3b30'],[.54,'#241c18'],[1,'#0b0a0a']])
  wash(.47,.71,.6,[[0,'#ad875baa'],[.45,'#85573844'],[1,'#60291700']])
  wash(.73,.18,.54,[[0,'#77716d1a'],[1,'#97928d00']])
  return c.canvas
}
// Move each rigid group along its own assembly axis. The action remains
// a complete working mechanism even while sliding out of the keybed.
function explode(scene){
  const members=scene.children.filter(o=>o.visible&&(o.position.y!==0||o.position.x!==0))
    .map(o=>[o,o.position.x,o.position.y])
  const guides=scene.getObjectByName('Alignment')
  return amount=>{
    for(const [obj,x,y] of members){
      obj.position.x=x*amount;obj.position.y=y*amount
    }
    guides.visible=amount>.999
    guides.material.opacity=.21*smooth((amount-.999)/.001)
  }
}
export async function open({width:w,height:h,supersample=1,samples=1,lettering=true}){
  const portrait=h>w,letter=portrait?portraitTitles:titles
  const sw=Math.round(w*supersample),sh=Math.round(h*supersample)
  const [wasm,sheets,grids,...fonts]=await Promise.all([
    fetch('./physical.wasm').then(r=>r.arrayBuffer()),
    fetch('./scores').then(r=>r.json()),
    fetch('./grids').then(r=>r.arrayBuffer()),
    ...['serif','italic','sans'].map(name=>new FontFace('film'+name,'url(./'+name+'.woff2)').load())
  ])
  fonts.forEach(f=>document.fonts.add(f))
  const clock=scoreClock(new WebAssembly.Module(wasm),sheets)
  const renderer=new T.WebGLRenderer({canvas:canvas(sw,sh),alpha:true,antialias:true,preserveDrawingBuffer:true})
  renderer.setSize(sw,sh,false)
  renderer.setClearColor(0,0)
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.outputColorSpace=T.SRGBColorSpace
  const piano=await createInstrument(renderer)
  const {camera,scene}=piano
  // The close lens sees a wider arc of speaking wire than the action
  // viewport, so extend the cutaway mask beyond the far edge of frame.
  const strings=scene.getObjectByName('strings').material
  strings.fragmentShader=strings.fragmentShader.replace('smoothstep(.769,.805,P.x)','smoothstep(.94,1.15,P.x)')
  const lighting=softbox(renderer,scene)
  const board=plate(scene,new Uint16Array(grids))
  const film=exposure(renderer,w,h,sw,sh)
  const ctx=canvas(w,h).getContext('2d',{alpha:false,willReadFrequently:true})
  const background=paper(w,h)
  const vignette=canvas(w,h).getContext('2d')
  vignette.scale(w,h)
  const dark=vignette.createRadialGradient(.5,.47,.19,.5,.47,.735)
  dark.addColorStop(0,'#07060400');dark.addColorStop(.59,'#08060412');dark.addColorStop(1,'#05030274')
  vignette.fillStyle=dark;vignette.fillRect(0,0,1,1)
  const context=renderer.getContext(),debug=context.getExtension('WEBGL_debug_renderer_info')
  const info={duration,keys:piano.keys.length,gpu:debug?context.getParameter(debug.UNMASKED_RENDERER_WEBGL):'WebGL 2',w,h,sw,sh,fps,samples}
  let view,move
  const surface=scene.getObjectByName('spruce').material
  function sample(time,shot,r,theta,j,n){
    if(portrait)reframe(shot)
    const {pose,view:mode,separation,index}=shot
    if(view!==mode){
      const real=mode==='live'?'grand':mode
      piano.setOpenwork(openView(real),real)
      surface.uniforms.highlight.value=['keys','hammers','checks'].includes(mode)?.5:.26
      move=mode==='exploded'?explode(scene):null
      view=mode
    }
    const {notes,lift,aux,time:score}=clock(time)
    piano.update(notes,lift,score,aux)
    if(move)move(separation)
    lighting.illuminate(mode,cuts[index].pose(.5))
    const [x,y,z,a,b,c,fov,shift,aperture,roll=0]=pose
    camera.position.set(x,y,z);camera.lookAt(a,b,c);camera.rotateZ(roll*Math.PI/180)
    camera.aspect=sw/sh;camera.fov=fov
    const dx=aperture*r*Math.cos(theta),dy=aperture*r*Math.sin(theta)
    const optical=sh/(2*Math.hypot(x-a,y-b,z-c)*Math.tan(fov*Math.PI/360))
    camera.translateX(dx);camera.translateY(dy)
    // A deterministic subpixel dither suppresses sparkle on the wire bank.
    const sx=n===1?0:.77*((j+.5)/n-.5)
    const sy=n===1?0:.77*(((j*(n>4?3:1)+.5)%n)/n-.5)
    camera.setViewOffset(sw,sh,-shift*sw-dx*optical+sx,(shot.up||0)*sh+dy*optical+sy,sw,sh)
    piano.prepareCamera(camera)
    surface.uniforms.deskPresent.value=Number(scene.getObjectByName('rest').visible)
    renderer.render(scene,camera)
  }
  function draw(t){
    const s=at(t)
    if(s.field||s.view==='live')board.update(t,clock(t).notes,s.field)
    else board.off()
    const count=samples
    for(let i=0;i<count;i++){
      const time=Math.min(s.end-.000001,Math.max(s.start,t+((i+.5)/count-.5)*.58/fps))
      const j=(i+Math.floor(count/2))%count
      const r=count===1?0:Math.sqrt((j+.5)/count)
      sample(time,at(time),r,2.399963229728653*j,i,count)
      film.sample(i,count)
    }
    film.resolve()
    ctx.drawImage(background,0,0)
    ctx.drawImage(renderer.domElement,0,0,w,h,0,0,w,h)
    ctx.drawImage(vignette.canvas,0,0)
    if(lettering)letter(ctx,t,s,board.canvas)
    if(context.isContextLost())throw Error('Context lost')
    return ctx.canvas
  }
  return {info,draw,dispose(){board.dispose();lighting.dispose();film.dispose();piano.dispose();renderer.dispose()}}
}
