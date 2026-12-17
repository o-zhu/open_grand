import { dampers } from './dampers.mjs';
import {tailVault} from './tail-casting.mjs';
import {repairCaps} from './triangulation.mjs';
import {castCoves} from './coves.mjs';
import { bars } from './bars.mjs';
import { castEdges,fieldHeight,plateLevel,webThickness,landingHeight } from './casting.mjs';
import {bridgeFeet} from './bridge-feet.mjs';
import {capo} from './scale.mjs';
import {tenorOutline} from './tenor-land.mjs';
import { duplex } from './duplex.mjs';
import { pinBeds, pinLevel, bedBlend, bedStep, lipHeight } from './pin-bed.mjs';
import { tensionField } from './strings.mjs';
import { rod, part } from './parts.mjs';
import {rimBores,bellBore,noseBores,plateLift} from './plate-bores.mjs';
import {glue,plateSeat} from './belly-datum.mjs';
import {wrestplank} from './wrestplank.mjs';
import {bolt,turned} from './plate-hardware.mjs';
import {rolledStock,stockGeometry} from './web.mjs';
import {bassWeb} from './bass-web.mjs';
import * as T from 'three';
import { mat } from '../materials.mjs';
const {PI}=Math;
export { plate };
export const apertures=[[.953,.353,.030],[1.075,.241,.033],[1.348,.101,.033],[1.555,.063,.037],
  [1.777,.03,.038],[2.05,-.002,.041],[2.243,-.026,.038],[2.421,-.096,.032]];
function plate(g,contour){
  const plate=mat('harp',0xd5a057);
  // Offset along the local inward normal. Scaling a copy of the case
  // about its centre loses the outer bead inside the returning treble rim.
  const line=contour(.211);
  const frame=line.map((p,i)=>{
    if(i===0||i===line.length-1)return new T.Vector2(.2592,p.y>0?.697:-.688);
    const u=p.clone().sub(line[i-1]).normalize(),v=line[i+1].clone().sub(p).normalize();
    const inward=new T.Vector2(-u.y-v.y,u.x+v.x).normalize();
    const margin=.0857+.0034*T.MathUtils.smoothstep(i,29,54);
    const a=p.clone().addScaledVector(inward,margin);
    // Continue the land below the top C and its tuning pins.
    a.y+=.0103*T.MathUtils.smoothstep(a.y,.613,.676);
    if(i<16){
      const t=T.MathUtils.smoothstep(i,7,16);
      a.lerp(new T.Vector2(1.12+(p.x-1.12)*.947,p.y*.893-.018),1-t);
    }
    return a;
  });
  // Iron casting, measured from an orthogonal top view. The long window
  // exposes the soundboard beneath the crossed strings. Rim, cutouts and
  // turned escutcheons are separate, so oblique views also see the reveals.
  // Open along the spine. The rod above this space terminates at
  // the tail. There is only a narrow wood fillet at board level.
  const sound=new T.Path();
  sound.moveTo(2.519,-.678);
  sound.bezierCurveTo(2.479,-.668,2.475,-.621,2.436,-.609);
  // Clear the triangle between the two bars below as well as above.
  // The front edge of the landing rolls away behind the bass rib.
  sound.bezierCurveTo(2.4,-.598,2.38,-.59,2.335,-.584);
  sound.bezierCurveTo(2.294,-.578,2.294,-.57,2.284,-.535);
  sound.bezierCurveTo(2.267,-.475,2.251,-.452,2.155,-.428);
  sound.bezierCurveTo(1.97,-.377,1.574,-.245,1.314,-.126);
  sound.bezierCurveTo(.962,.050,.864,.156,.735,.347);
  sound.bezierCurveTo(.695,.451,.64,.589,.629,.661);
  // Turn back immediately behind C8. Carrying the inner edge all
  // the way to the wrestplank would put a second unsupported plate
  // under the pin field and through the maple at the top of the bridge.
  sound.quadraticCurveTo(.626,.674,.628,.690);
  const broad=new T.Shape([...sound.getPoints(31).reverse(),...frame.slice(6,-1)]);
  const bridgeCut=new T.Path();
  bridgeCut.moveTo(2.429,-.36);
  bridgeCut.bezierCurveTo(2.321,-.192,2.029,-.105,1.802,-.080);
  bridgeCut.bezierCurveTo(1.713,-.076,1.659,-.147,1.855,-.197);
  bridgeCut.bezierCurveTo(2.19,-.255,2.285,-.313,2.345,-.421);
  bridgeCut.bezierCurveTo(2.375,-.447,2.461,-.422,2.429,-.36);
  // Clip the high-treble and bass recesses from the top surface.
  // The curved opening is seen edge-on alongside the bass bridge.
  // Tessellate the quick returns independently of the hidden bores.
  broad.holes.push(new T.Path(bridgeCut.getPoints(64)));
  for(const [x,z,r] of apertures){
    const circle=new T.Path();circle.absarc(x,z,r,0,2*PI,true);broad.holes.push(circle);
    // A rolled opening in the iron, flush with the field at its outer
    // edge. The inner reveal continues past the underside bevel.
    // Dress the narrow inner bead, leave a concave shadow just
    // outside it, then roll the broader annulus down tangent to the
    // field. Return under the hole to meet the back of the casting.
    const back=-1000*webThickness;
    const section=[[1.08,back+1.37],[-.64,back+.24],[-2.15,back+.46],[-3.01,back+.98],
      [-3.47,back+2.16],[-3.52,back+3.54],[-3.54,2.71],[-3.34,4.49],
      [-2.78,5.85],[-1.75,6.84],[-.43,7.21],[.97,7.03],[2.09,6.27],
      [2.82,5.58],[3.79,5.12],[4.83,5.04],[6.58,5.19],
      [9.33,5.61],[11.94,5.8],[14.77,5.39],[17.39,4.28],
      [21.67,2.06],[24.31,.94],[26.61,.377],[28.46,.112],
      [29.52,.037],[30.25,.012],[31.77,-.014],[32.39,-.049],[32.8,-.24]];
    // Close the underside within the wall of the plate. Keeping a
    // real reveal here also prevents a sightline through the rim of
    // the opening at shallow angles from below.
    const loop=[[19,-4.5],[30,-2.1],[32.4,-1.64],[33.1,-1.1],
      [33.16,-.69],[33.05,-.4],...section.reverse(),
      [2.6,back+2.93],[6.45,back+4.09],[19,-4.5]];
    const ring=turned(loop.map(([a,b])=>[r*1000+a,b]),96);
    part(g,ring,plate,x,fieldHeight,z).name='Rolled aperture';
  }
  // Lowest tenor strings dive beneath the raised tail of the frame.
  // The bottom opening is smaller so a landing remains for the six pins.
  const mouth=new T.Path();
  mouth.absellipse(2.395,-.5,.087,.063,0,2*PI,true);
  broad.holes.push(new T.Path(mouth.getPoints(52)));
  tailVault(g,plate);
  const fillet=.0021;
  const casting=new T.ExtrudeGeometry(broad,{depth:webThickness-2*fillet,
    curveSegments:16,bevelThickness:fillet,bevelSize:.0018,bevelSegments:4});
  repairCaps(casting).rotateX(PI/2);
  part(g,plateLevel(castEdges(casting)),plate,0,.783).name='Plate base';
  // Local flares on the back of the casting. One bears against the
  // tenor nose shoulder. The other reinforces the bell tie at the bolt.
  const landing=turned([[6.88,0],[11.6,0],[12.35,.19],[12.99,.76],
    [13.82,1.96],[15,2.78],[16.48,3.31],[19.74,3.74],[20.5,4.13],
    [20.5,4.62],[20.38,4.8],[17.9,4.8],[6.88,4.8],[6.88,0]]);
  for(const {x,z} of [bellBore,noseBores[1]])
    part(g,landing,plate,x,landingHeight,z).name='Plate bolt landing';
  // Low round pad near the first aperture, alongside the last
  // plain-wire bar. Only the external fastener and
  // seat are known. Keep the sounding panel below it intact.
  const pad=turned([[0,-.75],[19.42,-.75],[19.79,-.69],[19.85,-.55],
    [19.78,-.36],[19.66,-.076],[19.53,-.024],[19.41,-.012],
    [18.42,.011],[18.11,.027],[17.79,.069],[17.15,.193],[16.51,.36],[15,.96],[13.75,1.86],[12.82,2.93],[12.21,3.68],
    [11.58,4.07],[10.57,4.18],[8.08,4.18],[0,4.18]],48);
  part(g,pad,plate,.846,fieldHeight,.402).name='Treble bolt pad';
  bolt(g,.846,fieldHeight+.00418,.402,13,.84);
  perimeter(g,plate,frame);
  // Sections are keyed to the four ranges bounded by the frame bars.
  const stations=Array.from({length:63},(_,i)=>-.69+i*1.386/62);
  const bed=tenorOutline();
  for(const z of stations)if(z>.15)bed.push(new T.Vector2(Math.min(.53,capo(z))-.035,z));
  pinBeds(g,plate,[...bed,new T.Vector2(.2432,.703)]);
  wrestplank(g,plate);
  bars(g);
  frontCasting(g,plate);
  duplex(g);
  bridgeFeet(g);
  tensionField(g);
  castCoves(g,plate);
  dampers(g);
}

function frontCasting(g,m){
  bassWeb(g,m);

  // One rolled lip follows both pin beds. The front face continues
  // under the bass web, so neither end of the step is exposed.
  const ends=[-.7047,-.403,...bedStep,-.32,.703];
  const rowsAcross=[];
  for(let i=1;i<ends.length;i++){
    const a=ends[i-1],b=ends[i];
    const n=Math.ceil((b-a)/.039);
    for(let j=i===1?0:1;j<=n;j++){
      const z=a+j*(b-a)/n;
      const t=bedBlend(z);
      const h=T.MathUtils.lerp(lipHeight(true),lipHeight(false),t);
      const bed=T.MathUtils.lerp(pinLevel(true),pinLevel(false),t);
      const at=(x,y)=>new T.Vector3(.001*x,y,z);
      // Ease the shoulder to the level of the bed before the hidden
      // return. The buried vertical face must not tilt the last highlight.
      rowsAcross.push([at(258.99,bed-.00091),at(258.98,bed-.00052),at(258.8,bed-.00017),at(258.36,bed-.000042),at(257.89,bed-.000012),
        at(256.61,bed+.000012),at(255.98,bed+.000059),at(255.2,bed+.00029),at(253,bed+.0019),at(251.6,bed+.0045),at(251,h-.0038),at(250.7,h-.00186),
        at(249.91,h-.00072),at(248.7,h-.00014),at(247.1,h),
        at(245,h),at(243.6,h-.00024),at(242.3,h-.0011),at(241.45,h-.0026),
        at(241.12,h-.005),at(241.09,.8324),at(241.135,.8304),
        at(241.186,.82957),at(241.214,.82804),at(241.274,.82763),at(241.48,.82713),at(242.01,.8266),at(243.2,.8262),
        at(257.98,bed-.00157),at(258.61,bed-.00142),at(258.89,bed-.00124),at(258.99,bed-.00091)]);
    }
  }
  part(g,rolledStock(rowsAcross,.0018,{height:.28,fan:false}),m).name='Wrestplank return';
}

// The flange and its fourteen bolt lands are a single sweep. Each bolt
// is on a station of the existing perimeter. Resample only its immediate
// neighbourhood so the shoulder flows into the rail in both directions.
function boltStations(path){
  const out=[],dir=path.map((_,i)=>path[Math.min(path.length-1,i+1)].clone()
    .sub(path[Math.max(0,i-1)]).normalize());
  for(let i=0;i<path.length;i++){
    const p=path[i],q=path[i+1];
    out.push(p);
    if(!q)break;
    const length=p.distanceTo(q),mid=p.clone().lerp(q,.5);
    const close=rimBores.some(c=>Math.hypot(c.x-mid.x,c.z-mid.y)<length*.5+.029);
    if(!close)continue;
    const n=Math.ceil(length/.00136);
    const arc=new T.CubicBezierCurve(p,p.clone().addScaledVector(dir[i],length/3),
      q.clone().addScaledVector(dir[i+1],-length/3),q);
    for(let j=1;j<n;j++)out.push(arc.getPoint(j/n));
  }
  return out;
}

function perimeter(g,m,frame){
  const rim=frame.slice(6,-1);
  const tr=boltStations([...rim,...[.757,.716,.68,.655,.636,.618,.604,.581,.564,.546,.523,.492,.463,.412,.382,.34,.307,.259]
    .map(x=>new T.Vector2(x,.695+.004*T.MathUtils.smoothstep(x,.51,.57)*(1-T.MathUtils.smoothstep(x,.66,.72))))]);
  const bossTop=.854;
  const strips=tr.map((p,i)=>{
    const a=tr[Math.max(i-1,0)],b=tr[Math.min(i+1,tr.length-1)];
    const inward=new T.Vector2(a.y-b.y,b.x-a.x).normalize();
    const end=1-T.MathUtils.smoothstep(p.x,.53,.67);
    const bed=T.MathUtils.lerp(fieldHeight,.8367,end);
    const h=.8507-.007*end;
    // Neck the flange around the treble bridge cap and the outer
    // hitches. Both must remain visible below the top of the flange.
    const trim=T.MathUtils.smoothstep(p.x,.495,.552)*(1-T.MathUtils.smoothstep(p.x,.707,.76));
    const base=T.MathUtils.lerp(bed,pinLevel(false),end);
    // The sides widen in plan beneath each washer. The top falls on
    // concentric contours, leaving a flat bearing under the hardware.
    const dist=q=>Math.min(...rimBores.map(c=>Math.hypot(q.x-c.x,q.y-c.z)));
    const t=dist(p),widen=Math.max(0,1-(t/.026)**2)**4;
    const at=(d,y,width=d,lift=0)=>{
      const w=T.MathUtils.lerp(d,width,widen)*(d>0?1-.48*trim:1-.29*trim);
      const q=p.clone().addScaledVector(inward,w*.001);
      if(lift&&t<.026)y+=(bossTop-h)*lift*(1-T.MathUtils.smoothstep(dist(q),.01338,.0235));
      return new T.Vector3(q.x,y,q.y);
    };
    return [at(-9,bed-.015+.004*end,-14.6),at(-11,bed-.013+.004*end,-16.31),
      at(-11.5,h-.006,-16.94),at(-11.2,h-.003,-16.18,.47),
      at(-10.3,h-.00122,-15.28,.72),at(-8.86,h-.00034,-13.72,.95),at(-7.16,h,-11.82,1),
      ...Array.from({length:11},(_,j)=>at((j-5)*1.08,h,(j-5)*1.98,1)),at(6.65,h,11.82,1),
      at(8.97,h-.00019,13.64,.97),at(10.41,h-.00097,15.12,.83),at(11.52,h-.00246,16.33,.52),
      at(12.07,h-.0046,16.97),at(12.81,base+.006,17.16),at(13.97,base+.00312,17.54),
      at(16.2,base+.00089,18.68),at(17.61,base+.000274,19.45),at(18.57,base+.000061,20.1),
      at(19.2,base+.000012,20.42),at(21.11,base-.000012,21.98),at(21.74,base-.000045,22.61),
      at(22.26,base-.000165,23.05),at(22.64,base-.00045,23.41),
      at(22.87,base-.00089,23.76),at(22.96,base-.00157,23.88),
      at(22.79,bed-.011+.004*end),at(22.55,bed-.01161+.004*end),at(22,bed-.012+.004*end),at(-9,bed-.015+.004*end,-14.6)];
  });
  // A short rounded end just past the last bolt on the straight side.
  // Draw its lower edge inside the flange so it cannot leave a spur.
  const end=new T.Vector3(rim[0].x,.832,rim[0].y);
  const ahead=new T.Vector3(rim[1].x-end.x,0,rim[1].y-end.z).normalize();
  const heel=strips[0];
  for(const t of [.23,.46,.68,.85,1]){
    const angle=.5*Math.PI*t;
    strips.unshift(heel.map(p=>{
      const v=p.clone().sub(end),u=1-Math.cos(angle);
      v.x*=1-.54*u;v.z*=1-.54*u;v.y*=1-.36*u;
      return v.add(end).addScaledVector(ahead,-.007*Math.sin(angle));
    }));
  }
  // The opposite end is the exposed return at the treble keyblock.
  // Run its moulding onto a small flat above the wrestplank lip.
  const front=strips.pop();
  for(let i=0;i<=6;i++){
    const angle=i*Math.PI/12,u=1-Math.cos(angle);
    strips.push(front.map(p=>new T.Vector3(
      p.x+.0024*(1-Math.sin(angle)),
      T.MathUtils.lerp(p.y,.82965,.215*u),T.MathUtils.lerp(p.z,.688,.124*u))));
  }
  part(g,stockGeometry(strips,false),m).name='Rolled plate flange';
  const wood=glue-plateLift,seat=plateSeat-plateLift;
  const neck=1000*(bossTop-seat)-28;
  // Continue the support into the full width of the land.
  const post=turned([[0,0],[10.4,0],[11.05,.24],[11.58,.89],[11.96,1.93],
    [12.8,3.21],[14.02,4.55],[15.65,6.04],[15.95,6.94],[16,8.21],
    [16,neck-.54],[16.045,neck+.12],[16.18,neck+.65],[16.25,neck+.94],
    [16.29,neck+1.26],[15.8,neck+1.44],[0,neck+1.44]]);
  for(const [i,{x,z}] of rimBores.entries()){
    // A projecting seat rests on a hardwood dowel through a clearance
    // hole in the soundboard. The vibrating panel stays clear.
    const peg=rod(g,mat('spruce',0xd0a46b),[x,wood-.013,z],[x,seat,z],.0104,.0104,20);
    peg.userData.train='base';peg.name='Plate dowel';
    part(g,post,m,x,seat,z).name='Plate support';
    bolt(g,x,bossTop,z,i*27);
  }
}
