// Spruce keysticks and the removable frame. Dimensions are in mm except
// at the piano and solver interfaces (world metres). The visible lip,
// balance and damper end all rotate as one piece, around the same pin.
import * as T from 'three';
import {capstan} from '../action/linkage.mjs';
import {tailShift} from './piano/trap-motion.mjs';
import {keyMotion,register,balanceHeight,keyLevel,naturalBase,sharpGuide,frontRailTop} from './register.mjs';
import {frontRadius,balanceRadius,balancePocket,keyButton,bushing,archedBearing} from './key-bushings.mjs';
import {hangerZ} from './hammer-frame.mjs';
import {assembly,part,finish,block,pin,spindle,fastener,lime,
  brass,bronze,cloth,maple,nickel} from './hardware.mjs';
export const frontGlides=[-595,-330,4,323,595];
const height=balanceHeight*1000;
const mix=T.MathUtils.lerp;
const pale=[0xf8e1c1,0xf4daba,0xf6e2be,0xf9dfb9,0xf3dbbc].map(v=>finish(v,39));
const paper=finish(0xece0c9),baize=finish(0x128543,28,.94),ivory=finish(0xf5e9cf,28,.93);
const red=finish(0xc3172c,28,.91),lead=finish(0x827f7d,0,.5,.49);
export function keyPlan(keys,frames=keys.map((_,i)=>register(i))){
  const starts=keys.map(([,z,sharp],i)=>{
    if(sharp)return z*1000;
    const lo=keys[i-1]?.[2]?keys[i-1][1]+.006:z-.0113;
    const hi=keys[i+1]?.[2]?keys[i+1][1]-.006:z+.0113;
    return (lo+hi)*500;
  });
  return keys.map(([midi,frontZ,sharp],i)=>{
    const {impact,stackY}=frames[i],{pivot,angle}=keyMotion(i);
    const start=starts[i],z=impact.z*1000,x=impact.x*1000,y=stackY*1000;
    const pitch=Math.min((starts[i+1]??1000)-start,start-(starts[i-1]??-1000));
    const run=u=>T.MathUtils.clamp((u-205)/190,0,1);
    const centre=u=>mix(start,z,run(u));
    const balance=1000*pivot;
    return {midi,sharp,start,x,y,z,balance,pitch,centre,angle,...keyLevel(i,frontZ)};
  });
}

// Chamfered stock. The vertical sides follow the common fan so adjacent
// jogs never cross. At the rear, the capstan threads into the high land,
// the check is set through the low land and the tail rests on the cloth.
function stick(g,p){
  const {midi,x,y,z,balance,sharp,centre,pitch,rise,shim}=p;
  const damped=midi<=91,dx=tailShift(z),front=sharp?198.78:201.25;
  const cap=x-462+capstan[0],seat=y-146,shoe=Math.max(y-169,713);
  const blank=[
    [front,724,744.8],[205,723.6,745],[231,722,743.5],
    [balance-16,height+1,737],[balance-6,height,737],[balance+6,height,737],[balance+16,height-.6,737],
    [395,711.8,mix(737,seat,.51)],[cap-14,709,seat],[cap+13,707,seat],
    [x-58,703,seat-6],[Math.min(575,x-21),699,shoe+1.4],[x+5,699,shoe],
    ...(damped?[[628+dx,699,708.2],[657+dx,699,708.2]]:[[611,699,708.2]])
  ];
  // Taper the extra stock from the covering to the shimmed button.
  // The shift ends before the capstan seat and the backcheck.
  const lift=u=>{
    if(u<balance-16)return mix(rise+(sharp?sharpGuide:0),shim,
      T.MathUtils.clamp((u-205)/(balance-16-205),0,1));
    return shim*T.MathUtils.clamp((cap-14-u)/(cap-14-balance-16),0,1);
  };
  for(const point of blank){
    const d=lift(point[0]);
    point[1]+=d;point[2]+=d;
  }
  // Enough samples for the rest-pose shadow under the action.
  const rows=[blank[0]];
  for(let j=1;j<blank.length;j++){
    const a=blank[j-1],b=blank[j];
    const n=Math.ceil((b[0]-a[0])/16);
    for(let k=1;k<=n;k++)rows.push(b.map((v,q)=>mix(a[q],v,k/n)));
  }
  const half=(u,first=false)=>mix(Math.min(first&&sharp?5.39:6.16,pitch*.463),6,T.MathUtils.clamp((u-205)/190,0,1));
  const pts=[],idx=[],lower=[],upper=[];
  for(const [j,[u,lo,hi]]of rows.entries()){
    const h=half(u,j<2);
    const c=centre(u),b=.42;
    const loop=[[lo,-h+b],[lo,h-b],[lo+b,h],[hi-b,h],[hi,h-b],[hi,-h+b],[hi-b,-h],[lo+b,-h]];
    // Leave both flats between these stations open for the mortise.
    const cut=u===balance+6;
    if(cut||u===balance-6){
      for(const [edge,v]of [[lower,lo],[upper,hi]]){
        edge.push([u,v,c-h+b]);
        edge.unshift([u,v,c+h-b]);
      }
    }
    const k=pts.length/3;
    for(const [l,[v,d]]of loop.entries()){
      pts.push(u,v,c+d);
      const a=k+l,q=k+(l+1)%8;
      if(j&&!(cut&&(l===0||l===4)))idx.push(a-8,a,q,q,q-8,a-8);
      if((!j||j===rows.length-1)&&l>=2)idx.push(k,j?a:a-1,j?a-1:a);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pts,3));
  geo.setIndex(idx);geo.computeVertexNormals();
  const spruce=pale[(midi*17)%5];
  part(g,geo,spruce).name='Key stick '+midi;
  const u=centre(balance),top=737+shim;
  part(g,balancePocket(balance,u,height+shim,top,lower,upper),spruce).name='Balance mortise '+midi;
  const t=(centre(balance+1)-centre(balance-1))/2;
  const w=Math.min(half(balance-12),half(balance+12))-.22;
  part(g,keyButton(t,w),lime,balance,top,u).name='Key button '+midi;
  part(g,bushing(false),cloth,balance,top+5.77,u).name='Balance bushing '+midi;
  // A third plug behind the covering on the bass keys. The effective
  // weights in the dynamic model are independent of these inserts.
  if(midi<41){
    const u=243,button=assembly(g,u,730.5+lift(u),centre(u));
    button.rotation.x=Math.PI/2;
    const plug=pin(button,lead,0,-1,1,0,5.32,5.32,18);
    plug.name='Bass lead '+midi;
    const geo=plug.geometry;
    // Saw it flush with both faces of the angled stick.
    const {position}=geo.attributes;
    for(let k=0;k<position.count;k++){
      const at=u+position.getX(k);
      position.setY(k,centre(at)-centre(u)+(half(at)+.04)*position.getY(k));
    }
    geo.computeVertexNormals();
  }
  if(damped)block(g,red,643+dx,710.09,z,28,3.82,12,.29);
}

export function sticks(keys,frames){
  const container=new T.Group(),root=assembly(container);
  root.scale.setScalar(.001);
  for(const p of keyPlan(keys,frames)){
    const key=assembly(root);
    stick(key,p);
    key.traverse(o=>{if(o.isMesh)o.userData.note=p.midi;});
  }
  return container;
}

function timber(g,m,x0,z0,x1,z1,y,h,w){
  const d=Math.hypot(x1-x0,z1-z0);
  const r=block(g,m,(x0+x1)*.5,y,(z0+z1)*.5,d,h,w,.43);
  r.rotation.y=-Math.atan2(z1-z0,x1-x0);
}

// A punched disc rests under each key. The front punchings meet the
// moving undersides on the last fraction of the dip. Guide pins and
// balance pins are fixed to the frame through both soft-pedal stops.
function bearings(g,p,z){
  const {sharp,angle,balance,centre,rise,shim}=p;
  const x=sharp?116:60,y=naturalBase+(sharp?sharpGuide:0)+rise;
  // Intersect the rotated underside with the stationary front guide.
  const contact=height+Math.tan(angle)*(x-balance)+(y-height)/Math.cos(angle);
  const base=contact-6;
  // A round root seats in the frame. The oval guide enters the blind
  // pocket, with its longer axis fore-and-aft. Pierce both punchings.
  const bore=2.23;
  spindle(g,paper,x,frontRailTop,z,[[bore,0],[10.67,0],[10.67,base-frontRailTop],
    [bore,base-frontRailTop],[bore,0]],20).name='Front punching '+p.midi;
  const disc=spindle(g,baize,x,base,z,[[bore,0],[10.72,0],[11,.37],[11,5.6],[10.68,6],[bore,6],[bore,0]],24);
  disc.name='Dip felt '+p.midi;
  // Approximate the compressed top at full dip. It bears across the key
  // even though the front of the blank has rotated down toward the bed.
  const a=disc.geometry.attributes.position;
  for(let i=0;i<a.count;i++)if(a.getY(i)>5)a.setY(i,a.getY(i)+Math.tan(angle)*a.getX(i));
  disc.geometry.computeVertexNormals();
  const guide=spindle(g,nickel,x,base,z,[[2.1,frontRailTop-base-2],[2.1,3],
    [frontRadius,5],[frontRadius,25],[1.49,25.57],[1.05,25.95],[0,26.08]],16);
  guide.name='Front pin '+p.midi;
  const shaft=guide.geometry.attributes.position;
  for(let i=0;i<shaft.count;i++)if(shaft.getY(i)>4)
    shaft.setX(i,shaft.getX(i)*2.10/frontRadius);
  guide.geometry.computeVertexNormals();

  // The line of tangency goes through the calibrated pivot.
  const u=centre(balance);
  if(shim>.001)spindle(g,paper,balance,711,u,[[2,0],[5.3,0],[5.3,shim],[2,shim],[2,0]],16)
    .name='Balance punching '+p.midi;
  const pad=assembly(g,balance,711+shim,u);
  part(pad,archedBearing(0,3.65,5.14),maple).name='Balance bearing '+p.midi;
  part(pad,archedBearing(3.65,height-711,5.11),ivory).name='Balance cloth '+p.midi;
  spindle(g,nickel,balance,0,u,[[balanceRadius,709],[balanceRadius,744.9],[1.64,745.26],
    [1.05,745.42],[0,745.46]],16).name='Balance pin '+p.midi;
}

// The stop is attached to the frame, independent of the nameboard felt.
// Bent brass straps meet collars below the exposed glide screw heads.
function keyStop(g,seats){
  const at=244;
  block(g,maple,at,750.2,0,20,7.6,1230,.69);
  block(g,red,at,745.42,0,19.4,2,1229,.27);
  for(const [x,z]of seats){
    const end=T.MathUtils.clamp(z,-603,603);
    pin(g,bronze,x,753,756,z,5.22);
    const bow=new T.CatmullRomCurve3([
      [x,754.5,z],[x-15,756.3,z],[at+24,758.8,end],[at+12,756.8,end],[at+6,754.2,end]
    ].map(v=>new T.Vector3(...v)));
    part(g,new T.TubeGeometry(bow,24,1.47,10,false),brass);
    fastener(g,at+4,754.05,end,2.77,z*.637,nickel);
  }
}

export function keyframe(keys){
  const container=new T.Group(),g=assembly(container);
  g.scale.setScalar(.001);
  const frames=keys.map((_,i)=>register(i));
  const plan=keyPlan(keys,frames),ends=hangerZ(frames).map(q=>1000*q);
  const breaks=[0,19,52,70,87];
  for(const [k,z]of ends.entries()){
    const f=frontGlides[k];
    // Keep the runners square until clear of the two cheek blocks.
    timber(g,maple,37,f,254,f,686,12,31);
    timber(g,maple,246,f,395,z,686,12,31);
    timber(g,maple,392,z,617,z,686,12,31);
    for(const [x,u]of [[61,f],[593,z]]){
      pin(g,bronze,x,679,680.4,u,6.76);
      pin(g,brass,x,680.31,682,u,5.16);
    }
  }

  // A full-depth balance rail follows the stagger of the action, with
  // accessible glide bolts in the gaps either side of the three breaks.
  const outer=[];
  for(const [k,i]of breaks.entries()){
    const p=plan[i],q=k&&k<4?plan[i+1]:p;
    const x=(p.balance+q.balance)*.5;
    const z=(p.centre(x)+q.centre(x))*.5+(k===0?-17:k===4?17:0);
    outer.push([x,z]);
    if(k){
      const [u,v]=outer[k-1];
      timber(g,maple,u,v,x,z,701.5,19,42);
    }
    block(g,maple,x,701.5,z,42,19,27,.45);
    pin(g,bronze,x,679,695,z,6.54);
    pin(g,brass,x,693,763,z,3.34);
    spindle(g,brass,x,761,z,[[3.81,0],[4.52,.52],[4.52,3.08],[3.8,3.44],[0,3.44]],6);
    fastener(g,x,764.42,z,3.46,k+.44,brass);
  }
  keyStop(g,outer);
  // The back rail and cloth terminate on either side of each hanger.
  for(let j=1;j<ends.length;j++){
    const width=ends[j]-ends[j-1]-15;
    const z=(ends[j]+ends[j-1])*.5;
    block(g,maple,568,694,z,44,4,width,.6);
    block(g,baize,568,697.02,z,43.91,2.08,width-.2,.25);
    block(g,cloth,568,698.53,z,43.46,.94,width-.4,.17);
  }
  // Una corda pin acts on the vertical face z=−20. Its port stays clear
  // of the runners, including the short travel toward the treble.
  block(g,maple,305,701.5,0,69,19,35,.62);
  block(g,bronze,282,687,-12,22,15,16,.35);
  for(const [i,p]of plan.entries())bearings(g,p,1000*keys[i][1]);
  return container;
}
