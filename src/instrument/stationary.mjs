// Static opaque parts between camera, assembly and action-shift changes.
// Everything else (including both reflecting surfaces) stays in the live pass.
// Layer zero remains the complete instrument for navigation and picking.
import * as T from 'three'
import {hammerOcclusion} from './occlusion.mjs'

const fixed=new Set(['spruce','base','bed','case','blocks','keyframe','bridge','tail',
  'cast','wrest-right','wrest-left','guide','lid','fly','prop','half','rest','Rails','Action frame'])
const background=1,live=2

export function stationary(renderer,scene){
  const gl=renderer.getContext?.()
  if(!gl?.getContextAttributes()?.stencil||gl.getParameter(gl.DEPTH_BITS)!==24)return null
  for(const o of scene.children)o.layers.enable(fixed.has(o.name)?background:live)
  const visibility=hammerOcclusion(gl,scene,live)
  const material=new T.ShaderMaterial({
    uniforms:{colorMap:{value:null},depthMap:{value:null},mask:{value:null},held:{value:null},retained:{value:false}},
    toneMapped:false,depthFunc:T.AlwaysDepth,
    vertexShader:'void main(){gl_Position=vec4(position,1.);}',
    fragmentShader:`
      uniform highp sampler2D colorMap,depthMap,mask,held;
      uniform bool retained;
      void main(){
        ivec2 p=ivec2(gl_FragCoord.xy);
        // Outside the motion mask, restore the resolved image and put
        // its depth in front of every live surface. Marked tiles use
        // this sample's original static colour and depth as usual.
        if(retained&&texelFetch(mask,p>>3,0).r<.5){
          gl_FragColor=texelFetch(held,p,0);
          gl_FragDepth=0.;
          return;
        }
        gl_FragColor=texelFetch(colorMap,p,0);
        gl_FragDepth=texelFetch(depthMap,p,0).r;
      }`
  })
  const vertices=new T.BufferGeometry()
  vertices.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3))
  const plane=new T.Mesh(vertices,material)
  plane.layers.set(live)
  plane.frustumCulled=false
  plane.renderOrder=-1
  const size=new T.Vector2(),slots=new Map()
  // Allow eight bytes per screen pixel per sample and reserve 12 MiB
  // for the lid. On smaller devices avoid retaining large tablet frames.
  const compact=navigator.deviceMemory<=4||matchMedia('(pointer: coarse)').matches
  const budget=(compact?32:112)*1024*1024
  let failed=false
  function fits(count){
    if(failed)return false
    renderer.getDrawingBufferSize(size)
    if(8*size.x*size.y*count+12*1024*1024<=budget)return true
    release()
    return false
  }
  function invalidate(){
    for(const entry of slots.values())entry.valid=false
  }
  function restored(){
    for(const entry of slots.values()){entry.checked=false;entry.query=null}
    invalidate()
  }
  renderer.domElement.addEventListener('webglcontextrestored',restored)
  function release(){
    for(const entry of slots.values()){visibility?.clear(entry);entry.target.dispose()}
    slots.clear()
    material.uniforms.colorMap.value=material.uniforms.depthMap.value=null
  }
  function dispose(){
    renderer.domElement.removeEventListener('webglcontextrestored',restored)
    release()
    visibility?.dispose()
    material.dispose()
    vertices.dispose()
  }
  function retain(mask,held){
    material.uniforms.mask.value=mask
    material.uniforms.held.value=held
  }
  function draw(camera,index){
    const output=renderer.getRenderTarget(),mask=camera.layers.mask
    if(output)size.set(output.width,output.height)
    else renderer.getDrawingBufferSize(size)
    let entry=slots.get(index)
    if(!entry){
      // The lid stores linear HDR radiance. The screen stores the original
      // ACES/sRGB result after hardware MSAA, one texture per spatial sample.
      const depthTexture=new T.DepthTexture(size.x,size.y)
      if(!output){
        depthTexture.format=T.DepthStencilFormat
        depthTexture.type=T.UnsignedInt248Type
      }
      const target=new T.WebGLRenderTarget(size.x,size.y,{
        type:output?.texture.type??T.UnsignedByteType,depthTexture,stencilBuffer:!output
      })
      entry={target,view:new T.Matrix4(),projection:new T.Matrix4()}
      slots.set(index,entry)
    }
    const {target,view,projection}=entry
    try{
      if(!entry.valid||target.width!==size.x||target.height!==size.y||
        !view.equals(camera.matrixWorldInverse)||!projection.equals(camera.projectionMatrix)){
        visibility?.clear(entry)
        entry.valid=false
        if(target.width!==size.x||target.height!==size.y){
          entry.checked=false
          target.setSize(size.x,size.y)
        }
        camera.layers.set(background)
        if(output)renderer.setRenderTarget(target)
        renderer.render(scene,camera)
        if(!output){
          // Copy colour and depth together on the GPU. Requesting the same
          // packed depth/stencil format as the canvas is required by WebGL 2.
          renderer.setRenderTarget(target)
          // Clear the destination before reusing its attachments. ANGLE
          // on Vulkan can otherwise lose the resolve after a view change.
          renderer.clear()
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER,null)
          gl.blitFramebuffer(0,0,size.x,size.y,0,0,size.x,size.y,
            gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT,gl.NEAREST)
        }
        renderer.setRenderTarget(output)
        if(gl.isContextLost())return
        // Validate a new allocation once. Asking the driver for errors on
        // every camera delta can serialize the browser and the GPU.
        if(!entry.checked&&gl.getError()!==gl.NO_ERROR){
          // A driver that cannot resolve the depth attachment keeps the
          // original complete render path. Never show stale colour or depth.
          failed=true
          camera.layers.mask=mask
          dispose()
          renderer.render(scene,camera)
          return
        }
        view.copy(camera.matrixWorldInverse)
        projection.copy(camera.projectionMatrix)
        entry.checked=entry.valid=true
      }
      material.uniforms.colorMap.value=target.texture
      material.uniforms.depthMap.value=target.depthTexture
      camera.layers.set(live)
      material.uniforms.retained.value=!output&&!!material.uniforms.mask.value
      if(!output)visibility?.before(entry,camera,material.uniforms.retained.value)
      scene.add(plane)
      renderer.render(scene,camera)
    }finally{
      visibility?.after()
      scene.remove(plane)
      camera.layers.mask=mask
      if(renderer.getRenderTarget()!==output)renderer.setRenderTarget(output)
    }
  }
  return {draw,retain,invalidate,dispose,fits,release,get available(){return !failed}}
}
