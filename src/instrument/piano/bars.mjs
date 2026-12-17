// Centre-lines are in metres relative to the scale. Use one section
// through the forks and the short returns above the tuning plank.
import {part,rod} from './parts.mjs';
import * as T from 'three';
import {mat} from '../materials.mjs';
import {capo,course} from './scale.mjs';
import {bolt,turned,boltShoulder} from './plate-hardware.mjs';
import {pinLevel,lipHeight} from './pin-bed.mjs';
import {noseBores,braceTop,plateLift} from './plate-bores.mjs';
import {diagonalSeat} from './diagonal-seat.mjs';
import {fieldHeight,landingHeight} from './casting.mjs';
import {sweep,rib,junction} from './web.mjs';
import {tailEye} from './tail-casting.mjs';
import {webBolts} from './bass-web.mjs';

const gold=mat('harp',0xd5a057);
const pivot=[capo(-.339),-.339];
const {smoothstep}=T.MathUtils;
const lip=z=>.897+.018*(1-smoothstep(z,-.329,-.16));
const base=z=>.852+.033*(1-smoothstep(z,-.351,-.313))+.0037*smoothstep(z,.09,.14);
const step=z=>[capo(z),z,lip(z),base(z),.00954];

// The diagonal is seated above the transverse strut on a turned pivot.
// The other end shares a landing with the upright bolt in the treble bell.
function diagonal(g){
  const [x,z]=pivot;
  const pedestal=turned([[0,-1.24],[14.92,-1.24],[15.1,-.62],[15.07,-.31],
    [14.99,-.102],[14.87,-.021],[14.52,.014],[14.19,.072],[13.45,.33],[12.72,.87],
    [12.09,1.61],[11.64,2.7],[11.45,4.21],[11.29,5.04],[10.86,5.68],
    [10.21,6.037],[9.4,6.145],[8.52,6.16],[0,6.16]],64);
  part(g,pedestal,gold,x,.915,z).name='Pivot shoulder';
  diagonalSeat(g,gold,x,z);
}

// Six bolt stations across the front. The boss is a continuation of
// the web. Its flared foot beds into the field at the local elevation.
function mount(g,x,z,field,top,angle,scale=1){
  const d=(top-field)*1000;
  const flange=turned([[0,-d-1.1],[20.7,-d-1.1],[21,-d-.73],[20.87,-d-.42],
    [20.43,-d-.082],[20.07,-d-.027],[19.9,-d-.012],[18.93,-d+.012],
    [18.54,-d+.037],[18.07,-d+.124],[17.29,-d+.45],
    [15.82,-d+1.62],[15.03,-d+3.4],[14.49,-d+6],[14.08,-4],
    [13.97,-2.3],[13.58,-.93],[12.65,-.22],[11.45,0],[0,0]],48);
  // Dress the outer flare into the front return, without leaving a
  // saucer hanging over the exposed end grain of the wrestplank.
  if(x<.3){
    const {position:p,normal:n}=flange.attributes;
    // Ease the flare towards each edge instead of truncating a
    // whole row of samples into coincident corners.
    const tuck=(v,d)=>{
      if(v<=.011||d>.022)return v;
      const a=v-.011,b=d-.011;
      return .011+a/(1+(a/b)**4)**.25;
    };
    // Carry the normal through the same warp. The local stretch
    // of the tucked axis is (1+(a/b)^4)^(-5/4).
    const inverse=(v,d)=>v<=.011||d>.022?1:(1+((v-.011)/(d-.011))**4)**1.25;
    const front=(x-.242)/scale,bass=(z+.703)/scale,treble=(.702-z)/scale;
    const normal=new T.Vector3();
    for(let i=0;i<p.count;i++){
      const u=p.getX(i),v=p.getZ(i);
      normal.fromBufferAttribute(n,i);
      normal.x*=inverse(-u,front);
      normal.z*=inverse(-v,bass)*inverse(v,treble);
      n.setXYZ(i,...normal.normalize());
      p.setX(i,-tuck(-u,front));
      p.setZ(i,tuck(-tuck(-v,bass),treble));
    }
  }
  const seat=part(g,flange,gold,x,top,z);
  seat.scale.set(scale,1,scale);
  seat.name='Web boss';
  bolt(g,x,top,z,angle,scale);
}

// The nose bolts below the web bosses are carried on two different
// braces. A wide shoulder meets the iron under the crossing and under
// the hitch plate respectively. The board is free around each shank.
function noseBolt(g,bore,bearing,top){
  const {x,z}=bore,base=braceTop-plateLift;
  const steel=mat('iron',0x5a5048),socket=mat('silver',0xa18e74);
  const foot=turned([[6.5,0],[12.63,0],[13,.38],[13,1.46],[12.7,1.93],
    [10.14,2.17],[9.52,2.46],[9.26,3.62],[8.95,4.16],[6.5,4.16],[6.5,0]]);
  const stud=rod(g,steel,[x,base-.04,z],[x,top-.005,z],.0068,.0068,24);
  const seat=part(g,foot,socket,x,base,z);
  const shoulder=boltShoulder(g,x,bearing,z);
  // The tenor land lies much closer to the board. Use a shallower
  // collar under that bearing, clear of the soundboard and bore lip.
  if(bore===noseBores[1])shoulder.scale.y=.65;
  stud.name='Nose bolt';
  seat.name='Nose bolt seat';
  shoulder.name='Nose bolt shoulder';
  for(const o of [stud,seat,shoulder])o.userData.train='base';
}

export function bars(g){
  const beam=(name,rows,start,end)=>rib(g,gold,name,rows,start,end);
  const join=(name,x,z,h,b,rays)=>junction(g,gold,x,z,h,b,rays,name);
  const transverse=(name,z,rays)=>join(name,capo(z),z,lip(z),base(z),rays);
  const fore=[-1,0,.00655,.021],aft=[1,0,.00815,.025];
  const left=(slope,cut=.023)=>[-slope,-1,.00954,cut];
  const right=(slope,cut=.023)=>[slope,1,.00954,cut];
  const [lo,spine,lEnd]=transverse('Bass corner',-.699,[fore,[1,.16,.0091,.027],right(.022)]);
  const [lBass,rBass,root]=junction(g,gold,capo(-.35),-.35,lip(-.35),base(-.35),[
    left(.156),right(.165,.037),[1,-.028,.013,.0245]
  ],'Bass cross',0,pivot);
  const loCourse=course(34),hiCourse=course(35);
  const toeZ=(loCourse.z+hiCourse.z)/2;
  const [lToe,rToe,toe]=transverse('Tenor return',toeZ,[left(.139,.018),right(.139,.018),[-1,0,.0061,.017]]);
  const [lMid,rMid,mid,treble]=transverse('First capo',.14,[left(.035),right(.035),fore,aft]);
  const [lTop,rTop,top,high]=transverse('Second capo',.416,[left(-.019),right(-.019),fore,[1,.111,.00795,.024]]);
  const [hi,rEnd]=transverse('Treble corner',.688,[fore,left(0)]);
  const run=(a,b,steps)=>beam('Transverse',steps.map(step),a,b);
  run(lEnd,lBass,[-.614,-.553,-.507,-.454,-.403]);
  run(rBass,lToe,[-.288,-.269,-.231,-.185,-.154]);
  run(rToe,lMid,[-.07,-.032,.027,.085,.106]);
  run(rMid,lTop,[.218,.263,.319,.375]);
  run(rTop,rEnd,[.47,.531,.607,.643]);

  // The small branch seen head-on between G3 and G♯3 turns down
  // through the fan. Land the narrow foot on the agraffe ledge just
  // aft of the guides, clear of the six strings and of the cloth.
  const origin=hiCourse.x;
  const at=x=>[loCourse,hiCourse].reduce((sum,c)=>
    sum+c.z+(x-c.x)*(c.end[2]-c.z)/(c.end[0]-c.x),0)*.5;
  // Rounded head projects toward the tuning pins over the scarlet
  // cloth. Below the guide crowns only the small shouldered foot is
  // left, narrow enough to pass between the two three-wire courses.
  const returnRows=[
    [-47.6,862.9,856.8,.61],[-47.24,864.4,854.1,2.32],
    [-46,865.9,851.6,4.25],[-44,866.6,850.2,5.62],[-41,867,849.5,6.09],
    [-37,867.6,849.3,5.81],[-29,868.8,849.3,5.12],[-14,872,849.3,4.89],
    [-3,875,849.1,4.87],[1,876.4,848.7,4.9],[2.8,877.05,848,4.92],
    [3.4,877.28,845,4.93],[3.86,877.46,841.5,4.94],[4.26,877.62,836,4.95],
    [4.92,877.9,831.6,4.96],[6.2,878.5,831,4.98],
    [8.3,879.86,831,5.05],[10.5,881.8,831,5.1],[12.1,883.55,832,5.15],
    [13.2,884.93,839,5.18],[14.3,886.37,846,5.21],[17.1,890.05,850,5.35],
    [19.25,892.73,851.48,5.61],[21,894.52,852,5.88],
    [23.15,896.17,852,6.04],[24.4,896.8,852,6.09]];
  // The branch levels off along the last 4 mm of the junction.
  const end=(toe.guide[0]-origin)*1000;
  rib(g,gold,'Tenor return',returnRows.map(([d,h,b,w])=>{
    const x=origin+.001*d;
    const z=T.MathUtils.lerp(at(x),toe.guide[1],smoothstep(d,10.5,end));
    return [x,z,.001*h,.001*b,.001*w];
  }),null,toe,(edge,[x,z])=>{
    const stem=smoothstep(x,origin-.002,origin+.0032)*(1-smoothstep(x,origin+.014,origin+.019));
    const mix=smoothstep(x,origin-.009,origin-.004)*(1-smoothstep(x,origin+.019,origin+.024));
    // Follow the waist in horizontal bands. An interpolation based
    // only on the drop of the arch would twist its steep flanks.
    const top=edge[5];
    for(let j=6;j<=8;j++){
      const p=edge[j],y=.864-(j-6)*.00525;
      if(p.y<y&&mix>0)p.lerp(top,mix*(y-p.y)/(top.y-p.y));
    }
    for(const v of edge)v.z=z+(v.z-z)*(1-.535*stem*(1-smoothstep(v.y,.8525,.865)));
  });

  for(const [z,port,angle] of [[-.699,lo,11],[.14,mid,37],[.416,top,9],[.688,hi,24]]){
    const high=z<0,bed=pinLevel(high),front=lipHeight(high);
    const x=capo(z),h=lip(z);
    const dst=z===.416?.414:z;
    const centre=high?-.687:z;
    const rail=high?[
      [.254,centre,front-.0006,bed-.005,.009],[.275,-.697,front,bed-.005,.0072],
      [.333,-.6994,front+.001,bed-.004,.0062],[.362,-.699,front+.006,bed-.004,.0061],
      [.385,-.699,.878,bed-.004,.0061],[.401,-.699,.901,bed-.004,.0062],
      [.412,-.699,.911,bed-.002,.0063],[.422,-.699,.914,.858,.0064]
    ]:[[.254,centre,front-.0006,bed-.006,.009],[.275,z,front,bed-.006,.0072],
      [.341,z,front+.00092,bed-.005,.0062],[x-.105,dst,front+.0053,bed-.005,.0061],
      [x-.076,dst,h-.021,bed-.005,.006],[x-.049,z,h-.003,bed+.011,.0063]];
    beam('Short',rail,null,port);
    mount(g,.257,centre,bed,front+.0012,angle,Math.abs(z)>.65?.94:1);
  }
  for(const [x,z,top,angle,size] of webBolts)
    mount(g,x,z,pinLevel(z<-.38),top,angle,size);

  // The two oblique webs leave the bass bridge as a single fork, and
  // the spine and bass bar cross again just ahead of the tail vault.
  const [fork,low,tenor]=join('Bass fork',.593,-.353,.942,.907,[
    [-1,.028,.013,.018],[1,-.112,.00875,.073],[1,.237,.00875,.073]
  ]);
  const [spineSeat,tenorSeat]=noseBores;
  const [bassIn,bassOut,spineIn,spineOut]=junction(g,gold,spineSeat.x,spineSeat.z,.922,.877,[
    [-1,.119,.009,.102],[1,-.169,.0091,.099],
    [-1,-.124,.009,.102],[1,.106,.009,.099]
  ],'Spine crossing',.01765);
  beam('Bass neck',[[.526,-.351,.9176,.887,.0128],[.543,-.3515,.928,.896,.0126],[.56,-.352,.9394,.9046,.0129]],root,fork);
  beam('Bass',[[.732,-.369,.945,.909,.0086],[.887,-.387,.943,.905,.00848],
    [1.609,-.472,.929,.884,.0085]],low,bassIn);
  beam('Bass',[[2.172,-.552,.905,.862,.0092],[2.419,-.611,.894,.856,.0087],
    [2.473,-.635,.891,.839,.0092],[2.5,-.646,.888,.826,.0096],
    [2.521,-.655,.878,.824,.0106],[2.541,-.664,.856,.823,.011],
    [2.556,-.6675,.842,.822,.0109]],bassOut);
  beam('Spine',[[.558,-.674,.913,.883,.009],[.627,-.663,.914,.881,.0086],
    [.688,-.652,.916,.88,.0086],[1.06,-.595,.924,.879,.0085],[1.589,-.527,.924,.877,.0086]],spine,spineIn);
  beam('Spine',[[2.1,-.469,.917,.876,.009],[2.195,-.458,.911,.869,.009],
    [2.36,-.439,.903,.866,.009],[2.483,-.425,.898,.864,.009],
    [2.531,-.417,.895,.852,.0095],[2.588,-.388,.885,.826,.0106],
    [2.607,-.376,.874,.823,.011],[2.622,-.366,.852,.822,.0112],
    [2.636,-.357,.843,.822,.0083]],spineOut);
  beam('Tenor',[[.752,-.315,.936,.891,.0087],[.878,-.283,.932,.878,.00855],
    [1.214,-.19,.923,.865,.0085],[1.531,-.106,.916,.856,.0085],
    [1.631,-.081,.91,.845,.009],[1.703,-.061,.874,.826,.0092],
    [1.788,-.038,.842,.823,.0094],[1.876,.012,.838,.817,.0065],
    [1.96,.08,.838,.817,.0065],[2.001,.115,.844,.82,.008]],tenor);
  beam('Treble',[[.62,.14,.91,.878,.0081],[.719,.14,.916,.866,.0082],
    [.858,.14,.917,.865,.0081],[.958,.142,.913,.855,.0082],
    [1.008,.148,.889,.851,.0087],[1.055,.1525,.867,.826,.0091],
    [1.118,.155,.85,.825,.0087],[1.235,.172,.847,.823,.0076],[1.348,.218,.846,.823,.008]],treble);
  beam('High',[[.615,.4238,.912,.877,.0079],[.692,.4235,.915,.861,.0077],
    [.77,.421,.901,.856,.0079],[.812,.421,.874,.852,.008],[.855,.424,.855,.827,.007],[.892,.435,.851,.827,.008],
    [.973,.49,.852,.824,.008],[.994,.498,.843,.822,.0073]],high);
  diagonal(g);
  tailEye(g,gold,spineSeat.x,spineSeat.z);
  noseBolt(g,spineSeat,.877,.927);
  mount(g,tenorSeat.x,tenorSeat.z,fieldHeight,.846,42);
  noseBolt(g,tenorSeat,landingHeight,.846);
}
