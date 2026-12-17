// A small set of leader lines on the working assemblies. The exposed
// mechanism uses exactly the same pose as the complete piano.
import {displacement as moved,post} from './guides.mjs';
import {glue,guideTop} from './piano/belly-datum.mjs';
import {register} from './register.mjs';
import {axle,bankX,pitman,liftPivot,sustainStroke} from './piano/trap-motion.mjs';
import {course} from './piano/scale.mjs';

const point=(label,x,y,z)=>({label,position:[x,y,z]});
const bank=(label,x,y,z)=>point(label,bankX(x,z),y,z);

function wire(geo,i){
  // The top of each dogleg lies on the axis of the corresponding bush.
  const {tags,position:p}=geo.attributes,midi=i+21;
  let x=0,z=0,n=0;
  for(let k=0;k<p.count;k++){
    if(tags.getW(k)!==256+midi||Math.abs(p.getY(k)-.759)>.00015)continue;
    x+=p.getX(k);z+=p.getZ(k);n++;
  }
  return n?[x/n,z/n]:post(i);
}
function crown(i){
  const {x,y,z,end:[u,v,w]}=course(i),xx=register(i).impact.x+.060;
  const t=(xx-x)/(u-x);
  return [xx,y+(v-y)*t+.053,z+(w-z)*t];
}

export const diagrams=new Set(['exploded','pedalpath','backaction']);

export function landmarks(dampers,uniforms){
  const [xWire,zWire]=wire(dampers.geometry,57),[xb,zb]=post(39);
  const [xGuide,zGuide]=wire(dampers.geometry,44);
  const [xCap,yCap,zCap]=crown(29);
  return name=>{
    const depth=uniforms.levers.value.z,lift=uniforms.trayLift.value;
    const up=i=>.005*uniforms.notes.value[4*i+1];
    const {angle,trap,stroke}=sustainStroke(depth,lift);
    const pit=point('Pitman',pitman[0]+.004*Math.sin(trap),.632-.044*trap,.088);
    const tray=bank('Lift tray',.69,.707-.036*Math.sin(angle),name==='pedalpath'?.374:.221);
    const caps=point('Damper heads',xCap,yCap+up(29),zCap);
    if(name==='exploded'){
      const [x,z]=post(40);
      return [
        point('Dampers',xCap,yCap+up(29)+moved.dampers,zCap),
        point('Plate and strings',1.33,.877+moved.harp,.1),
        point('Soundboard',1.65,glue+.010+moved.panel,-.12),
        point('Braces',1.49,.7+moved.braces,.17),
        point('Action',.46+moved.slide,.792+moved.drawer,.35),
        point('Keybed',.282,.679,.124),
        point('Back action',x,.746+up(40),z)
      ];
    }
    if(name==='pedalpath')return [
      point('Sustain pedal',.256,.069-.129*Math.sin(stroke),.112),
      point('Pedal rod',.509,.31,.088),
      point('Trap lever',.562,.557+(.562-liftPivot)*Math.sin(trap),.088),
      pit,tray,caps
    ];
    const [x,y,z]=crown(36);
    return [
      point('Damper wire',xWire,.796,zWire),
      point('Wire guide',xGuide,guideTop-.008,zGuide),
      point('Top post',xb,.746+up(39),zb),
      bank('Underlever',.649,.72+up(47),post(47)[1]),
      tray,pit,point('Damper heads',x,y+up(36),z)
    ];
  };
}
