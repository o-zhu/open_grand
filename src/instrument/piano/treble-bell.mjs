// Treble support, US 314740, figs. 2–4. The mouth sits
// against the inside of the curved rim. Only the tongue passes below it.
// The board has a clearance hole for the vertical bolt.
import * as T from 'three';
import {part,rod,group} from './parts.mjs';
import {mat} from '../materials.mjs';
import {offsetRim} from './case-plan.mjs';
import {bellBore} from './plate-bores.mjs';
import {glue} from './board-plan.mjs';
import {turned,flushScrew,sinkRadius} from './plate-hardware.mjs';

const {sin,cos,PI}=Math;
const cast=mat('harp',0xd4a04f),nickel=mat('tuning',0xc6baa6),shade=mat('iron',0x514438);
const angle=.972,heel=.652,radius=.0625,arc=2*PI*16/80;
const centre=heel+radius*cos(arc);

// The straight cut of an ordinary lathe would leave daylight at
// the edges of this flange. Interpolate the actual inner rim in the
// bell's frame, X running outward and Z along the rim at the heel.
function bedding(){
  const points=offsetRim(.111).map(p=>{
    const x=p.x-bellBore.x,z=p.y-bellBore.z;
    return [x*cos(angle)+z*sin(angle),z*cos(angle)-x*sin(angle)];
  }).filter(([x,z])=>x>.14&&x<.24&&Math.abs(z)<.092);
  return z=>{
    const i=points.findIndex(p=>p[1]>=z);
    if(i<1)throw Error('Treble bell outside the rim');
    const [a,b]=points[i-1],[x,y]=points[i];
    return T.MathUtils.lerp(a,x,(z-b)/(y-b));
  };
}

function casting(bell,wall){
  // Hollow behind the solid apex, then a rolled transition to the
  // annular face. The bottom 32 intervals also start the tongue.
  const profile=[[0,-24],[9,-23.95],[13,-23.5],[16.5,-21.8],[19,-19.1],
    [20.4,-15.7],[20.9,-11.8],[21.6,-3],[23.1,7],[25.2,17],
    [31.3,45],[38,76],[44,104],[49,127],[52.4,142],[54.2,148],
    [56,152.3],[58.6,155.5],[60.8,158.8],[62,162],[62.5,166],
    [62.5,188],[45,188],[44,187],[43.6,183],[42.4,167],[41,156],
    [39,144],[35,124],[30,100],[24,71],[18,42],[15,30],
    [13,25],[11,22.8],[8,21.6],[0,21]];
  const shell=turned(profile,80);
  shell.rotateZ(-PI/2);
  const p=shell.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i);
    // The outside tangent continues into the tongue at the lower
    // arc. The rear bearing plane must not steer its highlight.
    if(x>.18799&&p.getY(i)<heel-centre+.000001&&Math.hypot(p.getY(i),p.getZ(i))>.0624)
      shell.attributes.normal.setXYZ(i,0,p.getY(i)/radius,p.getZ(i)/radius);
    if(x>.14)p.setX(i,x+(wall(p.getZ(i))-.188)*T.MathUtils.smoothstep(x,.14,.188));
  }
  part(bell,shell,cast,0,centre).name='Bell casting';
  // Hexagonal shoulders on the inside face. Their flared seats merge
  // into the annulus, and their shanks end inside the laminated rim.
  for(const s of [-1,1]){
    const z=s*.064,y=centre+.010,at=x=>[x,y,z];
    const lug=turned([[0,-43],[13.6,-43],[14,-32],[14,-12],[13.8,-6],
      [13.1,-2.4],[12,-.8],[10.8,0],[0,0]]);
    const q=lug.attributes.position;
    for(let i=0;i<q.count;i++){
      if(q.getY(i)<-.042)q.setY(i,.147-wall(z+q.getZ(i)));
    }
    const mount=part(bell,lug,cast,.147,y,z);
    mount.rotation.z=PI/2;
    mount.name='Bell lug';
    rod(bell,shade,at(.1471),at(.1453),.0104,.0104,24).name='Bell side washer';
    rod(bell,nickel,at(.1454),at(.138),.0099,.0099,6).name='Bell rim bolt';
    rod(bell,nickel,at(.1381),at(.1368),.0099,.0084,6).name='Bell rim bolt';
    rod(bell,shade,at(.147),at(.207),.0053,.0053,12).name='Bell side stud';
  }
}

// Sweep the bottom of the annulus up and under the wood. A single
// curved surface carries three recessed slotted heads. Each opening is
// cut in the local tangent plane, with a small turned lip around it.
function tongue(bell,wall){
  const cols=28,rows=32;
  function surface(i,j){
    const u=i*PI/(2*cols),v=2*j/rows-1;
    const z=radius*sin(v*arc)*(1-.23*sin(u)**2);
    const y=heel-radius*(cos(v*arc)-cos(arc))*cos(u);
    const x=wall(z)+(.060-.018*v*v)*sin(u);
    return new T.Vector3(x,y,z);
  }
  const data=[],faces=[];
  const add=p=>{data.push(...p);return data.length/3-1};
  const quad=(a,b,c,d)=>faces.push(a,b,c,a,c,d);
  const deck=[];
  const centres=[[5,16],[13,10],[13,22]];
  const grid=Array.from({length:cols+1},()=>[]);
  const idx=(i,j)=>grid[i][j];
  const cut=(i,j)=>centres.some(([x,z])=>Math.abs(i-x)<4&&Math.abs(j-z)<4);
  for(let i=0;i<=cols;i++){
    for(let j=0;j<=rows;j++){
      if(cut(i,j))continue;
      const k=grid[i][j]=add(surface(i,j));
      if(i>0&&j>0&&!cut(i-.5,j-.5))
        quad(idx(i-1,j-1),idx(i,j-1),k,idx(i-1,j));
    }
  }
  for(const [i,j] of centres){
    const p=surface(i,j);
    const x=surface(i+.01,j).sub(surface(i-.01,j)).normalize();
    const z=surface(i,j+.01).sub(surface(i,j-.01));
    const normal=x.clone().cross(z).normalize();
    const ring=[];
    for(let n=-4;n<4;n++)ring.push([i+n,j-4]);
    for(let n=-4;n<4;n++)ring.push([i+4,j+n]);
    for(let n=4;n>-4;n--)ring.push([i+n,j+4]);
    for(let n=4;n>-4;n--)ring.push([i-4,j+n]);
    const outward=ring.map(([a,b])=>{
      const v=surface(a,b).sub(p);
      return v.addScaledVector(normal,-normal.dot(v)).normalize();
    });
    let outer=ring.map(([a,b])=>idx(a,b));
    for(const [r,y] of [[sinkRadius,0],[.00824,-.00011],[.008025,-.000491]]){
      const inner=outward.map(d=>add(p.clone().addScaledVector(d,r).addScaledVector(normal,y)));
      for(let k=0;k<ring.length;k++){
        const next=(k+1)%ring.length;
        quad(outer[k],outer[next],inner[next],inner[k]);
      }
      outer=inner;
    }
    const support=group(bell,...p);
    support.name='Bell screw seat';
    support.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),normal);
    flushScrew(support,0,0,0,j===16?57:j===10?130:32);
    const [socket,head]=support.children;
    socket.name='Bell screw socket';
    head.name='Bell rim screw';
    // Stop each hidden shank inside the wood, short of the other
    // two bores. The two outer screws enter on shallower angles.
    const length=j===16?.055:.0455;
    rod(support,shade,[0,-.00185,0],[0,-length,0],.0039,.0039,16).name='Bell mounting screw shank';
  }
  // Close the heel on the bearing plane and its rear joint, with
  // separate normals for the sawn contact surface and cast belly.
  const back=[];
  for(let j=0;j<=rows;j++){
    const p=surface(0,j),q=p.clone().setY(heel);
    const a=add(p),b=j&&j<rows?add(q):a;
    back.push([a,b]);
    if(j&&a!==b)faces.push(back[j-1][0],a,b);
    if(j>1)faces.push(back[j-1][0],b,back[j-1][1]);
    if(j<rows)deck.push(q);
  }
  for(let i=0;i<cols;i++)deck.push(surface(i,rows));
  for(let j=rows;j>0;j--)deck.push(surface(cols,j));
  for(let i=cols;i>0;i--)deck.push(surface(i,0));
  const mid=add(new T.Vector3(wall(0)+.023,heel,0));
  const edge=deck.map(add);
  for(let i=0;i<edge.length;i++)faces.push(mid,edge[i],edge[(i+1)%edge.length]);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(data,3));
  geo.setIndex(faces);geo.computeVertexNormals();
  for(let j=0;j<=rows;j++){
    const v=arc*(2*j/rows-1);
    geo.attributes.normal.setXYZ(idx(0,j),0,-cos(v),sin(v));
  }
  part(bell,geo,cast).name='Bell shoe';
}

function stud(bell){
  const at=y=>[0,y,0];
  const socket=turned([[0,0],[14.8,0],[16.4,.31],[17.7,1.3],
    [18.5,3.4],[18.8,6.7],[19.9,10],[20.6,12.3],[20.6,17.5],[0,18]]);
  part(bell,socket,cast,0,.645).name='Bell socket';
  rod(bell,shade,at(.622),at(.871),.0068,.0068,24).name='Bell bolt';
  // The bolt ties the plate to the nut under the bell. Unlike a
  // nose stud it runs straight through the plate, without a shoulder.
  // The lower lip is integral to the short sleeve on the shank. Leave
  // air above the lip and around the tube as it crosses the spruce.
  const sleeve=turned([[6.62,0],[8.2,0],[8.85,.18],[9.23,.53],[9.5,1.23],
    [11.81,1.27],[12.42,1.53],[12.6,2],[12.6,2.34],[12.38,2.47],
    [8.86,2.47],[8.62,2.68],[8.62,14.15],[8.28,14.48],[6.62,14.48],[6.62,0]]);
  part(bell,sleeve,shade,0,glue-.00327).name='Bell sleeve';
  rod(bell,shade,at(.645),at(.6434),.0149,.0149,28).name='Bell washer';
  for(const [a,b,r,R] of [[.6434,.6418,.0118,.0138],[.6418,.633,.0138,.0138],[.633,.6314,.0138,.0118]])
    rod(bell,nickel,at(a),at(b),r,R,6).name='Bell nut';
  // Continuous helical crest on the exposed thread below the lock nut.
  const points=Array.from({length:145},(_,i)=>{
    const a=i*PI/12;
    return new T.Vector3(.00689*cos(a),.6226+.0098*i/144,.00689*sin(a));
  });
  const thread=new T.TubeGeometry(new T.CatmullRomCurve3(points),144,.00052,5,false);
  part(bell,thread,shade).name='Bell thread';
}

export function trebleBell(timber){
  const bell=group(timber,bellBore.x,0,bellBore.z);
  bell.name='Treble bell';bell.userData.assembly='Foundation/Treble bell';
  bell.rotation.y=-angle;
  const wall=bedding();
  casting(bell,wall);
  tongue(bell,wall);
  stud(bell);
}
