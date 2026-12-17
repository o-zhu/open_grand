// Stationary casework carries the action behind the removable keyboard.
// Millimetres in this shop drawing, converted only at the root.
import * as T from 'three';
import {part,rod,block,group,iron,light} from './parts.mjs';
import {keyMotion,balanceHeight,register} from '../register.mjs';
import {damperPickup} from '../../action/action.mjs';
import {mat} from '../materials.mjs';
import {axle,postArm,postBias,trayRest,blade,bankOrigin,bankAngle,bankZ,socketZ,crankZ} from './trap-motion.mjs';

const [X,Y]=axle.map(v=>v*1000),xPost=X-postArm*1000;
const [bladeX,bladeY]=blade.map(v=>v*1000);
const maple=mat('spruce',0xdfb681),wood=mat('spruce',0xe7c08a);
const walnut=mat('oak',0xc49660),red=mat('wool',0xb21625),baize=mat('wool',0x335347);
const steel=mat('silver',0xc2bba8),lead=mat('iron',0x79726c);
const {sin,cos,tan,asin,PI}=Math;
const nose=5.7,c=cos(bankAngle),s=sin(bankAngle);
const station=i=>1000*bankZ(xPost*.001,register(i).impact.z+postBias);
const mark=(o,name,mode,id=0)=>{
  o.name=name;
  if(mode)o.userData.motion=[mode,id];
  return o;
};

// A circular toe bears on the rotating flat of the key-end pad. Intersect
// two tangency lines (pickup and full dip after the 5 mm post lift).
// This places the nose independently for each of the 71 balance points.
export function toe(i){
  const key=keyMotion(i),x=key.pivot*1000,y=balanceHeight*1000;
  const z=station(i);
  const at=(u,f)=>{
    const a=key.angle*f,dx=c*u-s*z+bankOrigin[0]*1000-x;
    return y+dx*tan(a)+(712-y)/cos(a)+nose*Math.hypot(1,c*tan(a));
  };
  const angle=-asin(5/(X-xPost));
  const gap=u=>{
    const h=at(u,damperPickup)-Y,b=u-X;
    return Y+b*sin(angle)+h*cos(angle)-at(X+b*cos(angle)-h*sin(angle),1);
  };
  const u=640-gap(640)/(gap(641)-gap(640));
  return [u,at(u,damperPickup)];
}

function profile(outline,holes,thick){
  const s=new T.Shape(outline.map(a=>new T.Vector2(...a)));
  for(const [x,y,r] of holes){
    const h=new T.Path();h.absarc(x,y,r,0,2*PI,true);s.holes.push(h);
  }
  return new T.ExtrudeGeometry(s,{depth:thick,curveSegments:6,bevelEnabled:false})
    .translate(0,0,-thick/2);
}

function underlever(row,i){
  const midi=i+21;
  // Bias the lift point half the shift distance toward the treble.
  const z=station(i),[x,y]=toe(i);
  const lever=group(row,0,0,z);lever.name='Underlever '+midi;
  const tagged=(o,name,mode=9)=>mark(o,name,mode,midi);
  const circle=Array.from({length:19},(_,j)=>{
    const a=PI*(.5+j/18);
    return [x+nose*cos(a),y+nose*sin(a)];
  });
  // Keep extra wood above the key-end edge where the long toes overhang it.
  const outline=[[X+2.8,727.3],[X,728.4],[671,729.4],...circle,
    [x+.69,y-nose+.045],[xPost,719.9],[669,716.6],[714,716.6],[X+1.3,718.9],
    [X+3.9,721.1],[X+3.9,725.7]];
  // Lead loading diminishes toward the treble. These breaks adapt a
  // replacement-kit distribution to this particular 71-note row.
  const weights=[674.8,691.2,707.6].slice(0,i<28?3:i<46?2:i<64?1:0);
  const holes=[[X,Y,1.31],[xPost,Y,1.29],...weights.map(u=>[u,Y,4.65])];
  const arm=profile(outline,holes,6.2);
  const {position,normal}=arm.attributes;
  for(let j=0;j<position.count;j++){
    const u=position.getX(j)-x,v=position.getY(j)-y;
    if(Math.abs(normal.getZ(j))<.5&&Math.abs(Math.hypot(u,v)-nose)<.001)
      normal.setXYZ(j,u/nose,v/nose,0);
  }
  tagged(part(lever,arm,wood),'Underlever body');
  for(const u of [xPost,X]){
    const r=u===X?5.44:5.04;
    tagged(rod(lever,steel,[u,Y,-r],[u,Y,r],1.21,1.21,10),'Centre pin');
  }
  for(const u of weights){
    tagged(rod(lever,lead,[u,Y,-3.24],[u,Y,3.24],4.65,4.65,12),'Underlever weight');
    tagged(rod(lever,iron,[u,Y,-3.35],[u,Y,3.35],3.65,3.65,12),'Peened weight face');
  }

  // A fork at the bottom of the top post straddles the wooden lever.
  const fork=profile([[658.6,735],[658.6,721.5],[660.1,720],[663,720],[664.4,721.6],
    [664.4,735]],[[xPost,Y,1.30]],1.47);
  for(const s of [-1,1])tagged(part(lever,fork,maple,0,0,4.08*s),'Top post fork',10);
  // The escapable tab turns between the two cheeks of a mortise.
  const neck=profile([[658.5,730.8],[664.5,730.8],[664.5,736.35],
    [660.5,736.35],[658.5,734.8]],[],9.6);
  tagged(part(lever,neck,maple),'Top post',10);
  tagged(block(lever,maple,662.5,738,0,4,3.5,9.6),'Post cap',10);
  for(const side of [-1,1])
    tagged(block(lever,maple,659,738,side*4.32,3.2,3.5,.96),'Tab cheek',10);
  tagged(block(lever,baize,xPost,740.4,0,7.5,1.35,9.8),'Tab rest',10);
  // Place the adjustment screw under the bore. The wire seats down
  // inside a drilled barrel with its screw head facing the keyboard.
  const barrel=new T.Shape();
  barrel.moveTo(-4.45,-5);barrel.lineTo(4.45,-5);barrel.lineTo(4.45,5);
  barrel.lineTo(-4.45,5);barrel.closePath();
  const hole=new T.Path();hole.absarc(0,0,.98,0,2*PI,true);barrel.holes.push(hole);
  const geo=new T.ExtrudeGeometry(barrel,{depth:8,bevelEnabled:false,curveSegments:6});
  geo.rotateX(-PI/2);
  tagged(part(lever,geo,wood,xPost,741,0),'Damper wire barrel',10);
  tagged(rod(lever,light,[657.3,745,0],[655.75,745,0],2.43,2.15,12),'Damper screw',10);
  tagged(block(lever,iron,655.65,745,0,.24,3.7,.55),'Damper screw slot',10).rotation.x=.51*i;
  tagged(rod(lever,light,[659,738,-5.25],[659,738,5.25],.79,.79,9),'Tab pivot',10);
  const tab=profile([[652.1,736.79],[659.2,736.79],[660.05,737.31],[660.05,738.63],
    [659.37,739.01],[652.1,739.01]],[[659,738,.865]],7.48);
  tagged(part(lever,tab,red),'Sostenuto tab',12);

  const flange=profile([[722.6,721.5],[724.8,719.4],[733,719.4],[738,722],
    [738,727.2],[724.7,727.2],[722.6,725]],[[X,Y,1.33]],1.89);
  for(const side of [-1,1])mark(part(lever,flange,walnut,0,0,side*4.28),'Underlever flange');
  mark(block(lever,maple,735,723,0,6,9,10.5),'Flange foot');
  mark(rod(lever,steel,[735,727,0],[735,728.7,0],1.85,1.69,10),'Flange screw');
}

function damperTray(row){
  const tray=group(row);
  tray.name='Damper lift tray';
  // Author the tray in contact at zero rotation. Back it away until the
  // cloth edge sits 1/8 inch below the line of underlevers at rest.
  tray.rotation.z=trayRest;
  tray.position.set(X-X*cos(trayRest)+Y*sin(trayRest),Y-X*sin(trayRest)-Y*cos(trayRest),0);
  const z=-116,w=1060;
  mark(block(tray,walnut,709,707,z,42,12,w,.8),'Tray plank');
  mark(block(tray,maple,709,713.7,z,40,1.4,w,.36),'Tray crown');
  mark(block(tray,red,695,715.5,z,8,2.2,w-.4,.22),'Tray lifting felt');
  mark(rod(tray,baize,[715,701,socketZ*1000],[715,699,socketZ*1000],8.7,8.7,18),'Pitman socket');
  for(const side of [-1,1]){
    const tip=z+side*w/2;
    const cheek=profile([[713,701],[727,701],[731.5,706],[731.5,725],[728.3,728.5],
      [723,728.5],[719.6,725],[712,710]],[[X,Y,2.34]],7);
    mark(part(tray,cheek,maple,0,0,tip+side*3.5),'Tray end cheek');
    const bearing=profile([[698,679],[739,679],[739,734],[722,734],[715,730],[704,697]],
      [[X,Y,2.38]],11);
    mark(part(row,bearing,walnut,0,0,tip+side*13.1),'Tray end bearing');
    mark(rod(row,steel,[X,Y,tip],[X,Y,tip+side*19.7],2.09,2.09,12),'Tray pivot');
  }
  for(const a of [-607,-374,-65,314]){
    // Support the unloaded tray near its forward edge.
    const u=695,h=701,xx=X+(u-X)*cos(trayRest)-(h-Y)*sin(trayRest);
    const yy=Y+(u-X)*sin(trayRest)+(h-Y)*cos(trayRest);
    mark(block(row,maple,xx,(679+yy-3)/2,a,16,yy-3-679,38,.6),'Tray rest');
    mark(block(row,baize,xx,yy-1.5,a,14,3,36,.25),'Tray rest felt').rotation.z=trayRest;
    mark(rod(row,light,[xx-11,679,a],[xx-11,682,a],3.85,3.48,10),'Rest adjuster');
  }
  tray.traverse(o=>{if(o.isMesh)o.userData.motion=[8,0];});
}

function stopRail(row){
  // Fit the rear face to the straight belly rail. The moving bank
  // turns slightly toward the player as it reaches the treble.
  const a=-665.5,b=433.5,rear=z=>(747-1000*bankOrigin[0]+s*z)/c;
  const stock=profile([[737,a],[rear(a),a],[rear(b),b],[737,b]],[],60);
  stock.rotateX(Math.PI/2);
  mark(part(row,stock,maple,0,709,0),'Back action rail');
  for(const z of [-631,-493,-350,-134,.5,147,319,408]){
    mark(rod(row,light,[738,732,z],[735.8,732,z],2.6,2.1,12),'Back action screw');
  }
  // The raised lever must retain some free travel under the cushioned stop.
  mark(block(row,walnut,720.5,740,-116,34,9,1088,.6),'Damper stop rail');
  // A small taper under the stop yields about 3/32 inch free travel
  // at the bass posts and 1/16 inch at the treble, after full lift.
  const felt=block(row,baize,712,733.38,-116,16,4.32,1086,.17);
  const p=felt.geometry.attributes.position;
  for(let i=0;i<p.count;i++){
    const y=p.getY(i),z=p.getZ(i);
    p.setY(i,y-.28*z/1086*(2.16-y)/4.32);
  }
  mark(felt,'Damper stop felt');
}

function sostenuto(row){
  const station=1000*crankZ,h=bladeY;
  const cradle=profile([[641,739],[643,736.2],[649,736.2],[655,741],[709,741],
    [709,747],[650,747],[642,745]],[[bladeX,h,3.04]],4.4);
  for(const z of [-654,144,423]){
    mark(part(row,cradle,light,0,0,z),'Sostenuto bracket');
    mark(rod(row,steel,[707,744,z],[707,748,z],1.9,1.7,10),'Bracket screw');
  }
  // Let the lip clear its three bearings and the crank in the bass break.
  const axleRod=group(row,bladeX,bladeY,0);axleRod.name='Sostenuto rod';
  mark(rod(axleRod,light,[0,0,-662],[0,0,430],2.64,2.64,16),'Sostenuto shaft');
  const blade=group(axleRod);blade.rotation.z=-PI/3;
  for(const [a,b] of [[-650,-357],[-345,140],[148,419]]){
    mark(block(blade,light,5.15,0,(a+b)/2,5.7,1.57,b-a,.23),'Sostenuto blade');
  }
  // A threaded pitman drives the short arm through 60 degrees.
  const bell=group(axleRod,0,0,station);bell.rotation.z=-PI/6;
  mark(block(bell,light,4.6,0,0,11.7,4.5,6.4,.6),'Sostenuto crank');
  mark(rod(bell,steel,[9,0,-4.3],[9,0,4.3],2,2,10),'Crank pin');
  axleRod.traverse(o=>{if(o.isMesh)o.userData.motion=[11,0];});
}

export function backAction(parent){
  const row=group(parent);row.name='Back action';
  row.userData.assembly='Dampers/Back action and sostenuto';
  row.position.set(bankOrigin[0],0,bankOrigin[1]);
  row.rotation.y=-bankAngle;
  row.scale.setScalar(.001);
  damperTray(row);stopRail(row);
  for(let i=0;i<71;i++)underlever(row,i);
  sostenuto(row);
  row.traverse(o=>{if(o.isMesh)o.userData.train='backaction';});
}
