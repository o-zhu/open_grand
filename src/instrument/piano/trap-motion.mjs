// World metres, player to tail (+X), bass to treble (+Z).
// 3 spoons, 4 rods, 5 first levers, 6 secondary levers and pitman.
// 7 belongs to the isolated soundboard. 8 tray, 9 underlevers, 10 top
// posts, 11 sostenuto, 12 escapable tabs, 13 centre link, 14 springs.
export const axle=[.726,.723], postArm=.0645;
export const trayRest=.10371456807230879; // 3.175 mm clearance under the levers
// A single straight bank follows the guide line in plan. The tray,
// underlevers, pivots and sostenuto shaft share its horizontal frame.
// Z in bankX is in the assembled instrument, X in the bank frame.
const rake=.04,datum=-.635,postX=axle[0]-postArm;
// 1.275 mm for the midpoint of the shift plus 0.475 mm to centre
// the oblique lever toes across both key-frame stops.
export const postBias=.00175;
export const bankAngle=Math.atan(rake);
const c=Math.cos(bankAngle),s=Math.sin(bankAngle);
export const bankOrigin=[postX-c*postX+s*datum,datum-s*postX-c*datum];
export const bankZ=(x,z)=>datum+(z-datum-s*(x-postX))/c;
export const bankX=(x,z)=>postX+(x-postX)/c-rake*(z-datum);
export const tailShift=z=>-rake*(z-1000*datum); // mm on the keystick drawing
export const liftPivot=.7474259012314066;
export const shiftPivot=.155;
export const blade=[.646,.741];
const contact=.717543798423; // (.715,.699) rotated by trayRest
export const pitman=[bankX(contact,.088),.697990148843];
export const socketZ=bankZ(contact,.088);
export const crankZ=bankZ(blade[0]+.009*Math.cos(Math.PI/6),-.351);
export const ports=[
  {name:'Shift pin',x:.282,z:-.024,r:.010},
  {name:'Sostenuto',x:bankX(blade[0]+.009*Math.cos(Math.PI/6),-.351),z:-.351,r:.0085},
  {name:'Damper pitman',x:pitman[0],z:.088,r:.013}
];

// Also used for pointer hits and the moving camera labels. Solve the
// trap angle by intersecting the pitman with the pivot circle.
export function sustainStroke(depth,lift){
  const angle=trayRest*(1-Math.min(depth/.14,1))-Math.asin(.005*lift/postArm);
  const x=axle[0]-.011*Math.cos(angle)+.024*Math.sin(angle)-contact;
  const y=axle[1]-.011*Math.sin(angle)-.024*Math.cos(angle)-.557;
  const a=pitman[0]-liftPivot,b=.017,u=a+c*x,L=pitman[1]-.574;
  const d=.5*(a*a+b*b+u*u+y*y+(s*x)**2-L*L);
  const q=a*u+b*y,k=a*y-b*u;
  const trap=2*Math.atan((d-q)/(k-Math.sqrt(Math.max(0,k*k+q*q-d*d))));
  return {angle,trap,stroke:Math.asin((.509-liftPivot)*Math.sin(trap)/.124)};
}

const rotate=(plane,origin)=>`
      mat2 turn=mat2(cos(t),sin(t),-sin(t),cos(t));
      p.${plane}=${origin}+turn*(p.${plane}-${origin});
      n.${plane}=turn*n.${plane};`;
const pivot=`vec2(${axle})`;
const xy=center=>rotate('xy',center);
const yz=center=>rotate('yz',center);

// The right pedal is one coupled mechanism. Convert measured depth to the
// existing acoustic lift first. Close the 1/8" gap before moving a single
// underlever. Two circles close the link from tray socket to trap lever.
// Using tan(t/2) keeps small angle changes visible near the pedal stops.
// 16 is the double-ended return spring. The centre stays put and both
// toes follow the keyframe. Release the small preload on the open bed.
export const springShape={axis:.490,root:.012,free:.047};
export const trapMotion=`
    if(mode==16.){
      float x=p.x-${springShape.axis};
      float u=clamp((abs(x)-${springShape.root})/${springShape.free},0.,1.);
      float travel=openBelly>.5?-.0008:shiftTravel;
      p.z+=travel*u*u*(3.-2.*u);
      n.x-=n.z*travel*sign(x)*6.*u*(1.-u)/${springShape.free};
      n=normalize(n);
    }
    if(mode>=3. && mode<=14. && mode!=7.){
      int id=int(tags.w-mode*128.);
      float t=0.;
      bool angled=mode>=8. && mode<=12.;
      mat2 bank=mat2(${c},${s},-${s},${c});
      vec2 datum=vec2(${bankOrigin});
      if(angled){
        p.xz=transpose(bank)*(p.xz-datum);
        n.xz=transpose(bank)*n.xz;
      }
      if(mode<=6. || mode==14.){
        float stroke=levers[id]*.067;
        if(id==2){
          float travel=clamp(levers.z/.14,0.,1.);
          float a=${trayRest}*(1.-travel)-asin(.005*trayLift/${postArm});
          vec2 top=${pivot}+mat2(cos(a),sin(a),-sin(a),cos(a))*vec2(-.011,-.024);
          vec2 off=bank*vec2(top.x-${contact},0.);
          top.x=${pitman[0]}+off.x;
          vec2 base=vec2(${liftPivot},.557);
          vec2 arm=vec2(${pitman[0]},.574)-base,b=top-base;
          float length0=${pitman[1]}-.574;
          float d=.5*(dot(arm,arm)+dot(b,b)+off.y*off.y-length0*length0);
          float q=dot(arm,b),k=arm.x*b.y-arm.y*b.x;
          t=2.*atan((d-q)/(k-sqrt(max(0.,k*k+q*q-d*d))));
          stroke=asin((.509-${liftPivot})*sin(t)/.124);
          if(mode==6.){
            vec2 low=base+mat2(cos(t),sin(t),-sin(t),cos(t))*arm;
            vec3 u=vec3(top-low,off.y)/length0;
            vec3 side=normalize(vec3(u.y,-u.x,0.));
            mat3 lean=mat3(side,u,cross(side,u));
            p=vec3(low,.088)+lean*(p-vec3(${pitman[0]},.574,.088));
            n=lean*n;
          }
        }else if(id==0){
          t=asin(shiftTravel/.106);
          float rise=.124*sin(t)+.014*(1.-cos(t));
          t=asin(rise/(.282-${shiftPivot}));
          stroke=asin((.509-${shiftPivot})*sin(t)/.124);
          if(mode==6.){
            t=asin(shiftTravel/.106);
            ${yz('vec2(.583,-.024)')}
          }
        }else{
          t=-asin(.124*sin(stroke)/.103);
          if(mode==6.){
            t=-asin(.103*sin(t)/.100);
            ${yz('vec2(.541,-.242)')}
          }
        }
        activity=levers[id]*(mode==3.?1.:.52);
        if(mode==3.){
          t=stroke;
          ${xy('vec2(.385,.055)')}
        }else if(mode==4.){
          p.x+=.124*(cos(stroke)-1.)*clamp((.547-p.y)/.492,0.,1.);
          p.y+=.124*sin(stroke);
        }else if(mode==5.){
          vec2 centre=id==0?vec2(${shiftPivot},.557):id==1?vec2(.612,.567):vec2(${liftPivot},.557);
          ${xy('centre')}
        }else if(mode==14.){
          float floorY=id==1?.579:.569;
          float fraction=clamp((.63455-p.y)/(.63455-floorY),0.,1.);
          p.y+=fraction*(p.x-(id==0?${shiftPivot}:id==1?.612:${liftPivot}))*sin(t);
        }
      }else if(mode==8.){
        t=-${trayRest}*clamp(levers.z/.14,0.,1.)-asin(.005*trayLift/${postArm});
        ${xy(pivot)}
      }else if(mode==11.){
        t=levers.y*1.0471975512;
        ${xy(`vec2(${blade})`)}
      }else if(mode==13.){
        p.y+=levers.y*.009;
      }else{
        int i=id-21;
        float lift=notes[i].y;
        float rise=.005*lift;
        t=-asin(rise/${postArm});
        activity=notes[i].w;
        if(mode==9.){
          ${xy(pivot)}
        }else{
          // The pin arcs a fraction of a millimetre under the pivoting
          // top post. Its upper barrel stays aligned with the wire.
          float x=${postArm}*(1.-cos(t));
          if(mode==12. && levers.y>.5){
            int chunk=i/24;
            if((int(caught[chunk]) & (1 << (i-24*chunk)))==0){
              t=.84*smoothstep(.14,1.,lift);
              ${xy('vec2(.659,.738)')}
            }
          }
          p.x+=x*clamp((.745-p.y)/.022,0.,1.);
          p.y+=rise;
        }
      }
      if(angled){
        p.xz=bank*p.xz+datum;
        n.xz=bank*n.xz;
      }
    }
`;
