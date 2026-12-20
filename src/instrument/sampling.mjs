// All samples in a presentation frame see exactly the same strings,
// pedals and camera. The two-pass path may reuse its buffer outside
// moving silhouettes only while the projection is unchanged.
import * as T from 'three'

const grids=[
  [],
  [[0,0]],
  [[-.265,-.265],[.265,.265]],
  [[-.353,.095],[.094,-.353],[.259,.258]],
  [[-.375,-.125],[.125,-.375],[.375,.125],[-.125,.375]]
]

export function sampling(renderer){
  const size=new T.Vector2(),projection=new T.Matrix4(),inverse=new T.Matrix4()
  const material=new T.ShaderMaterial({
    uniforms:{previous:{value:null}},
    transparent:true,toneMapped:false,depthWrite:false,depthTest:false,
    blending:T.CustomBlending,blendSrc:T.ConstantAlphaFactor,blendDst:T.OneMinusConstantAlphaFactor,
    vertexShader:`
      void main(){gl_Position=vec4(position,1.);}
    `,
    fragmentShader:`
      uniform sampler2D previous;
      void main(){gl_FragColor=texelFetch(previous,ivec2(gl_FragCoord.xy),0);}
    `
  })
  const vertices=new T.BufferGeometry()
  vertices.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3))
  vertices.setIndex([0,1,2])
  const pass=new T.Mesh(vertices,material),eye=new T.Camera()
  pass.frustumCulled=false
  const original=new T.Vector4(),clip=new T.Vector4()
  let buffer,still,target,checked=false,failed=false
  // Three's framebuffer copy always starts at destination (0,0). Use a
  // colour-only target to address the same rectangle on both sides of a
  // WebGL 2 resolve. Its texture replaces the usual first-sample texture.
  function copy(crop){
    if(!crop||failed){
      renderer.copyFramebufferToTexture(buffer)
      return true
    }
    const {x,y,z,w}=crop
    const gl=renderer.getContext()
    try{
      renderer.setRenderTarget(target)
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER,null)
      gl.blitFramebuffer(x,y,z,w,x,y,z,w,gl.COLOR_BUFFER_BIT,gl.NEAREST)
    }finally{renderer.setRenderTarget(null)}
    if(!checked){
      checked=true
      failed=gl.getError()!==gl.NO_ERROR
    }
    return !failed
  }
  function drop(){
    if(target)target.dispose()
    else buffer?.dispose()
    target=buffer=null
    checked=false
  }
  function blend(texture,alpha){
    const clear=renderer.autoClear
    try{
      renderer.autoClear=false
      material.uniforms.previous.value=texture
      material.blendAlpha=alpha
      renderer.render(pass,eye)
    }finally{
      renderer.autoClear=clear
      material.uniforms.previous.value=null
    }
  }
  // Only when changing assemblies via the camera menu. WebGL need not
  // retain the drawing buffer between presentation frames.
  function remember(){
    forget()
    renderer.getDrawingBufferSize(size)
    still=new T.FramebufferTexture(size.x,size.y)
    renderer.copyFramebufferToTexture(still)
  }
  function forget(){
    still?.dispose()
    still=null
  }
  function dissolve(alpha){
    if(!still)return
    renderer.getDrawingBufferSize(size)
    if(alpha<=0||size.x!==still.image.width||size.y!==still.image.height)forget()
    else blend(still,alpha)
  }
  function draw(scene,camera,count,offset,render=i=>renderer.render(scene,camera),region){
    if(count===1){render(0);return}
    renderer.getDrawingBufferSize(size)
    if(buffer?.image.width!==size.x||buffer.image.height!==size.y||!!target!==!!region){
      drop()
      if(region){
        target=new T.WebGLRenderTarget(size.x,size.y,{depthBuffer:false,minFilter:T.NearestFilter,magFilter:T.NearestFilter})
        buffer=target.texture
      }else buffer=new T.FramebufferTexture(size.x,size.y)
    }
    // Reinitialization is needed only after WebGL context restoration.
    if(target)renderer.initRenderTarget(target)
    projection.copy(camera.projectionMatrix)
    inverse.copy(camera.projectionMatrixInverse)
    const grid=grids[count]
    let saved=false,complete=false,crop
    try{
      const mode=region?.begin(camera,size,buffer)
      if(mode==='repeat'){
        blend(buffer,1)
        complete=true
        return
      }
      if(region&&!failed&&!renderer.getScissorTest())crop=region.bounds()
      if(crop){
        renderer.getScissor(original)
        const {x,y,z,w}=crop
        // Three rounds CSS scissor values on set and floors them after
        // switching render targets. Bias within one physical pixel so
        // both conversions agree even for a fractional pixel ratio.
        clip.set(x+.125,y+.125,z-x+.125,w-y+.125).divideScalar(renderer.getPixelRatio())
        renderer.setScissor(clip)
      }
      for(const [i,[x,y]] of grid.entries()){
        const m=camera.projectionMatrix.elements
        m[8]=projection.elements[8]+2*x/size.x
        m[9]=projection.elements[9]+2*y/size.y
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
        // One set of mirrors per frame. Account for the sample offset
        // when looking up the two screen-projected receivers.
        offset.set(x-grid[0][0],y-grid[0][1])
        // The canvas is not preserved between presentations. The second
        // pass must restore the whole image, then blend only the crop.
        if(crop)renderer.setScissorTest(i===0)
        render(i)
        if(i>0){
          if(crop)renderer.setScissorTest(true)
          blend(buffer,i/(i+1))
        }
        if(i+1<grid.length&&!copy(crop)){
          // A rejected partial resolve leaves the retained image intact.
          // Rebuild the full first sample before using the original copy.
          renderer.setScissorTest(false)
          render(i)
          copy()
        }
      }
      if(mode==='refresh'){
        copy(crop)
        saved=true
      }
      complete=true
    }finally{
      if(crop){
        renderer.setScissorTest(false)
        renderer.setScissor(original)
      }
      region?.end(saved)
      if(!complete)region?.invalidate()
      offset.set(0,0)
      camera.projectionMatrix.copy(projection)
      camera.projectionMatrixInverse.copy(inverse)
    }
  }
  function release(){
    forget()
    drop()
  }
  function dispose(){
    release()
    material.dispose()
    vertices.dispose()
  }
  return {draw,remember,dissolve,forget,release,dispose}
}
