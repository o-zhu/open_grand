import {H,K,W,R,turn,around,sub} from './linkage.mjs'

// Each member blocks a fraction of the light dome. Approximate its projected
// solid angle with a swept sphere, in world space, so the contacts stay dark
// as the action moves. No render-target allocation or renderer state changes.
const count=27
export function shading(materials) {
  const ends=new Float32Array(8*count)
  for(const m of Object.values(materials)){
    m.onBeforeCompile=shader=>{
      shader.uniforms.members={value:ends}
      shader.vertexShader='varying vec3 mm;\n'+shader.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\n mm=(modelMatrix*vec4(transformed,1.)).xyz*1000.;')
      shader.fragmentShader='varying vec3 mm;\nuniform vec4 members['+2*count+'];\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 n=inverseTransformDirection(normal,viewMatrix);
        float occlusion=0.;
        for(int i=0;i<${count*2};i+=2) {
          vec4 start=members[i];
          vec4 axis=members[i+1];
          vec3 va=start.xyz-mm;
          vec3 dp=va+axis.xyz*clamp(-dot(va,axis.xyz)*axis.w,0.,1.);
          float invDist=inversesqrt(dot(dp,dp)+.12);
          vec3 unitDir=dp*invDist;
          float r=min(1.,start.w*invDist);
          float solid=r*r;
          float diffuse=max(dot(n,unitDir)+.8*r,0.);
          float source=max(dot(unitDir,vec3(-.578,.74,.334)),0.);
          source*=source;
          source*=source;
          occlusion+=solid*diffuse+source*source*r*.45;
        }
        outgoingLight*=.11+.89*exp(-vec3(.98,1.07,1.24)*occlusion);
        #include <opaque_fragment>
      `)
    }
  }
  return (l,s,damped,sharp)=>{
    let i=0
    const line=(a,b,r,z=0,zz=z)=>{
      const dx=b[0]-a[0],dy=b[1]-a[1],dz=zz-z
      ends.set([a[0],a[1],z,r,dx,dy,dz,1/(dx*dx+dy*dy+dz*dz)],i)
      i+=8
    }
    const onKey=p=>around(p,K,l.key)
    const onHammer=p=>turn(p,l.hammer,H)
    const onW=p=>around(p,W,l.w)
    const onRep=p=>turn(sub(p,R),l.rep,l.repPin)
    line(onKey(sharp?[68,48]:[12,50]),onKey([245,39]),10.55)
    line(onKey([245,39]),onKey([390,31]),9.76)
    line(onKey([387,31]),onKey([425,24]),9)
    line(onKey([425,24]),onKey([497,20]),6.77)
    line(onKey([361,44]),onKey([361,55]),4.6)
    line(onKey([465,82]),onKey([478,106]),6.15)
    line(sharp?[61,10]:[5,10],sharp?[98,10]:[42,10],11)
    line([212,13],[258,13],11)
    line([431,7],[495,7],7.2)
    line([304,141],[332,141],5.97)
    for(const p of [[306,134],[296,111],[413,54]])line(p,p,7.74,-11,11)
    line(H,onHammer([128,0]),2.84)
    line(l.bearing,l.bearing,5,-3.2,3.2)
    line(onHammer([130,1]),onHammer([130,-19]),6.03)
    line(onHammer([130,15]),onHammer([130,36]),10.61)
    line(onW([320,74]),onW([422,75]),5.74)
    line(onW([361,63]),onW([361,72]),7.62)
    line(onW([376,78]),onW([376,103]),4.89)
    line(onW([411,83]),onW([410,104]),7.1)
    line(l.jackPin,turn([0,55],l.jack,l.jackPin),2.78)
    line(onRep([325,122]),onRep([351,122]),5.24)
    line(onRep([351,122]),onRep([401,90]),4.38)
    line([516,24],[566,24],damped?12:0)
    line([490,44+s.damper*7],[555,51],damped?7.3:0)
    line([483,202+s.damper*5],[530,202+s.damper*5],damped?6.97:0)
  }
}
