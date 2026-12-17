// Millimetres in plate space, x toward the tail. The two straight pressure
// edges are fixed by the wire scale. The larger transverse rib curves
// independently above them. Interpolate between the two in each section.
import * as T from 'three';
import {capo,course} from './scale.mjs';
import {sweep,rolledStock} from './web.mjs';
import {part} from './parts.mjs';

const point=(x,y,z)=>new T.Vector3(x*.001,y*.001,z*.001);

// A concave apron rolls forward from the wall of the transverse rib.
// Turn the ends of the lip into the short ribs. Keep the straight blade
// seat under this apron, including the ends beyond the outside wires.
export function capoCasting(g,iron,a,b){
  const low=a===53,first=low?140:416,last=low?416:688;
  const p=course(a),q=course(b),rate=(q.x-p.x)/(q.z-p.z);
  const end=[1,4.8,5.3,5.7,6.4,7.4,8.8,10.6,13,16,20];
  const stations=[...end.map(d=>first+d),
    ...Array.from({length:11},(_,k)=>first+20+(last-first-40)*(k+1)/12),
    ...end.toReversed().map(d=>last-d)];
  const apron=[],blade=[];
  for(const z of stations){
    const x=1000*p.x+rate*(z-1000*p.z),rail=1000*capo(z*.001);
    const d=Math.min(z-first,last-z);
    const turn=Math.max(0,(14-Math.max(4.75,d))/9.25)**2;
    // The crossbar straightens for a short run after the first joint.
    // Follow its inner face there so the root vanishes into the wall.
    const inset=.68*(1-T.MathUtils.smoothstep(z,154,221));
    const nose=x-10-5.3*turn,root=rail-8.04+inset,depth=root-nose-2.6;
    const crest=861.8+2.65*turn;
    const section=[[rail+.8,888.8],[rail+.53,889.72],[rail-.26,890.2],
      [root+1.65,890.2],[root+.63,889.88],[root+.19,889.2],[root,886]];
    for(let i=1;i<=13;i++){
      const angle=Math.PI*.5*i/13;
      section.push([root-depth*(1-Math.cos(angle)),crest+(886-crest)*(1-Math.sin(angle))]);
    }
    // Let the apron and the outward side of the pressure bar meet
    // on a common slope. The exposed contour continues through the
    // contact instead of leaving a second ridge below the wires.
    const join=4.19+1.15*turn,y=856.47+.27*turn;
    section.push([nose+1.42,crest-.15],[nose+.57,crest-.57],[nose+.12,crest-1.18],
      [nose,crest-1.89],[nose+.24,crest-2.69],[nose+.95,crest-3.38],
      [nose+2.25,crest-3.91],[nose+3.83,crest-4.23],
      [x-join-1.04,y+.614],[x-join-.53,y+.309],[x-join+.55,y-.319],
      [x-join+1.06,y-.564],
      [x+.63,855.2],[rail-3,857.23],[rail-.44,857.6],[rail+.44,858.04],[rail+.8,858.84],section[0]);
    apron.push(section.map(([u,y])=>point(u,y,z)));

    const width=4.57+1.4*turn;
    const side=[[width-1.5,859.4],[width-.43,859.08],[width,858.24],
      [width-.08,857.4],[3.99+turn,856.42],[3.25+.65*turn,855.73],
      [2.78,854.46],[2.25,847.1],[2.09,845.87],
      [1.82,845.08],[1.36,844.62],[.87,844.39],[.37,844.34]];
    const at=sign=>([w,y])=>point(x+sign*w,y,z);
    const flank=[[width-1.5,859.4],[width-.25,859.24],[width+.33,858.88],
      [width+.68,858.29],[join+1.02,y+.774],[join+.78,y+.509],
      [join+.53,y+.332],[join-.55,y-.343],[join-.78,y-.509],
      [3.24+.65*turn,855.67],[2.95+.24*turn,855.20],...side.slice(6)];
    const row=[...flank.map(at(-1)),...side.toReversed().map(at(1))];
    blade.push([...row,row[0]]);
  }
  sweep(g,iron,apron,'Treble flange '+(a+1),true);
  // The T-shaped blade must turn around a point in the crown.
  // Triangulate the concave end inside its outline.
  part(g,rolledStock(blade,.0013,{height:.78,fan:false}),iron).name='Treble bar '+(a+1);
  if(!low)trebleReturn(g,iron);
}

// The high end of the crossbar stands over the sloping outer flange.
// Terminate the short rib in a flared heel, narrowing toward the raised
// bead on the rim. The note C8 and the last duplex lie inside the heel.
function trebleReturn(g,iron){
  // x, height of head, head centre, inner and outer limits of the foot
  const shape=[
    [484,839,688,683,695],[490,845,688,683,695],[495,853,688,683,695],
    [501,859,688,683,695],[509,864,688,683,695],[517,866,688,683,695],
    [525,867,688,683,695],[534,867,688,684.5,695.6],[541,867,688,686,696.4],
    [548,867,688,686.5,697.4],[552,866.8,688,686.9,698.2],
    [554,865.2,688.3,687.1,698.7],[555.6,862.8,688.7,687.25,699.1],
    [556.5,858.3,689.5,687.4,699.6],[557.6,853.4,690.6,687.65,700.1],
    [559,850.1,692.7,688.3,700.8],[561.6,847.3,695.2,689.6,701.4],
    [565,844.9,697.7,692.2,702],[569,843.2,698.5,694,703],[574,841.9,699.1,695.5,703]
  ];
  // Corner cutting preserves the order of stations along the tight bend.
  function ease(rows){
    const smooth=[rows[0]];
    for(let i=1;i<rows.length;i++)
      for(const t of [.25,.75])smooth.push(rows[i].map((v,k)=>T.MathUtils.lerp(rows[i-1][k],v,t)));
    return [...smooth,rows.at(-1)];
  }
  const foot=830.5;
  const section=[[-3.3,0],[-.6,0],[3.3,0],[4.5,.028],[5.1,.12],
    [5.2,.31],[5.2,.66],[5.4,.8],[5.9,.94],[5.84,.982],[5.4,.997],[4.8,1],[-4.8,1],[-5.4,.997],
    [-5.84,.982],[-5.9,.94],[-5.4,.8],[-5.2,.66],[-5.2,.31],[-5.1,.12],[-4.5,.028],[-3.3,0]];
  const profile=ease(section);
  const rows=ease(ease(shape)).map(([x,h,z,left,right])=>{
    const taper=1-.35*T.MathUtils.smoothstep(x,556,569);
    return profile.map(([w,t])=>{
      const rim=(left+right)/2+w*(right-left)/11.8;
      return point(x,h+t*(foot-h),T.MathUtils.lerp(z+w*taper,rim,t));
    });
  });
  sweep(g,iron,rows,'Treble return rib',true);
}
