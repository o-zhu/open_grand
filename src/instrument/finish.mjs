import {axle,centre,mapHeight,coverMode} from './piano/fallboard-plan.mjs';
import {pinLevel} from './piano/scale.mjs';
import {plateLift} from './piano/plate-bores.mjs';
import {glue,plugCount} from './piano/belly-datum.mjs';
import {trapMotion} from './piano/trap-motion.mjs';

// A black photographic stage with tall silk strips, a halo off the floor,
// two cool edge cards and a pair of warm flags. Evaluate them at the actual
// ray intersections, so the streaks travel across the rolled case at close range.
export const studio=`
uniform highp sampler3D deskLight;
uniform float deskPresent;
float deskAccess(vec3 p) {
  vec3 t=(p.xzy-vec3(.16,-.72,.78))/vec3(.8,1.44,.18);
  if(deskPresent<.5||any(lessThanEqual(t,vec3(0.)))||any(greaterThanEqual(t,vec3(1.))))return 1.;
  vec3 edge=smoothstep(vec3(0.),vec3(.066,.018,.055),min(t,1.-t));
  return mix(1.,textureLod(deskLight,t,0.).r,edge.x*edge.y*edge.z);
}
float sat(float a){return clamp(a,0.,1.);}
float sq(float a){return a*a;}
float pow5(float a){return sq(sq(a))*a;}
float noise(vec2 p) {
  vec3 q=fract(p.xyx*vec3(.1091,.11369,.13787));
  q+=dot(q,q.yzx+19.19);
  return fract((q.x+q.y)*q.z);
}
float panel(vec2 xy, vec2 ext,float blur) {
  // Filter each edge of the silk independently. Even when an entire
  // strip falls inside one pixel its integral stays proportional to width.
  vec2 q=abs(xy);
  vec2 coverage=smoothstep(-blur,blur,ext-q)-smoothstep(-blur,blur,-ext-q);
  return coverage.x*coverage.y;
}
float lobe(float x,float width,float sigma) {
  float s=sqrt(width*width+sigma*sigma);
  return exp(-sq(x/s))*width/s;
}
vec3 room(vec3 p,vec3 r,float rough) {
  float w=.035+rough*rough*4.2;
  // A low amber band bounced from the stage, split by narrow flags.
  float line=exp(-sq((r.y+.16+.055*sin(r.x*4.)+.034*(p.y-.65))/(.091+w*.64)));
  float topLine=exp(-sq((r.y-.145)/(.126+w)));
  float block=.5+.5*sin(7.*r.x-2.*r.z+p.x*1.5);

  float sky=sat(r.y*.7+.38);
  vec3 c=mix(vec3(.037,.027,.025),vec3(.18,.149,.127),sky*sky);
  vec3 inv=1./max(abs(r),vec3(.0001));
  vec2 a=p.xy+r.xy*(r.z>0.?2.9-p.z:2.6+p.z)*inv.z;
  vec2 b=p.zy+r.zy*(r.x>0.?4.9-p.x:2.5+p.x)*inv.x;
  float zmask=smoothstep(.08,.58,abs(r.z)),xmask=smoothstep(.08,.59,abs(r.x));
  if(r.z>0.) {
    c+=zmask*vec3(1.,.84,.76)*(
       3.6*panel(a-vec2(-.96,1.79),vec2(.25,1.53),w+.07)
      +5.*panel(a-vec2(3.56,1.5),vec2(.21,1.36),w)
      +1.9*panel(a-vec2(4.14,1.5),vec2(.10,1.36),w)
      +.4*panel(a-vec2(.47,2.45),vec2(1.15,1.79),.7+w)
      +3.8*panel(a-vec2(1.41,3.65),vec2(2.24,.12),w+.05));
  }else{
    c+=zmask*vec3(.90,.94,1.)*(
      5.*panel(a-vec2(1.74,2.79),vec2(3.84,.28),w+.09)+
      2.8*panel(a-vec2(.26,1.52),vec2(.26,1.51),w+.13));
    c+=zmask*vec3(1.,.54,.23)*.72*exp(-.52*dot(a-vec2(1.,1.27),a-vec2(1.,1.27)));
  }
  if(r.x>0.) {
    c+=xmask*vec3(1.,.92,.86)*(
      3.*panel(b-vec2(.68,1.38),vec2(.12,1.44),w+.03)
      +6.3*panel(b-vec2(-1.81,1.37),vec2(.34,1.34),w+.04)
      +2.4*panel(b-vec2(1.72,3.01),vec2(2.25,.27),w+.06));
  }else{
    c+=xmask*vec3(1.,.84,.72)*(
      3.2*panel(b-vec2(-1.78,1.47),vec2(.26,1.51),w+.02)
      +1.8*panel(b-vec2(2.26,1.33),vec2(.22,1.31),w+.11)
      +.66*panel(b-vec2(.23,1.91),vec2(1.64,1.),w+.75)
      +3.1*panel(b-vec2(.1,3.33),vec2(2.72,.29),w+.03));
  }
  if(r.y>0.) {
    vec2 top=p.xz+r.xz*((3.8-p.y)*inv.y);
    c+=smoothstep(0.,.66,r.y)*vec3(1.,.89,.77)*(
      2.5*panel(top-vec2(-.24,.87),vec2(1.23,1.1),w+.45)
      +4.7*panel(top-vec2(2.21,1.62),vec2(1.25,.25),w+.15)
      +3.6*panel(top-vec2(1.34,-1.57),vec2(1.78,.27),w+.04));
  }else{
    vec2 floorPoint=p.xz+r.xz*(p.y*inv.y);
    float vignette=.23*exp(-.18*dot(floorPoint-vec2(.2,-.74),floorPoint-vec2(.2,-.74)));
    c=mix(c,vec3(1.,.65,.44)*(.041+vignette),smoothstep(.06,.28,-r.y));
  }
  c+=line*vec3(.18,.134,.108)*(.24+.91*block)+topLine*vec3(.08,.067,.05);
  c+=vec3(.14,.10,.094)*exp(-sq((p.y-.21)/.23))*(.51+.49*block);
  // Narrow, feathered strip reflections read on the polished castor forks.
  c+=vec3(1.,.849,.638)*exp(-sq((r.y-.37)/(.034+w*.27)))*(.31+1.8*block);
  c+=vec3(.93,.86,.83)*exp(-sq((r.y-.81)/(.077+w*.21)))*(.33+1.31*block);
  return c;
}
`;
export const solidVertex=`
  attribute vec4 finish,tags;
  uniform highp sampler2D materialMap;
  uniform vec4 notes[88];
  uniform vec2 keyMotion[88];
  uniform vec3 levers,caught;
  uniform float shiftTravel,trayLift,openBelly;
  uniform float separated;
  varying vec3 P,eye;
  varying vec3 N;
  centroid varying vec3 normalSample;
  varying float span;
  varying vec4 paint,state;
  void main() {
    vec3 p=position,n=normal;
    #ifdef USE_INSTANCING
      p=(instanceMatrix*vec4(position,1.)).xyz;
      mat3 axes=mat3(instanceMatrix);
      n=normalize(axes*(normal/vec3(dot(axes[0],axes[0]),dot(axes[1],axes[1]),dot(axes[2],axes[2]))));
      // All instanced parts are rigid in the pivot's local frame.
      // Their full pose is already carried by the instance transform.
      const float mode=0.,activity=0.;
    #else
    float mode=floor(tags.w/128.);
    float activity=tags.y==68.||tags.y==73.?tags.w*.0245436926:0.;
    if(tags.y==76.)activity=.065+.000375*tags.w;
    if(mode>0.&&mode<3.) {
      int index=int(tags.w-mode*128.-21.);
      vec4 key=notes[index];
      if(mode==1.) {
        float t=key.x*keyMotion[index].y;
        vec2 fulcrum=vec2(keyMotion[index].x,.7155);
        mat2 m=mat2(cos(t),sin(t),-sin(t),cos(t));
        p.xy=fulcrum+m*(p.xy-fulcrum);
        n.xy=m*n.xy;
        activity=key.x;
      }else{p.y+=key.y*.005;activity=key.w;}
    }
    ${trapMotion}
    #endif
    vec4 world=modelMatrix*vec4(p,1.);
    P=(mode==15.||mode==${coverMode}.)?world.xyz:p;N=mat3(modelMatrix)*n;normalSample=N;paint=finish;state=vec4(tags.xyz,activity);
    #ifndef USE_INSTANCING
    if(tags.x>=256.){
      int id=int(tags.x)-256;
      paint=texelFetch(materialMap,ivec2(id,0),0);
      state.x=texelFetch(materialMap,ivec2(id,1),0).x;
      state.z=texelFetch(materialMap,ivec2(int(tags.z),1),0).y;
    }
    #endif
    // The two horizontal outer faces are exposed only when closed.
    // Remove the opposing leaf's baked shadow once they unfold.
    if(mode==15.&&N.y>.9999&&(tags.y==61.||tags.y==5.))state.z=1.;
    if(mode==7.&&separated>.5)state.z=(tags.w-896.)/127.;
    eye=cameraPosition-world.xyz;
    gl_Position=projectionMatrix*viewMatrix*world;
    span=2.*gl_Position.w/projectionMatrix[1][1];
  }
`;
export const solidFragment=studio+`
  uniform sampler2D ambientPass,timberPass,reflection,keyboard,upper,micro;
  uniform float openBelly;
  uniform vec2 viewport,mirrorOffset;
  uniform vec4 clip;
  uniform vec3 boardFace;
  uniform vec4 leafUV,boardUV,rimUV;
  uniform vec3 leafNormal;
  uniform vec2 plugs[${plugCount}];
  uniform float highlight,section,separated,installedAction,shiftTravel;
  varying vec3 P,eye;
  varying vec3 N;
  centroid varying vec3 normalSample;
  varying float span;
  varying vec4 paint,state;
  // The crop works in normalized screen coordinates. Explicit gradients
  // integrate the footprint even in the last partial pixel of the plane.
  vec4 mirror(sampler2D sheet,vec4 rect,float softness){
    vec2 p=((gl_FragCoord.xy+mirrorOffset)/viewport-rect.xy)*rect.zw;
    vec2 radius=rect.zw*softness/viewport;
    return textureGrad(sheet,p,vec2(radius.x,0.),vec2(0.,radius.y));
  }
  // Black polyester is a very dark substrate under a colourless polish.
  // Long, graduated silks flank the instrument. Evaluate their reflection
  // in metres so a moving camera can see a card pass along several parts
  // of the case. The narrow flags split it at the curved treble return.
  vec3 softboxes(vec3 p,vec3 r,float turn){
    float blur=.026+min(1.7,turn*3.1);
    vec3 inv=1./max(abs(r),vec3(.0001));
    vec3 cool=vec3(.91,.952,1.035),white=vec3(1.,.978,.935);
    vec3 env=vec3(.048,.045,.044)+white*(.086*sat(r.y+.16));
    if(r.z>0.){
      vec2 hit=p.xy+r.xy*(3.12-p.z)*inv.z;
      float u=hit.x+.13*hit.y,v=hit.y;
      float ramp=exp(-sq((v-1.12)/1.89));
      float rise=smoothstep(.10,.6,r.z);
      float face=panel(vec2(u-2.03,v-1.11),vec2(.48,1.31),blur+.122);
      env+=rise*cool*ramp*face*(.16+.64*smoothstep(1.46,2.52,u));
      env+=rise*white*.24*exp(-sq((u-2.46)/.98)-sq((v-.78)/.31));
      env+=rise*white*(
        5.2*panel(vec2(u-3.88,v-1.63),vec2(.33,1.64),blur+.068)*(.29+.71*ramp)
        +2.7*panel(vec2(u-4.39,v-1.63),vec2(.074,1.64),blur)*ramp
        +3.9*panel(vec2(u+.87,v-1.63),vec2(.445,1.6),blur+.034)*ramp
        +1.1*panel(vec2(u-2.24,v-3.12),vec2(3.11,.21),blur+.1));
    }else{
      vec2 hit=p.xy+r.xy*(2.74+p.z)*inv.z;
      env+=smoothstep(.12,.6,-r.z)*cool*(
        3.*panel(hit-vec2(.04,1.2),vec2(.61,1.47),blur+.087)
        +.31*panel(hit-vec2(3.4,.13),vec2(1.39,1.5),blur+.7)
        +4.8*panel(hit-vec2(1.53,2.58),vec2(3.,.18),blur+.032));
    }
    if(r.x<0.){
      vec2 hit=p.zy+r.zy*(1.94+p.x)*inv.x;
      float v=hit.y,u=hit.x+.057*v;
      float gain=smoothstep(.12,.56,-r.x);
      float soft=exp(-sq((v-1.42)/1.29));
      // A tilted reflector beyond the bass cheek. Its near edge runs
      // from the cheek across the hinge and into the lacquered front.
      float outboard=u+3.715-.215*(v-.4);
      env+=gain*cool*(
        4.17*panel(vec2(outboard,v-1.07),vec2(.37,1.28),blur+.026)
          *(.22+.78*exp(-sq((v-.79)/.58)))
        +1.83*exp(-sq((outboard-.295)/.473)-sq((v-.61)/.21)));
      env+=gain*white*(1.85*panel(vec2(u+1.87,v-1.07),vec2(.373,1.51),blur+.053)*soft
        +2.68*panel(vec2(u-1.92,v-1.05),vec2(.31,1.43),blur+.043)*soft
        +3.85*panel(vec2(u+.17,v-2.68),vec2(2.14,.129),blur+.053)
        +.85*panel(vec2(u+.09,v-1.87),vec2(2.28,.63),blur+.51));
      env+=gain*cool*(.32*exp(-sq((u+.47)/1.55)-sq((v-.78)/.65)));
    }else{
      vec2 hit=p.zy+r.zy*(5.-p.x)*inv.x;
      float u=hit.x+.012*hit.y;
      float ramp=.21+.79*exp(-sq((hit.y-.99)/.78));
      float facing=smoothstep(.08,.5,r.x);
      float flag=u-1.958,second=u-1.29;
      env+=facing*cool*(.54+.46*ramp)*(
        (4.7+1.71*smoothstep(-.09,.11,flag))*panel(vec2(flag,hit.y-1.17),vec2(.092,1.44),blur)
        +3.58*panel(vec2(second,hit.y-1.15),vec2(.067,1.46),blur+.011)
        +2.7*panel(vec2(second-.148,hit.y-1.14),vec2(.019,1.46),blur)
        +1.17*lobe(flag,.176,blur)*exp(-sq((hit.y-.47)/.88)));
      env+=facing*cool*ramp*(.61*lobe(u-2.27,.31,blur)
        +2.48*panel(vec2(u-2.387,hit.y-1.12),vec2(.047,1.43),blur+.023)
        +.21*lobe(u-1.47,.51,blur));
      env+=facing*white*(
        3.8*panel(hit-vec2(.77,1.44),vec2(.12,1.61),blur+.04)
        +5.6*panel(hit-vec2(-1.87,1.47),vec2(.5,1.49),blur+.02)
        +2.8*panel(hit-vec2(1.56,2.86),vec2(2.18,.27),blur+.06));
    }
    if(r.y>0.){
      vec2 hit=p.xz+r.xz*((3.41-p.y)*inv.y);
      env+=smoothstep(.0,.61,r.y)*white*(
        2.7*panel(hit-vec2(-.28,.79),vec2(1.06,.78),blur+.42)
        +7.2*panel(hit-vec2(1.5,1.62),vec2(1.86,.25),blur+.051)
        +4.1*panel(hit-vec2(1.24,-1.43),vec2(1.78,.42),blur+.084));
    }else{
      vec2 floorPoint=p.xz+r.xz*(p.y*inv.y);
      float light=.18*exp(-.26*dot(floorPoint-vec2(1.,-.14),floorPoint-vec2(1.,-.14)));
      env=mix(env,vec3(1.,.77,.65)*(.032+light),smoothstep(.056,.39,-r.y));
    }
    return env;
  }
  // Two low studio cards seen across the keyboard. Intersect the
  // reflected ray with the lighting plane in metres so the edges travel
  // along the lacquer as the observer moves. The bass card has a narrow
  // return beside its feathered face. Leave dark space between the two.
  vec3 fallboardLights(vec3 p,vec3 ray,float turn){
    vec2 hit=p.zy+ray.zy*((1.27+p.x)/max(.05,-ray.x));
    float bass=hit.x+.78-.178*(hit.y-.46);
    float treble=hit.x-.506+.1*(hit.y-.48);
    float silk=.136*exp(-sq(bass/.33))+(1.-smoothstep(-.016,.013,bass))*(
      .78*exp(-sq((bass+.054)/.181))+1.38*exp(-sq((bass+.038)/.074)));
    float edge=.61*lobe(bass-.045,.015,turn);
    float warm=.118*exp(-sq(treble/.33))+smoothstep(-.014,.026,treble)*(
      .74*exp(-sq((treble-.023)/.219))+.89*exp(-sq((treble-.044)/.078)));
    return smoothstep(.30,.82,-ray.x)*(
      vec3(.94,.97,1.)*(silk+edge)*(.10+.90*exp(-sq((hit.y-.795)/.52)))
      +vec3(1.,.92,.85)*warm*(.13+.87*exp(-sq((hit.y-.25)/.43))));
  }
  // Object-space triplanar projection. Blend the slopes in the tangent
  // plane rather than perturbing each face along its own local normal.
  vec2 bronze(vec3 p,inout vec3 n){
    vec3 w=n*n;w*=w;w/=max(.001,w.x+w.y+w.z);
    vec3 st=p*(1./.058);
    vec4 a=texture2D(micro,st.yz)-.5;
    vec4 b=texture2D(micro,st.xz)-.5;
    vec4 c=texture2D(micro,st.xy)-.5;
    vec3 slope=w.x*vec3(0.,a.rg)+w.y*vec3(b.r,0.,b.g)+w.z*vec3(c.rg,0.);
    vec4 d=texture2D(micro,vec2(st.x+.82*st.y,st.z-.54*st.x)*.207)-.5;
    slope+=.21*vec3(d.r-.54*d.g,.82*d.r,d.g);
    n=normalize(n+.037*(slope-n*dot(n,slope)));
    return w.x*a.ba+w.y*b.ba+w.z*c.ba+vec2(.17,.36)*d.ba;
  }
  float wood(vec2 p) {
    float x=p.x+.00053*sin(p.y*16.+sin(p.x*84.))+.0008*sin(87.*p.x+4.*p.y);
    float t=x*2410.+sin(96.*x)*2.+sin(x*836.)*.44;
    float line=sin(t)+.45*sin(t*2.+.9)+.24*sin(t*3.);
    float board=fract((x+.00073)*10.);
    return .063*line*(1.-smoothstep(.9,3.,fwidth(t)))+
      .088*(noise(vec2(floor((x+.00073)*10.),0.))-.5)-.042*(1.-smoothstep(0.,.007,board))
      +.033*sin(x*321.+sin(p.y*11.));
  }
  // About ten annual rings per inch across the quartered face. The
  // earlywood occupies most of each year. Broaden the narrow latewood
  // with the pixel footprint and preserve its integrated darkness.
  float growth(vec2 p,float seed){
    vec2 fibres=texture2D(micro,p*vec2(12.1,.63)).ba-.5;
    vec2 figure=texture2D(micro,p*vec2(1.44,.057)).ba-.5;
    float a=seed*11.173;
    float x=p.x+.000365*sin(12.*p.y+19.*p.x+a)
      +.000092*sin(37.*p.y+64.*p.x-a)+.000027*sin(81.*p.y-113.*p.x);
    float year=393.7*x+seed+.25*sin(87.*x+a)+.082*sin(257.*x-a)+.029*sin(648.*x);
    float w=fwidth(year);
    float mark=abs(fract(year+.5)-.5);
    float width=.079+.014*sin(207.*x+a)+.008*sin(119.*p.y);
    float blur=sqrt(width*width+.085*w*w);
    float late=.21*(width*2.50663-exp(-.5*sq(mark/blur))*width/blur)
       *(1.-smoothstep(.34,.87,w));
    float ribbon=.026*sin(6.283185*year-.33)*(1.-smoothstep(.12,.74,w));
    float body=.043*sin(174.*x+1.8*sin(71.*x+a))+.018*cos(367.*x+9.*p.y);
    return late+ribbon+body+.083*figure.x+.207*figure.y+.105*fibres.x+.192*fibres.y;
  }
  float quarterSawn(vec2 p){return growth(p,0.);}
  void main() {
    #ifdef CLIP_SOLIDS
      if(dot(clip,vec4(P,1.))<.00003)discard;
    #endif
    vec3 n=normalize(normalSample),v=normalize(eye);
    // Sample the normal inside covered triangles, including rolled
    // highlights thinner than a pixel. Estimate the cone from the
    // geometry before flipping back faces or applying fine texture.
    float turn=min(1.5,length(vec2(length(dFdx(N)),length(dFdy(N)))));
    if(dot(n,v)<0.)n=-n;
    bool action=state.y>=128.;
    int f=int(state.y+.5)-(action?128:0);
    #ifdef CLIP_SOLIDS
      if(section==2.&&P.y<.802&&P.x>.573&&f==36&&P.z<.445)discard;
    #endif
    float rough=paint.a,metal=state.x,ao=state.z;
    vec3 albedo=paint.rgb;
    bool black=f==5||f==61||f==62||f==67||f==74;
    bool casting=f==15||f==63||f==65||f==72||f==80;
    vec2 uv=(P.xz-vec2(.236,-.7168))/vec2(2.4576,1.4336);
    vec2 plane=(P.xz-vec2(0.,-.7168))/vec2(2.7648,1.4336);
    // Calculate gradients before branching. At a rolled edge the
    // neighbouring fragment may be sampling an entirely different surface.
    vec2 dp=dFdx(P.xz),dq=dFdy(P.xz);
    vec2 atlas=vec2(2.4576,1.4336),baseAtlas=vec2(2.7648,1.4336);
    if(action&&installedAction>.5){
      // The moving heads share their local occlusion but the light
      // reaching them changes along the plate, through the slots and
      // over the course of the lift. Sample in the fixed plate frame.
      vec2 loc=(P.xz+vec2(-.2925,.7168+shiftTravel))/baseAtlas;
      vec2 slices=textureGrad(timberPass,loc,dp/baseAtlas,dq/baseAtlas).gb;
      float clear=mix(slices.x,slices.y,smoothstep(.794,.841,P.y));
      float inside=smoothstep(.295,.342,P.x)*(1.-smoothstep(.711,.755,P.x));
      ao*=mix(1.,.12+.88*clear,inside);
    }
    if(f==80&&n.y>.56){
      float field=textureGrad(timberPass,plane,dp/baseAtlas,dq/baseAtlas).a;
      ao=mix(ao,field,smoothstep(.56,.94,n.y));
    }
    // Moulded feet at the plate level share its projected shadow.
    // Return to traced vertex light continuously as the curve climbs.
    // These heights follow the receiver planes in instrument-light.
    bool pinField=P.x<.565;
    float bedLevel=P.x<.456?.866-.003*smoothstep(-.389,-.354,P.z):.863;
    float level=pinField?bedLevel:.8161+.0468*smoothstep(.484,.672,P.x);
    float edgeLight=f==15||f==80?1.-smoothstep(.00016,.00136,abs(P.y-level)):0.;
    float cover=f==65?1.:(pinField?edgeLight:0.);
    if(f==64&&n.y>.81&&openBelly>.5){
      ao=textureGrad(timberPass,plane,dp/baseAtlas,dq/baseAtlas).g;
    }else if((f==63||f==64||f==65||edgeLight>0.)&&n.y>.78&&separated<1.5){
      vec2 light=textureGrad(ambientPass,uv,dp/atlas,dq/atlas).rg;
      float weight=smoothstep(.78,.989,n.y)*(f==63||f==65?1.:edgeLight);
      ao=f==64?light.y:mix(ao,light.x,weight);
    }
    if(cover>0.&&n.y>.78){
      vec2 bed=(P.zx-vec2(-.7168,.236))/vec2(1.4336,.336);
      float fill=textureGrad(ambientPass,bed,dp.yx/vec2(1.4336,.336),dq.yx/vec2(1.4336,.336)).a;
      ao*=mix(1.,.64+.36*fill,smoothstep(.78,.989,n.y)*cover);
    }
    if(f==72){
      float rise=P.y-.8629;
      float lip=smoothstep(-.022,.006,rise);
      ao*=.33+.67*lip;
      if(n.y>.8)ao=mix(textureGrad(ambientPass,uv,dp/atlas,dq/atlas).r,ao,smoothstep(0.,.0021,rise));
    }
    bool loose=separated>.5&&P.y<${glue+.0015};
    if(f==64&&loose)ao=textureGrad(ambientPass,uv,dp/atlas,dq/atlas).b;
    if(f==64&&!loose&&n.y<-.8)ao=textureGrad(timberPass,plane,dp/baseAtlas,dq/baseAtlas).b;
    bool maple=f==75||f==76;
    bool nakedBed=(maple||f==77||f==4)&&n.y>.92&&P.x<.815&&abs(P.y-.679)<.00008;
    float depth=min(abs(P.y-.652),abs(P.y-.624));
    float weight=(f==73||maple)?smoothstep(.938,.997,-n.y)*
      (1.-smoothstep(.000015,.00017,depth)):0.;
    if(nakedBed||weight>0.)
      ao=mix(ao,textureGrad(timberPass,plane,dp/baseAtlas,dq/baseAtlas).r,nakedBed?1.:weight);
    if(f==64||f==16||f==4){
      vec2 xy=f==64?vec2(.427*P.x+.904*P.z,.904*P.x-.427*P.z):vec2(P.y+P.z,P.x);
      if(f==64){
        // A single board is edge-joined from straight-grained staves.
        // Vary their widths, colour and phase without bending the joints.
        float cut=xy.x*10.7+.17*sin(11.2*xy.x)+.104*sin(19.*xy.x);
        float match=noise(vec2(floor(cut),0.))-.5;
        float w=max(.00001,fwidth(cut));
        float seam=1.-smoothstep(.00048,.00048+w,abs(fract(cut+.5)-.5));
        float fibres=growth(xy,match*1.913);
        albedo*=1.+fibres*vec3(.83,1.,1.22)+match*vec3(.115,.145,.19)
            -.085*seam*.002/(.002+w);
      }else albedo*=1.+wood(xy);
    }
    if(f==39){
      // Longitudinal figure follows the maple round the bridge. On a
      // vertical face the growth rings run level all the way to the cap.
      vec2 along=vec2(.901,-.434);
      float s=dot(P.xz,along),t=dot(P.xz,vec2(-along.y,along.x));
      float end=abs(n.y);
      float crosscut=P.y+.0011*sin(28.*s+3.*t);
      albedo*=1.+.75*quarterSawn(vec2(mix(crosscut,t,end*end),s));
    }
    if(f==66){
      vec2 cuts=vec2(.904*P.x-.427*P.z,.427*P.x+.904*P.z);
      float stripe=quarterSawn(vec2(cuts.x+P.y*.58,cuts.y));
      albedo*=vec3(1.014,.966,.912)+stripe*vec3(.98,1.12,1.24);
      // A plug is cut level with the cambered back. Evaluate the end
      // grain on the curved surface so no extra plane can flicker there.
      float r2=1.;
      for(int j=0;j<${plugCount};j++){
        vec2 offset=P.xz-plugs[j];
        r2=min(r2,dot(offset,offset));
      }
      float r=sqrt(r2),w=max(.000024,.54*fwidth(r));
      float disk=(1.-smoothstep(.00315-w,.00315+w,r))*(1.-smoothstep(.002,.008,w));
      float ring=1.-smoothstep(.000076,.000076+w,abs(r-.00297));
      vec3 endgrain=paint.rgb*vec3(.73,.64,.56)*(1.+.11*noise(floor(cuts*1100.)));
      albedo=mix(albedo,endgrain*(1.-.5*ring),disk);
    }
    if(f==73){
      vec2 axis=vec2(cos(state.w),-sin(state.w));
      vec2 cut=vec2(dot(P.xz,vec2(-axis.y,axis.x)),dot(P.xz,axis));
      // Continuous ring phase across the face, the eased arris and the
      // flank. A distant pith keeps the cut nearly radial.
      float angle=.69+.22*sin(3.71*state.w+.8);
      float run=length(vec2(1.26+cut.x,angle+P.y-.69));
      float grain=growth(vec2(run,cut.y),state.w);
      albedo*=vec3(1.,.964,.942)+grain*vec3(.79,.97,1.15);
    }
    if(maple){
      // A shallow wave in the laminae as the long cut wraps the tail.
      float t=f==76?P.x+.72*P.z:P.z;
      float a=(f==76?state.w:P.x)+.72*P.y;
      float cut=a+.00135*sin(t*16.+37.*a)+.00053*sin(138.*a+26.*t);
      float curl=.049*sin(345.*cut+2.*sin(16.*t));
      float fibre=growth(vec2(cut,t),f==76?paint.r*6.1:0.);
      albedo*=1.+.64*fibre+curl;
    }
    if(f==77)albedo*=1.+.72*quarterSawn(vec2(P.z+P.y*.58,P.x));
    if(f==78)albedo*=1.+.85*quarterSawn(vec2(P.x+P.z,P.y));
    if(f==79)albedo*=1.+.68*quarterSawn(vec2(P.x+.052*P.z+P.y*.61,P.z));
    if(f==38) {
      float u=P.x+(P.z+.72)*.027;
      float figure=sin(198.*P.y+1.42*sin(21.*u)+sin(33.*P.y+12.*u));
      float grain=wood(vec2(P.y+.003*figure,u));
      albedo*=vec3(.71,.51,.39)*(.87+.111*figure+grain*1.73);
    }
    vec2 pigment=vec2(0.);
    if(casting){
      pigment=bronze(P,n);
      rough+=.023+.059*pigment.y+.034*pigment.x;
      albedo*=vec3(.99,.958,.842)*(1.+.169*pigment.x+.141*pigment.y);
      if(cover>0.)ao=pow(max(.001,ao),1.+.32*cover*smoothstep(.65,.989,n.y));
    }
    if(f==36||f==41||f==6){
      vec2 fibers=texture2D(micro,vec2(P.x+.35*P.z,P.z+.96*P.y)/.039).ba;
      albedo*=.75+.31*fibers.x+.19*fibers.y;
    }
    if(f==13){
      float trim=1.-smoothstep(.174,.2,P.x);
      ao=mix(.43+.57*trim,ao,.66);
      // Short penumbrae from the rounded shoulders of neighbouring sharps.
      float j=(P.z+.6125)*(52./1.225);
      float pitch=mod(floor(j+.5)-1.+7.,7.);
      float off=pitch==0.?.00122:pitch==2.?-.00165:pitch==3.?.00165:pitch==5.?-.00191:0.;
      float dz=abs((fract(j+.5)-.5)*1.225/52.-off);
      if(pitch!=1.&&pitch!=4.&&j>.5&&j<50.5){
        float dist=length(max(vec2(dz-.0056,.097-P.x),vec2(0.)));
        ao*=1.-.37*exp(-dist/.0056);
      }
      ao*=1.-.33*exp(-max(0.,.2-P.x)/.015);
      albedo*=vec3(1.19,1.13,1.06);
    }
    if(black)albedo*=vec3(.66,.76,.82);
    if(f==64){
      albedo*=vec3(.758,.664,.574);
      if(separated<.5)ao*=.59+.41*smoothstep(.32,.73,ao);
    }
    if(f==58)rough=.235;
    float facing=sat(dot(n,v));
    vec3 ray=reflect(-v,n);
    // The rolled edges span only a few fragments from the gallery.
    // Spread narrow highlights over the projected width of a pixel.
    float footprint=span/viewport.y;
    float cone=sqrt(rough*rough+min(.9,turn*.68));
    vec3 reflectionColor=black?softboxes(P,ray,turn):room(P,ray,cone);
    vec3 sky=vec3(1.,.91,.82)*(.31+.24*(n.y*.5+.5));
    vec3 lit=sky
       +vec3(1.,.85,.65)*.91*sat(dot(n,vec3(-.52,.74,.425)))
       +vec3(1.,.95,.91)*.53*sat(dot(n,vec3(.74,.51,.435)))
       +vec3(.76,.81,.88)*.31*sat(dot(n,vec3(.15,.48,-.86)));
    // Several layers of clear varnish soften the light under the main leaf.
    if(!black)ao*=mix(1.,deskAccess(P),.53+.41*max(0.,n.y));
    float occlusion=.044+.956*pow(max(.001,ao),1.55);
    float wash=1.-.35*smoothstep(-.18,.81,P.z)+.08*cos(6.*P.x-.7);
    if(f==64||casting||f==38||f==39)lit*=wash*vec3(.85,.799,.737);
    if(f==73||f==66||f==64||maple){
      // Broad bounce off the floor keeps the glue side visible between
      // the five braces, even when seen from below the keyboard.
      lit+=vec3(.43,.42,.41)*sat(dot(n,vec3(.33,-.87,-.366)));
      if(f==64&&P.y<${glue+.0015})lit*=vec3(1.11,1.29,1.68);
    }
    // The board excludes overhead light from a brace flank. Its outer
    // face sees the whole floor, the inset sides mostly reflected wood.
    if(f==73||maple){
      float floorLight=smoothstep(.03,.93,-n.y);
      float deep=smoothstep(.645,.749,P.y);
      vec3 side=vec3(.62,.5,.415)*(1.-.32*deep);
      float installed=separated>.5?.43:1.;
      lit*=mix(vec3(1.),mix(side,vec3(1.,.983,1.079),floorLight),installed*(1.-smoothstep(.37,.95,n.y)));
    }
    // Revealing the belly admits light through the former shadow
    // of the iron. Retain some shading under the fixed bridges.
    if(separated>.5&&!loose&&(f==64||f==16||f==73||f==39||f==4)){
      occlusion=mix(occlusion,.9,f==64?.12:.28);
      if(f==64)lit*=vec3(.98,.92,.91);
    }
    if(f==34||f==68||f==69||f==2)lit*=.68;
    vec3 fresnel=mix(vec3(.045),albedo,metal);
    fresnel+=(1.-fresnel)*pow5(1.-facing)*(.91-.62*rough);
    if(black){
      fresnel=vec3(.047+.69*pow5(1.-facing));
      if(P.y<.59)fresnel*=1.38;
      float silk=lobe(ray.y+.185-.082*ray.x,.083,turn);
      float keylight=lobe(ray.x+.47+.13*P.z,.146,turn);
      reflectionColor+=vec3(.22,.24,.28)*silk*(.21+.79*keylight);
      reflectionColor+=vec3(.31,.324,.35)*keylight*(1.-smoothstep(.04,.42,abs(ray.y+.1)));
      reflectionColor+=vec3(.182,.165,.142)*lobe(ray.y+.23,.125,turn);
      if(P.y<.592){
        reflectionColor*=.46+.47*smoothstep(.4,1.,n.z);
        reflectionColor+=vec3(.12,.086,.054)*lobe(ray.y+.09,.057,turn);
      }
      if(f==62){
        float light=.19+.81*lobe(ray.z+.767-P.z*.042,.119,turn);
        reflectionColor+=vec3(.34,.267,.21)*exp(-sq((P.y-.803)/.061))*light;
      }
      if(f!=62){
        // Common clear coat for the case, lid and music desk. Let bright
        // studio strips through while deepening the black between them.
        float light=smoothstep(.22,1.55,reflectionColor.g);
        reflectionColor*=mix(.50,1.04,light);
        // A graduated silk with a slim return. Project the reflected ray
        // toward the ceiling for horizontal surfaces and the side
        // windows for vertical ones. The tilted desk faces the front silk.
        float top=smoothstep(.18,.85,abs(n.y));
        float wall=(2.04-clamp(ray.z*6.,-1.,1.)*P.z)/max(.06,abs(ray.z));
        float roof=(2.42-P.y)/max(.06,ray.y);
        vec3 hit=P+mix(wall,roof,top)*ray;
        float u=hit.x+.32*hit.z-2.35;
        float strength=smoothstep(.2,.66,mix(abs(ray.z),ray.y,top));
        if(f==74){
          u=P.z+.81+(ray.z+.06*ray.y)*((P.x+1.04)/max(.1,-ray.x));
          strength=.82*smoothstep(.25,.7,-ray.x);
          reflectionColor*=mix(1.,.24,smoothstep(.65,.86,-n.x));
        }
        float feather=1.-smoothstep(-.035,.026,u);
        float strip=feather*(.46*lobe(u+.08,.37,turn)+1.46*lobe(u+.031,.122,turn))
                   +.44*lobe(u-.061,.022,turn);
        reflectionColor+=vec3(.92,.965,1.)*strip*strength;
      }
      float roll=smoothstep(.055,.32,turn);
      reflectionColor=mix(reflectionColor,vec3(.57,.585,.61)+min(reflectionColor*.32,vec3(.21)),roll*.83);
      fresnel=mix(fresnel,vec3(.085),smoothstep(.09,.53,turn));
      occlusion=.36+.64*ao;
    }
    if(f==61&&clip.w==1.) {
      float planeWeight=smoothstep(.975,.9999,dot(n,leafNormal));
      vec4 reflected=mirror(reflection,leafUV,1.16)*planeWeight;
      reflectionColor=reflectionColor*(1.-reflected.a)+reflected.rgb*vec3(1.23,1.14,1.055);
      fresnel*=1.+.63*planeWeight;
    }
    float openFace=0.;
    if(f==62&&clip.w==1.){
      vec3 normal=boardFace.z*vec3(-boardFace.y,boardFace.x,0.);
      float planeWeight=smoothstep(.96,.999,dot(n,normal));
      openFace=planeWeight*smoothstep(.68,.965,-normal.x);
      float up=dot(P.xy-vec2(${axle[0]},${axle[1]}),boardFace.xy);
      vec2 at=vec2(P.z*boardFace.z/1.44,(up-${centre})/${mapHeight})+.5;
      vec2 uvBoard=(at-boardUV.xy)*boardUV.zw;
      // Keep the live mirror sharp but mip-filtered. Its coverage masks
      // the studio lights. Ease back the gain at grazing angles where
      // the clear coat already has a strong Fresnel reflection.
      float width=mix(1.36,1.04,openFace);
      vec4 reflected=textureGrad(keyboard,uvBoard,dFdx(uvBoard)*width,dFdy(uvBoard)*width)*planeWeight;
      // Deepen the spaces between existing bright cards. Looking almost
      // level across the keys, avoid amplifying subpixel slivers of ivory.
      float roomGain=mix(.48,1.,smoothstep(.28,1.48,reflectionColor.g));
      vec3 roomLight=mix(reflectionColor,roomGain*reflectionColor+fallboardLights(P,ray,turn),openFace);
      float gain=1.+1.92*openFace*(1.-smoothstep(.1,.4,fresnel.r))*smoothstep(.035,.165,-ray.y);
      reflectionColor=roomLight*(1.-reflected.a)+reflected.rgb*gain;
      fresnel*=1.+.48*planeWeight;
    }
    if(f==67&&P.y>.984&&n.y>.9&&clip.w==1.){
      float planeWeight=smoothstep(.952,.999,n.y)*smoothstep(.984,.9859,P.y);
      vec4 reflected=mirror(upper,rimUV,1.17)*planeWeight;
      reflectionColor=reflectionColor*(1.-reflected.a)+reflected.rgb;
    }
    if(!black){
      float blur=min(.9,rough*1.11);
      reflectionColor=mix(reflectionColor,lit*.25,blur);
      if(metal>.7){
        float d=dot(ray,normalize(vec3(-.681,.75,.33)));
        float s=pow(max(0.,d),39.)/(1.+sq(4.*turn));
        reflectionColor+=vec3(1.,.81,.54)*2.2*s;
        reflectionColor*=.68+.26*sin(ray.x*6.+ray.z*2.8);
      }
    }
    if(casting){
      // Bronze powder under a thin clear finish. The broad tinted
      // reflection moves independently of the finer clear-coat image.
      reflectionColor=reflectionColor*.55+vec3(.109,.083,.055);
      reflectionColor+=vec3(.95,.887,.757)*pow(sat(dot(ray,normalize(vec3(-.13,.83,.57)))),16.);
      reflectionColor*=1.+.272*pigment.x+.103*pigment.y;
      reflectionColor*=wash;
    }
    if(f==68){
      // Very fine parallel tool marks rotate with each slotted head.
      vec2 axis=vec2(cos(state.w),-sin(state.w));
      vec2 xy=vec2(dot(axis,P.xz),dot(vec2(-axis.y,axis.x),P.xz));
      vec2 grind=texture2D(micro,xy*vec2(3.1,68.)).ba-.5;
      float strip=dot(ray.xz,axis);
      float chrome=.22+.46*sq(1.-abs(strip))+.42*lobe(strip-.36,.13,turn);
      reflectionColor=mix(reflectionColor*.71,vec3(chrome),.46)*(.94+.26*grind.x+.39*grind.y);
      reflectionColor*=vec3(1.08,1.19,1.36);
    }
    if(f==69){
      // A polished steel flat sees the gold wrestplank bed below it.
      // The turned shoulder and the crown pick up a pair of tall cards.
      // Limit the footprint of the bed at low angles and roll off both
      // reflections when several normals share one pixel.
      float height=P.z<-.379?${pinLevel(true)+plateLift}:${pinLevel(false)+plateLift};
      float travel=max(0.,P.y-height)/max(.04,-ray.y);
      vec2 hit=P.xz+ray.xz*travel;
      float land=smoothstep(.225,.26,hit.x)*(1.-smoothstep(.465,.52,hit.x))*
        (1.-smoothstep(.666,.731,abs(hit.y)))*smoothstep(.01,.48,-ray.y);
      float flag=smoothstep(.05,.46,abs(ray.z+.34*ray.x));
      // The interleaved rows occlude most of the room near the foot.
      // Beyond a few millimetres the reflections break into dark flats,
      // a warmer lowest strip and thin highlights across the shoulder.
      float canopy=smoothstep(.002,.018,P.y-height);
      vec3 brass=vec3(.39,.215,.089)*(.04+.78*flag*flag);
      reflectionColor=mix(reflectionColor*vec3(.63,.8,1.13),brass,.77*land);
      float key=lobe(ray.x+.26*ray.z-.36,.050,turn*.73);
      float rim=lobe(ray.z-.33*ray.x+.25,.043,turn*.73);
      float crown=lobe(ray.y-.46,.075,turn);
      reflectionColor+=vec3(1.49,1.68,1.96)*(key+.72*rim+.84*crown)*(.22+.78*sat(ray.y+.4));
      reflectionColor*=(.35+.65*canopy)*(.78+.22*sat(n.y+.2));
      float bevel=smoothstep(.02,.13,n.y)*(1.-smoothstep(.16,.43,n.y));
      reflectionColor+=vec3(.66,.74,.86)*bevel*lobe(ray.y+.51,.072,turn);
    }
    if(f==35&&P.x<.48){
      // The steel coils catch a finer image of the same cards.
      float glare=lobe(ray.x+.26*ray.z-.36,.096,turn)+lobe(ray.y-.41,.086,turn);
      reflectionColor=.72*reflectionColor+vec3(1.51,1.38,1.25)*glare;
    }
    vec3 base=(1.-metal)*albedo*lit*occlusion;
    vec3 gloss=fresnel*reflectionColor*mix(occlusion,sqrt(occlusion),black?.75:.244);
    vec3 color=base+gloss;
    if(separated>.5){
      if(f==16||f==73)color*=vec3(.75,.636,.55);
      if(f==39||f==4)color*=vec3(.82,.75,.67);
      if(f==64&&!loose)color*=vec3(.86,.808,.762);
      if(loose&&(f==64||f==66)){
        float slope=sat(dot(n,normalize(vec3(.81,separated>1.5?1.:-1.,-.26))));
        float edge=.89+.24*smoothstep(.85,2.44,P.x);
        vec3 pine=albedo*vec3(1.11,1.09,1.06);
        if(f==64)pine*=vec3(1.28,1.48,1.98);
        color=pine*edge*(.30+1.14*slope)*(.095+.905*pow(max(ao,.01),1.62));
        color+=.085*reflectionColor*occlusion;
      }
    }
    if(f==34)color*=vec3(1.28,1.53,1.79);
    if(f==35)color=mix(color,(.10+.26*ao)*vec3(.85,.853,.82),smoothstep(.33,1.16,turn));
    if(f==42)color*=vec3(2.35,2.,1.8);
    if(f==2&&metal>.7&&albedo.r>albedo.b*1.42)color*=vec3(1.37,1.29,1.19);
    if(casting){
      vec3 key=normalize(vec3(.61,1.,.59)+vec3(1.03,0.,.95)*(vec3(.66,0.,.17)-P));
      vec3 edge=normalize(vec3(-.75,.71,-.13));
      float enamel=pow(sat(dot(ray,key)),72.)+.46*pow(sat(dot(ray,edge)),114.);
      vec3 silk=room(P,ray,sqrt(.024+.39*turn));
      color+=occlusion*(.043+.096*pow5(1.-facing))*(silk+6.*enamel);
      color*=vec3(1.05,1.03,1.02);
    }
    if(f==58)color+=vec3(.032,.025,.022)*sat(dot(n,vec3(-.83,-.15,.485)));
    if(f==62)color+=vec3(.008,.0055,.0033)*exp(-sq((P.y-.804)/.071))*(1.-.825*openFace);
    if(f==13)color*=1.-.29*state.w;
    if(section>.5){
      float bay=.86+.14*cos(6.15*P.z-.5);
      float beam=exp(-sq((P.z+.081)/.21));
      float height=smoothstep(.708,.867,P.y);
      color*=vec3(.89,.813,.76)*mix(.51,1.04,height)*bay*(1.+.29*beam);
      if(f==41)color*=vec3(.92,1.,1.07);
    }
    if(f==58||f==59)color*=vec3(1.29,1.23,1.21);
    if(f==14)color*=.58;
    if(f==13)color*=.89;
    if(f==41)color*=.74;
    if(f==13||f==14){
      float glint=f==13?exp(-sq((P.x-.067)/.024)):exp(-sq((P.x-.133)/.021));
      float warm=highlight*state.w*(.12+.88*glint);
      color=mix(color,vec3(1.21,.48,.078),warm*.73);
    }else if(f!=68&&f!=73&&f!=76)color+=vec3(.099,.039,.011)*state.w*highlight;
    gl_FragColor=vec4(color,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
