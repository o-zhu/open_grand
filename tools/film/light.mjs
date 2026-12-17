import * as T from 'three'
import {solidVertex} from '../../src/instrument/finish.mjs'

// Shadows for the moving close-ups. The depth pass runs the same key,
// damper and pedal transforms as the colour pass, including the cutaway.
// The three-quarter portrait uses the original studio lighting.
const disk=Array.from({length:16},(_,i)=>{
  const r=Math.sqrt((i+.5)/16),a=2.39996322972865*i
  return 'vec2('+(r*Math.cos(a)).toFixed(6)+','+(r*Math.sin(a)).toFixed(6)+')'
}).join(',')
const uniforms=`
uniform mat4 filmVP;
uniform sampler2D filmDepth;
uniform vec3 filmLight;
uniform float filmSpan;
float penumbra(vec3 world,vec3 n){
  if(filmSpan==0.)return 0.;
  vec3 uv=.5*(filmVP*vec4(world+n*.00035,1.)).xyz+.5;
  float edge=max(abs(uv.x-.5),abs(uv.y-.5));
  if(edge>=.495||uv.z>=1.||uv.z<=0.)return 0.;
  vec2 sampleDisk[16]=vec2[16](${disk});
  float bias=(.00023+.00046*(1.-abs(dot(n,filmLight))))/4.;
  float depth=uv.z-bias;
  float height=0.,count=0.;
  for(int i=0;i<8;i++){
    float z=texture2D(filmDepth,uv.xy+sampleDisk[i]*.003/filmSpan).r;
    float hit=step(z,depth-.0006);
    count+=hit;
    height+=hit*(depth-z)*4.;
  }
  float radius=.00054+min(.0065,.137*height/max(count,1.));
  float occ=0.;
  for(int i=0;i<16;i++){
    vec2 o=sampleDisk[i]*radius;
    float z=texture2D(filmDepth,uv.xy+o/filmSpan).r;
    float diff=4.*(depth-z)-length(o)*.74;
    occ+=smoothstep(-.00023,.00039,diff)*(1.-smoothstep(.074,.32,diff));
  }
  return occ*(1.-smoothstep(.39,.495,edge))*.0625;
}
`
const irradiance=`
    float castShadow=penumbra(P,n);
    if(filmSpan>0.){
      float diffuse=sat(dot(n,filmLight));
      vec3 beam=vec3(1.24,1.115,1.02)*(.48+.73*diffuse);
      beam*=1.-castShadow*vec3(.65,.68,.68);
      color*=mix(vec3(1.),beam,black?.18:metal>.54?.38:.83);
    }
`
export function softbox(renderer,scene){
  const receiver=scene.children.find(o=>o.material?.vertexShader===solidVertex).material
  const n=3072,depth=new T.DepthTexture(n,n,T.UnsignedIntType)
  const target=new T.WebGLRenderTarget(n,n,{depthTexture:depth,depthBuffer:true,stencilBuffer:false})
  const light=new T.OrthographicCamera(-1,1,1,-1,.02,4.02)
  const matrix=new T.Matrix4(),direction=new T.Vector3()
  const shadow=new T.ShaderMaterial({
    side:T.DoubleSide,vertexShader:solidVertex,colorWrite:false,
    fragmentShader:`
      varying vec3 P;
      varying vec4 state;
      uniform float section;
      void main(){
        if(section==2.&&P.y<.802&&P.x>.573&&int(state.y+.5)==36&&P.z<.445)discard;
        gl_FragColor=vec4(1.);
      }
    `
  })
  Object.assign(receiver.uniforms,{
    filmVP:{value:matrix},filmLight:{value:direction},
    filmDepth:{value:depth},filmSpan:{value:0}
  })
  const anchor='gl_FragColor=vec4(color,1.);'
  if(!receiver.fragmentShader.includes(anchor))throw Error('Changed lighting interface')
  receiver.fragmentShader=uniforms+receiver.fragmentShader.replace(anchor,irradiance+anchor)
  receiver.needsUpdate=true
  const aim=new T.Vector3()
  function illuminate(mode,pose){
    const span={hammers:.62,checks:.58,keys:1.16,strings:1.72,dampers:.72,pedals:.78}[mode]
    receiver.uniforms.filmSpan.value=span||0
    if(!span)return
    const source=mode==='checks'?[.94,.83,-.66]:mode==='hammers'?[-.60,1.,.76]:
      mode==='keys'?[-.38,1.,-.67]:mode==='pedals'?[-.52,.81,.56]:[-.56,1.,.52]
    direction.fromArray(source).normalize()
    // Keep the softbox stationary for a full shot, so that the shadows
    // move with the action and never follow the lens.
    aim.fromArray(pose,3)
    light.position.copy(aim).addScaledVector(direction,1.8)
    light.lookAt(aim)
    light.left=light.bottom=-span/2;light.right=light.top=span/2
    light.updateProjectionMatrix()
    light.updateMatrixWorld()
    matrix.multiplyMatrices(light.projectionMatrix,light.matrixWorldInverse)
    const hidden=[]
    for(const obj of scene.children)if(obj.visible&&obj.material!==receiver){hidden.push(obj);obj.visible=false}
    scene.overrideMaterial=shadow
    renderer.setRenderTarget(target)
    renderer.render(scene,light)
    renderer.setRenderTarget(null)
    scene.overrideMaterial=null
    for(const o of hidden)o.visible=true
  }
  return {illuminate,dispose(){shadow.dispose();target.dispose()}}
}
