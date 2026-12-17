import * as T from 'three'

// Preserve the instrument's own antialiasing, mirror passes and colour
// mapping. Then integrate multiple pupil and shutter samples on the GPU in
// approximate linear light. The foreground is premultiplied over the stage.
export function exposure(renderer,w,h,sw,sh){
  if(!renderer.extensions.has('EXT_color_buffer_float'))throw Error('Half-float accumulation unavailable')
  const plate=new T.FramebufferTexture(sw,sh)
  plate.minFilter=plate.magFilter=T.LinearFilter
  const sum=new T.WebGLRenderTarget(w,h,{type:T.HalfFloatType,depthBuffer:false})
  const frame=new T.PlaneGeometry(2,2),eye=new T.Camera()
  const vertexShader='varying vec2 st;void main(){gl_Position=vec4(position.xy,0.,1.);st=uv;}'
  const blur=new T.Mesh(frame,new T.ShaderMaterial({
    depthWrite:false,depthTest:false,toneMapped:false,transparent:true,
    blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneFactor,
    uniforms:{shot:{value:plate},weight:{value:1},stepSize:{value:new T.Vector2(.25/w,.25/h)}},
    vertexShader,
    fragmentShader:`
      uniform sampler2D shot;
      uniform float weight;
      uniform vec2 stepSize;
      varying vec2 st;
      vec3 linear(vec4 s){
        vec3 c=s.rgb/max(s.a,.0001);
        return s.a*c*(c*(c*.305306011+.682171111)+.012522878);
      }
      void main(){
        vec2 p=stepSize,q=vec2(-p.x,p.y);
        vec4 a=texture2D(shot,st+p),b=texture2D(shot,st-p),c=texture2D(shot,st+q),d=texture2D(shot,st-q);
        gl_FragColor=vec4(linear(a)+linear(b)+linear(c)+linear(d),a.a+b.a+c.a+d.a)*(.25*weight);
      }
    `
  }))
  const resolve=new T.Mesh(frame,new T.ShaderMaterial({
    vertexShader,uniforms:{shot:{value:sum.texture}},
    blending:T.NoBlending,depthWrite:false,depthTest:false,toneMapped:false,
    fragmentShader:`
      uniform sampler2D shot;
      varying vec2 st;
      void main(){
        vec4 s=texture2D(shot,st);
        vec3 rgb=s.rgb/max(.0001,s.a);
        vec3 c=mix(rgb*12.92,1.055*pow(rgb,vec3(1./2.4))-.055,step(vec3(.0031308),rgb));
        gl_FragColor=vec4(c*s.a,s.a);
      }
    `
  }))
  blur.frustumCulled=resolve.frustumCulled=false
  return {
    sample(i,count){
      renderer.copyFramebufferToTexture(plate)
      renderer.setRenderTarget(sum)
      renderer.autoClear=i===0
      blur.material.uniforms.weight.value=1/count
      renderer.render(blur,eye)
      renderer.autoClear=true
      renderer.setRenderTarget(null)
    },
    resolve(){
      renderer.setViewport(0,sh-h,w,h)
      renderer.render(resolve,eye)
      renderer.setViewport(0,0,sw,sh)
    },
    dispose(){frame.dispose();blur.material.dispose();resolve.material.dispose();plate.dispose();sum.dispose()}
  }
}
