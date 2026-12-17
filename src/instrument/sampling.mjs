// All samples in a presentation frame see exactly the same strings,
// pedals and camera. There is no previous-frame image to drag across
// a moving highlight and no resolve step when navigation ends.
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
  const pass=new T.Mesh(vertices,material),eye=new T.Camera()
  pass.frustumCulled=false
  let buffer,still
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
  function draw(scene,camera,count,offset){
    if(count===1){renderer.render(scene,camera);return}
    renderer.getDrawingBufferSize(size)
    if(buffer?.image.width!==size.x||buffer.image.height!==size.y){
      buffer?.dispose()
      buffer=new T.FramebufferTexture(size.x,size.y)
    }
    projection.copy(camera.projectionMatrix)
    inverse.copy(camera.projectionMatrixInverse)
    const grid=grids[count]
    try{
      for(const [i,[x,y]] of grid.entries()){
        const m=camera.projectionMatrix.elements
        m[8]=projection.elements[8]+2*x/size.x
        m[9]=projection.elements[9]+2*y/size.y
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
        // One set of mirrors per frame. Account for the sample offset
        // when looking up the two screen-projected receivers.
        offset.set(x-grid[0][0],y-grid[0][1])
        renderer.render(scene,camera)
        if(i>0)blend(buffer,i/(i+1))
        if(i+1<grid.length)renderer.copyFramebufferToTexture(buffer)
      }
    }finally{
      offset.set(0,0)
      camera.projectionMatrix.copy(projection)
      camera.projectionMatrixInverse.copy(inverse)
    }
  }
  function dispose(){
    forget()
    buffer?.dispose()
    material.dispose()
    vertices.dispose()
  }
  return {draw,remember,dissolve,forget,dispose}
}
