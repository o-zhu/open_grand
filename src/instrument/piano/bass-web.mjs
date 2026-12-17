// Bass break, from the player-side lip to the transverse bar. Two
// narrow walls rise from a common floor spanning the two pin beds.
// Dimensions inferred from photographs, in millimetres before plateLift.
import * as T from 'three';
import {sweep} from './web.mjs';
import {course} from './scale.mjs';

export const webBolts=[
  [.267,-.433,.8555,22,.92],[.267,-.327,.8555,49,.92]
];

// x, wall centres, shared crest, height in the middle, underside.
// Ease the bass foot past the E2 leads and keep the other one outside
// the first tenor agraffe rail. Close the channel inside the crossbar.
const profile=[
  [249,-432.7,-327.1,843.1,838.6,830.6],
  [254,-431.3,-327.2,847.2,837.9,830.6],
  [263,-428.8,-327.4,854.1,837.6,830.6],
  [281,-423.0,-327.6,855.1,837.6,830.6],
  [310,-413.0,-327.9,856.2,837.6,830.6],
  [350,-403.7,-329.5,861.0,837.6,830.6],
  [383,-396.7,-330.8,868.7,837.6,830.6],
  [404,-391.5,-331.7,877.2,838.2,830.6],
  [419,-387.0,-332.4,885.7,840.8,831.0],
  [434,-382.7,-333.1,895.0,845.9,833.3],
  [449,-378.8,-333.6,902.8,854.2,841.2],
  [462,-375.8,-334.0,908.1,866.7,852.0],
  [473,-373.5,-334.1,911.0,883.9,866.7],
  [480,-372.0,-333.9,912.9,901.7,877.1],
  [485,-370.3,-333.3,913.9,910.3,884.1],
  [490,-368.7,-332.6,914.92,913.6,887.5],
  [494,-367.1,-332.1,915,914.6,888.0]
];

// Use x as the common parameter for the fillets and both rails. A
// harmonic mean tangent keeps the floor between the walls planar.
function stations(){
  const slopes=profile.map((p,i)=>p.map((_,k)=>{
    const slope=j=>(profile[j+1][k]-profile[j][k])/(profile[j+1][0]-profile[j][0]);
    if(!i)return slope(0);
    if(i===profile.length-1)return slope(i-1);
    const a=slope(i-1),b=slope(i);
    return a*b<=0?0:2*a*b/(a+b);
  }));
  const result=[profile[0]];
  for(let i=1;i<profile.length;i++){
    const a=profile[i-1],b=profile[i],dx=b[0]-a[0];
    const n=Math.max(4,Math.ceil(dx/(a[0]>=404&&a[0]<490?.85:4)));
    for(let j=1;j<n;j++){
      const t=j/n,u=1-t;
      result.push(a.map((v,k)=>v+(b[k]-v)*t*t*(3-2*t)+dx*t*u*(u*slopes[i-1][k]-t*slopes[i][k])));
    }
    result.push(b);
  }
  return result;
}

export function bassWeb(g,metal){
  const {x:guideX,y:guideY,z:guideZ}=course(19);
  // Last brass guide (E2). The land continues behind the pin bed.
  // Wrap the foot around its end, then lift the underside into the
  // transverse bar. Keep a narrow arch for the hammers behind it.
  const end=guideX*1000+32,side=guideZ*1000+8.68,deck=guideY*1000-8.34;
  const rows=stations().map(([x,lo,hi,h,flat,sole])=>{
    const roll=T.MathUtils.smoothstep(x,404,455);
    const wall=(z,s,bed)=>{
      const at=(d,y)=>new T.Vector3(x,y,z+d*s).multiplyScalar(.001);
      // The outside toe sinks into the drilled flat. Behind the guides
      // it rolls under the arch, clearing the action below the strings.
      const left=s>0;
      const seat=left?T.MathUtils.smoothstep(x,407,429):T.MathUtils.smoothstep(x,388,420);
      const arch=left?T.MathUtils.smoothstep(x,end-2,end+21):T.MathUtils.smoothstep(x,449,475);
      const base=T.MathUtils.lerp(sole,830.6,seat*(1-arch));
      const y=T.MathUtils.lerp(T.MathUtils.lerp(bed,sole+3.1,roll),
        T.MathUtils.lerp(left?deck-.028:833.37,sole+3.1,arch),seat);
      const extension=Math.max(0,z-side-8.04+2.02);
      const toe=left?extension*(1-T.MathUtils.smoothstep(x,end-1,end+15)):0;
      const R=Math.min(1,(flat-sole)/6,(h-flat)/10);
      const draft=1+.021*(h-y);
      const lift=Math.min(1,(h-3.9-y)/5.85);
      return [at(-6.3-toe,base),at(-6.94-toe,base+.05),at(-7.37-toe,base+.19),
        at(-7.62-toe,base+.36),at(-7.82-toe,base+.55),at(-7.953-toe,base+.76),
        ...(left?[at(-8.02-toe,base+1.16),at(-8.04-toe,y-.74),
          at(-8.04-toe,y-.23)]:[at(-8.022,base+.985),at(-8.04,y-.21)]),
        at(-8.026-toe,y-.137),at(-7.989-toe,y-.079),at(-7.923-toe,y-.034),
        at(-7.795-toe,y-.012),at(-7.13-toe,y+.012),at(-6.805-toe,y+.043),at(-6.19-.93*toe,y+.233),
        at(-5.21-.81*toe,y+.84),at(-4.72-.755*toe,y+1.39*lift),at(-4.49-.727*toe,y+1.98*lift),at(-4.32-.705*toe,y+2.58*lift),
        at(-4.21-.69*toe,y+3.53*lift),at(-4.14-.676*toe,y+4.6*lift),at(-4.06-.661*toe,y+5.85*lift),
        at(-3.77,h-3.62),at(-3.58,h-1.82),at(-3.21,h-.85),
        at(-2.47,h-.27),at(-1.33,h-.025),at(.97,h),
        at(2.07,h-.11*R),at(2.99,h-.54*R),at(3.51,h-1.36*R),
        at(3.75,h-2.81*R),at(3.3+draft,flat+4.18*R),
        at(3.63+draft,flat+2.26*R),at(4.2+draft,flat+1.09*R),
        at(5.26+draft,flat+.39*R),at(6.88+draft,flat+.086*R),
        at(8.76+draft,flat)];
    };
    const a=wall(lo,1,835),b=wall(hi,-1,832);
    // The two heels of the arch rise at different rates. Follow
    // their twist across its width instead of spanning it with a
    // single long diagonal that lights up below the bass break.
    const underside=Array.from({length:13},(_,i)=>b[0].clone().lerp(a[0],(i+1)/14));
    return [...a,...b.reverse(),...underside,a[0]];
  });
  sweep(g,metal,rows,'Bass web',true);
}
