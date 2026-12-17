// Analytic round wires. The rasterized ribbon extends a little beyond the
// tangent line on each side. Resolve fractional coverage at both silhouettes.
import * as T from 'three';
import {course,windingFront,windingBack} from './piano/scale.mjs';
import {plateLift} from './piano/plate-bores.mjs';
import {studio} from './finish.mjs';

// Keep the illumination rows, instance IDs and picking order together.
// The higher bass course draws last where the two bridges overlap.
export const wireSamples=512;
export function paths(){
  const a=[],b=[],jacket=[];
  for(let i=87;i>=0;i--){
    const c=course(i);
    for(let j=0;j<c.count;j++){
      const d=j-(c.count-1)*.5;
      a.push(c.x,c.y+plateLift,c.z+d*c.pitch,i);
      b.push(c.end[0],c.end[1]+plateLift,c.end[2]+d*c.spread,c.radius);
      jacket.push(c.wound,windingFront,j-.5*(c.count-1));
    }
  }
  return {a,b,jacket};
}
export function makeWires(uniforms){
  const geom=new T.InstancedBufferGeometry();
  const V=[],I=[],{a,b,jacket}=paths();
  for(let i=0;i<=32;i++){
    const k=i*2;
    V.push(-1,i/32,0,1,i/32,0);
    if(i)I.push(k-2,k-1,k,k,k-1,k+1);
  }
  geom.setAttribute('position',new T.Float32BufferAttribute(V,3));
  geom.setIndex(I);
  geom.instanceCount=a.length/4;
  for(const [name,data,n] of [['origin',a,4],['bridge',b,4],['wrap',jacket,3]]){
    geom.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(data),n));
  }
  const material=new T.ShaderMaterial({
    uniforms,side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true,
    vertexShader:`
      attribute vec4 origin,bridge;
      attribute vec3 wrap;
      uniform vec4 notes[88];
      uniform vec2 viewport;
      varying vec3 P,side,axis,shape,stats;
      varying vec4 wire;
      void main() {
        vec3 delta=bridge.xyz-origin.xyz;
        float t=position.y,span=length(delta);
        axis=delta/span;
        P=mix(origin.xyz,bridge.xyz,t)+modelMatrix[3].xyz;
        vec4 key=notes[int(origin.w)];
        float mode=sin(t*3.14159265);
        float scale=min(.00122,.00022+.00087*span);
        // Two planes of travel, a small unison split and stationary endpoints.
        float phase=key.z*(1.+wrap.z*.012);
        P.y+=scale*key.w*mode*(sin(phase)+.24*sin(phase*2.07)*cos(t*3.141593));
        P.z+=scale*key.w*mode*.52*cos(phase+.4*wrap.z);
        side=normalize(cross(axis,cameraPosition-P));
        vec4 q=projectionMatrix*viewMatrix*vec4(P,1.);
        float pixel=max(1.e-7,2.*q.w/(projectionMatrix[1][1]*viewport.y));
        float r=max(wrap.x,bridge.w);
        float across=position.x*(r+pixel*1.48);
        wire=vec4(across,t*span,span,bridge.w);
        shape=wrap;stats=vec3(pixel,key.w,(float(gl_InstanceID)+.5)/${geom.instanceCount}.);
        gl_Position=projectionMatrix*viewMatrix*vec4(P+side*across,1.);
      }`,
    fragmentShader:studio+`
      uniform vec4 clip;
      uniform float highlight,section,separated;
      uniform sampler2D wireLight;
      varying vec3 P,side,axis,shape,stats;
      varying vec4 wire;
      // Integral of a unit-area tent. A subpixel wire gives its energy
      // to both neighbours, including at shallow angles to the scanline.
      float filterEdge(float x) {
        float a=max(0.,1.-abs(x));
        return x<0.?.5*a*a:1.-.5*a*a;
      }
      // A smooth cylinder can reflect a light at any azimuth, but the
      // axial components of the incident and reflected rays must match.
      // Integrate over that highlight for narrow wires. This lets a band
      // of light travel along a string even when its width is subpixel.
      float strip(vec3 point,vec3 view,vec3 dir,float blur) {
        vec3 light=normalize(point-P);
        float match=dot(light+view,dir);
        return exp(-sq(match/blur))*(.5+.5*dot(light,view));
      }
      void main() {
        if(dot(clip,vec4(P,1.))<.00003)discard;
        float depth=max(shape.x-wire.w,.0);
        float dist=min(wire.y-shape.y,wire.z-${windingBack}-wire.y);
        float wound=smoothstep(-.0002,.00076+3.572*depth,dist)*step(.000001,depth);
        float radius=wire.w+depth*wound;
        float f=max(stats.x*.96,length(vec2(dFdx(wire.x),dFdy(wire.x))));
        float cov=filterEdge((radius-wire.x)/f)-filterEdge((-radius-wire.x)/f);
        float windingStep=fwidth(wire.y);
        if(cov<.002)discard;
        vec3 eye=normalize(cameraPosition-P);
        vec3 front=normalize(eye-dot(eye,axis)*axis);
        // Integrate the round highlight at the centre of the *covered*
        // interval. Sampling outside the tangent used to produce bright,
        // isolated points on an otherwise continuous steel wire.
        float h=clamp((clamp(wire.x-.5*f,-radius,radius)+clamp(wire.x+.5*f,-radius,radius))*.5/radius,-.992,.992);
        vec3 n=normalize(front*sqrt(1.-h*h)+side*h);
        // The fine helix integrates to a satin copper sheen once unresolved.
        float turn=(wire.y-shape.y)/max(depth,.00007)+asin(h)*.159155;
        float resolved=wound*(1.-smoothstep(.13,.55,windingStep/max(depth,.00007)+f/(radius*6.28)));
        float ridge=sin(turn*6.283185);
        n=normalize(n+.51*resolved*ridge*axis);
        vec3 alloy=mix(vec3(.698,.682,.67),vec3(.91,.262,.088),wound);
        float width=2.*radius/f;
        float spec=smoothstep(2.25,12.,width);
        float grazing=sq(abs(dot(axis,eye)));
        float blur=.105+.125*wound;
        float band=.58*strip(vec3(1.46,3.74,1.69),eye,axis,blur)
                  +.37*strip(vec3(2.57,3.25,-1.61),eye,axis,.76*blur)
                  +.21*strip(vec3(.24,2.11,-2.94),eye,axis,blur);
        float ribbon=.135+.065*front.y+.035*front.z+.041*grazing;
        float roll=(.15-.33*h*h)*smoothstep(.5,4.5,width);
        vec3 radiance=vec3(ribbon+roll)+band*vec3(1.,.962,.889);
        if(spec>.0){
          vec3 ray=reflect(-eye,n);
          vec3 light=room(P,ray,.175+.17*(1.-spec)+.08*wound);
          float core=.074+.21*sq(1.-abs(h));
          radiance=mix(radiance,.72*light+core,.89*spec);
        }
        // Each row follows one course from bearing to bridge in its
        // reference pose. A lifted plate leaves the dampers below it.
        float access=texture2D(wireLight,vec2(wire.y/wire.z,stats.z)).r;
        access=mix(access,.92,sat(section+separated)*.82);
        access*=deskAccess(P);
        vec3 tone=alloy*radiance*(.136+.876*access);
        tone*=1.-resolved*(.14+.14*cos(turn*6.283185));
        tone+=highlight*stats.y*vec3(.72,.381,.107);
        if(section>.5){
          // The inspection sections remove the anchoring plate. Keep a
          // short cut length of each string above the opened action.
          cov*=1.-smoothstep(.769,.805,P.x);
          tone*=vec3(.58,.542,.489);
        }
        gl_FragColor=vec4(tone,cov);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const wires=new T.Mesh(geom,material);
  wires.frustumCulled=false;wires.name='strings';wires.renderOrder=3;
  return wires;
}
