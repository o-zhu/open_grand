// Both displays use the live renderer. In the close shot the film gate is
// the physical panel itself: map x and z onto the surface in metres.
import * as T from 'three'
import {livePaint} from '../../src/board/live-paint.mjs'
import {field} from '../../src/board/field.mjs'
import {fps,frames} from './timeline.mjs'
import {clamp} from './cameras.mjs'
const points=field.nx*field.nz
export function plate(scene,grids){
  const w=2400,h=1632,px=Math.min((w-18)/2.13,(h-18)/1.43)
  const canvas=document.createElement('canvas')
  canvas.style.cssText='position:fixed;left:-3000px;top:0;width:'+w+'px;height:'+h+'px'
  document.body.appendChild(canvas)
  const paint=livePaint(canvas,12)
  paint.resize()
  const texture=new T.CanvasTexture(canvas)
  texture.colorSpace=T.SRGBColorSpace
  texture.anisotropy=4
  const mat=scene.getObjectByName('spruce').material
  const dye={value:0}
  Object.assign(mat.uniforms,{surfaceMap:{value:texture},fieldAlpha:dye})
  mat.fragmentShader='uniform sampler2D surfaceMap; uniform float fieldAlpha;\n'+mat.fragmentShader.replace(
    '#include <tonemapping_fragment>',`#include <tonemapping_fragment>
     if(fieldAlpha>.0 && (f==64 || f==16) && n.y>.45 && P.y>.8315 && P.y<.866){
       vec2 uv=(P.xz-vec2(1.62,0.))*vec2(${px/w},${px/h})+.5;
       vec4 v=texture2D(surfaceMap,uv);
       gl_FragColor.rgb=mix(gl_FragColor.rgb,v.rgb*(.82+.27*min(1.,gl_FragColor.r)),v.a*fieldAlpha);
     }`)
  const values=new Float32Array(points)
  if(grids.length!==points*frames)throw Error('Bad vibration table')
  function update(time,notes,mix){
    const offset=Math.min(frames-1,Math.max(0,Math.floor(time*fps)))*points
    for(let k=0;k<points;k++)values[k]=grids[offset+k]/65535
    const bright=[]
    for(const [m,n] of notes){
      const age=n.elapsed-n.delay
      if(age>=0&&age<.23)bright.push([m,clamp(1-age/.23)**2])
    }
    paint.draw(values,1,false,bright,null)
    texture.needsUpdate=true; dye.value=mix
  }
  return {canvas,update,off(){dye.value=0},dispose(){texture.dispose();canvas.remove()}}
}
