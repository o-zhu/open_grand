import * as T from 'three';
// World X, Z and yaw. The leg builder uses these same three pivots.
export const casters=[[.414,-.682,-.151],[.414,.682,-.397],[2.627,-.345,.186]];
export const trail=.044,pitch=.0247;

// The satin stage fades into the page at every angle. Contact under each
// split caster incorporates its own yaw and the 44 mm fork trail.
export function stage({floorLight,floorUV,viewport,mirrorOffset}) {
  const centre=i=>`vec2(${casters[i][0]},${casters[i][1]})`;
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{floorLight,floorUV,viewport,mirrorOffset},
    vertexShader:`
      varying vec2 p;
      void main(){p=vec2(position.x+1.28,-position.y);
        gl_Position=projectionMatrix*viewMatrix*vec4(p.x,-.0003,p.y,1.);}
    `,
    fragmentShader:`
      uniform sampler2D floorLight;
      uniform vec4 floorUV;
      uniform vec2 viewport,mirrorOffset;
      varying vec2 p;
      float gaussian(vec2 pos,vec2 radius) {
        vec2 d=pos/radius;return exp(-dot(d,d));
      }
      vec2 pairOffset(vec2 centre,float yaw) {
        float c=cos(yaw),s=sin(yaw);
        return mat2(c,s,-s,c)*(p-centre)+vec2(${trail},0.);
      }
      vec2 tread(vec2 q){return vec2(q.x,abs(q.y)-${pitch});}
      float shoe(vec2 q) {
        float contact=gaussian(tread(q),vec2(.029,.021));
        return .71*contact+.47*gaussian(q,vec2(.108,.095))+
          .42*gaussian(q-vec2(.054,.026),vec2(.212,.137));
      }
      void main(){
        vec2 left=${centre(0)},right=${centre(1)},tail=${centre(2)};
        vec2 a=pairOffset(left,${casters[0][2]}),b=pairOffset(right,${casters[1][2]}),c=pairOffset(tail,${casters[2][2]});
        float shade=shoe(a)+shoe(b)+shoe(c);
        shade+=.61*gaussian(p-vec2(.39,.023),vec2(.224,.164));
        shade+=.73*gaussian(p-vec2(.63,.072),vec2(.53,.75));
        shade+=.71*gaussian(p-vec2(1.73,-.088),vec2(.973,.44));
        shade+=.33*gaussian(p-vec2(2.54,-.233),vec2(.41,.324));
        vec2 displaced=p-vec2(-.072,.024);
        float amber=gaussian(displaced-left,vec2(.053,.062))
          +gaussian(displaced-right,vec2(.057,.066))
          +gaussian(displaced-tail,vec2(.045,.05));
        vec3 tint=vec3(.009,.005,.004)+vec3(.093,.055,.029)*amber;
        // The floor broadens the image away from the point of contact.
        // Use a world-space footprint, including when the feet fill the view.
        float radius=min(min(length(p-vec2(.32,.023)),length(tread(c))),
          min(length(tread(a)),length(tread(b))));
        vec2 uv=((gl_FragCoord.xy+mirrorOffset)/viewport-floorUV.xy)*floorUV.zw;
        float px=max(.00004,length(dFdx(p)));
        float blur=1.+(.003+.074*radius)/px;
        vec2 span=floorUV.zw*blur/viewport;
        vec4 light=textureGrad(floorLight,uv,vec2(span.x,0.),vec2(0.,span.y));
        float amount=.272*exp(-radius*radius/(.294*.294))*light.a;
        gl_FragColor=vec4(light.rgb/max(.001,light.a),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        float shadow=clamp(shade,0.,.96)*(1.-amount);
        // Blend only the floor into the stage when a second view sits
        // beside or below the piano. The instrument itself stays opaque.
        vec2 edge=min(gl_FragCoord.xy,viewport-gl_FragCoord.xy)/viewport;
        float seam=smoothstep(0.,.055,min(edge.x,edge.y));
        gl_FragColor=vec4((tint*shadow+gl_FragColor.rgb*amount)/max(.0001,shadow+amount),(shadow+amount)*seam);
      }`
  });
  const mesh=new T.Mesh(new T.PlaneGeometry(14,14),material);
  mesh.frustumCulled=false;mesh.name='ground';mesh.renderOrder=1;
  return mesh;
}
