import {pinLevel} from './piano/scale.mjs';
import {plateLift} from './piano/plate-bores.mjs';
import * as T from 'three';
import {lidParts} from './lid-poses.mjs';
import {balanceHeight,keyPivots} from './register.mjs';
import pins from './piano/pins.json' with {type:'json'};
import {sustainStroke,shiftPivot} from './piano/trap-motion.mjs';

// Meshoptimizer emits spatially adjacent triangles together. A cheap broad
// phase keeps pointer-down work off the full 700k-triangle stream. The key and
// damper transforms below match the vertex shader even in the middle of a note.
const stride=3*64;
export function pickBounds(geometry,notes){
  const xyz=geometry.attributes.position.array,idx=geometry.index.array;
  const boxes=new Float64Array(6*Math.ceil(idx.length/stride)),bounds=new T.Box3();
  for(let j=0;j<idx.length;j+=stride){
    bounds.makeEmpty();
    const end=Math.min(j+stride,idx.length);
    // These meshes use packed Float32 xyz triples. Scan the index once
    // without calling four vector/attribute methods for every corner.
    const lo=bounds.min,hi=bounds.max;
    for(let t=j;t<end;t++){
      const i=idx[t]*3,x=xyz[i],y=xyz[i+1],z=xyz[i+2];
      lo.x=Math.min(lo.x,x);lo.y=Math.min(lo.y,y);lo.z=Math.min(lo.z,z);
      hi.x=Math.max(hi.x,x);hi.y=Math.max(hi.y,y);hi.z=Math.max(hi.z,z);
    }
    if(notes)bounds.expandByScalar(.013); // Include key-end travel behind the fulcrum.
    const offset=6*j/stride;
    lo.toArray(boxes,offset);hi.toArray(boxes,offset+3);
  }
  return boxes;
}
function chunks(geometry,notes){
  const {position,tags}=geometry.attributes,idx=geometry.index.array;
  const boxes=geometry.userData?.picking??pickBounds(geometry,notes),bounds=new T.Box3();
  const u=new T.Vector3(),v=new T.Vector3(),w=new T.Vector3(),p=new T.Vector3();
  function vertex(dest,i) {
    dest.fromBufferAttribute(position,i);
    if(notes){
      const tag=tags.getW(i),j=(tag%128-21)*4;
      if(tag<256) {
        const pivot=keyPivots[j/2],t=notes[j]*keyPivots[j/2+1],dx=dest.x-pivot,dy=dest.y-balanceHeight;
        dest.x=pivot+dx*Math.cos(t)-dy*Math.sin(t);
        dest.y=balanceHeight+dx*Math.sin(t)+dy*Math.cos(t);
      }else dest.y+=notes[j+1]*.005;
    }
    return dest;
  }
  return ray=>{
    let nearest=Infinity,first=-1;
    for(let j=0;j<boxes.length/6;j++){
      bounds.min.fromArray(boxes,j*6);bounds.max.fromArray(boxes,j*6+3);
      if(!ray.intersectsBox(bounds))continue;
      const end=Math.min((j+1)*stride,idx.length);
      for(let t=j*stride;t<end;t+=3){
        if(!ray.intersectTriangle(vertex(u,idx[t]),vertex(v,idx[t+1]),vertex(w,idx[t+2]),false,p))continue;
        const d=p.distanceToSquared(ray.origin);
        if(d<nearest){nearest=d;first=idx[t];}
      }
    }
    return first<0?null:{distance:Math.sqrt(nearest),note:tags.getW(first)%128};
  };
}

// Test the actual brass toes, outside the raised ports of the box. Bring
// the ray back to rest about the same three axles used by the shader.
export function spoonPicker(pedals,sustain,uniforms){
  const {attributes,index}=pedals.geometry;
  const {position,tags}=attributes;
  const faces=[[],[],[]];
  for(let j=0;j<index.count;j+=3){
    const i=index.getX(j),type=tags.getW(i)-384;
    if(type<0||type>2||position.getX(i)>.349)continue;
    faces[type].push(i,index.getX(j+1),index.getX(j+2));
  }
  const hit=faces.map(array=>chunks({attributes,index:{array}}));
  const axis=new T.Vector3(.385,.055,0),z=new T.Vector3(0,0,1),local=new T.Ray();
  return ({ray})=>{
    if(!pedals.visible&&!sustain.visible)return null;
    const {levers,trayLift,shiftTravel}=uniforms;
    const t=Math.asin(shiftTravel.value/.106);
    const shift=Math.asin((.124*Math.sin(t)+.014*(1-Math.cos(t)))/(.282-shiftPivot));
    const angles=[Math.asin((.509-shiftPivot)*Math.sin(shift)/.124),levers.value.y*.067,
      sustainStroke(levers.value.z,trayLift.value).stroke];
    let nearest=Infinity,code=null;
    for(let i=sustain.visible?2:0;i<3;i++){
      local.copy(ray);
      local.origin.sub(axis).applyAxisAngle(z,-angles[i]).add(axis);
      local.direction.applyAxisAngle(z,-angles[i]);
      const touch=hit[i](local);
      if(touch&&touch.distance<nearest){nearest=touch.distance;code=[67,66,64][i];}
    }
    return code;
  };
}

// The meshes carry one note ID per moving triangle. Use their current
// transforms for the action. Use the separate analytic axes for subpixel wire.
export function picker(objects,scene,viewport,keys,notes) {
  const cast={},inverseLid=new T.Matrix4();
  const local=new T.Ray();
  for(const [name,o] of Object.entries(objects)){
    const hit=chunks(o.geometry,name==='keys'||name==='dampers'?notes:null);
    const rotating=lidParts.includes(name);
    cast[name]=ray=>{
      local.copy(ray);
      if(rotating)local.applyMatrix4(inverseLid.copy(o.matrixWorld).invert());
      else local.origin.sub(o.position);
      return hit(local);
    };
  }
  const white=keys.filter(k=>!k[2]);
  const plane=new T.Plane(new T.Vector3(0,1,0),-.7515),point=new T.Vector3();
  const bodies=scene.children.filter(o=>o.isInstancedMesh);
  const sticks=scene.getObjectByName('Key sticks'),stickHit=chunks(sticks.geometry,notes);
  const strings=scene.getObjectByName('strings');
  const {origin,bridge,wrap}=strings.geometry.attributes;
  const axes=[];
  for(let j=0;j<origin.count;j++){
    const a=new T.Vector3().fromBufferAttribute(origin,j),b=new T.Vector3().fromBufferAttribute(bridge,j);
    const midi=origin.getW(j)+21;
    axes.push({a,b,midi,r:wrap.getX(j)||bridge.getW(j)});
  }
  for(const [i,row] of pins.entries()){
    const y=pinLevel(i<20)+plateLift;
    for(let k=0;k<row.length;k+=2){
      const a=new T.Vector3(row[k]*.001,y,row[k+1]*.001);
      const b=a.clone();b.y+=.021;
      axes.push({a,b,midi:i+21,r:.00365,peg:true});
    }
  }
  const q=new T.Vector3();
  const instance=new T.Matrix4(),localRay=new T.Ray(),inverse=new T.Matrix4(),localPoint=new T.Vector3();
  const tests=bodies.map(o=>chunks(o.geometry));
  const keyRay=new T.Ray(),wireRay=new T.Ray();
  return function pick(raycaster,open,section,exploded){
    const {ray}=raycaster;
    keyRay.copy(ray);keyRay.origin.sub(objects.keys.position);
    const hit=objects.keys.visible&&cast.keys(ray);
    let near=hit?.distance??Infinity,note=null,peg=false;
    if(hit)note=hit.note;
    else if(objects.keys.visible&&ray.direction.y<0&&keyRay.intersectPlane(plane,point)&&point.x>.037&&point.x<.0951&&Math.abs(point.z)<.6125){
      // Gaps well below a touch pixel at the front of the keyboard.
      near=keyRay.origin.distanceTo(point);
      note=white[Math.floor((point.z+.6125)*52/1.225)][0];
    }
    if(open){
      let error=Infinity;
      const cone=raycaster.camera?2*Math.tan(raycaster.camera.fov*Math.PI/360)/Math.max(160,viewport.clientHeight):.001;
      wireRay.copy(ray);wireRay.origin.sub(objects.cast.position);
      for(const axis of axes){
        if(axis.peg?!objects['wrest-left'].visible:!strings.visible)continue;
        const r=wireRay.distanceSqToSegment(axis.a,axis.b,q),d=q.distanceTo(wireRay.origin)-axis.r;
        if(d>near+.009||d<0||section&&!exploded&&q.x>.79)continue;
        const margin=axis.peg?.0002:Math.min(.0035,cone*d*2.15);
        if(r>(axis.r+margin)**2)continue;
        const delta=Math.max(0,Math.sqrt(r)-axis.r);
        if(d<near-.009||delta<error||delta===error&&d<near){
          error=delta;near=d;note=axis.midi;peg=axis.peg;
        }
      }
      if(objects.dampers.visible){
        const top=cast.dampers(ray);
        if(top&&top.distance<near){
          near=top.distance;note=top.note;peg=false;
        }
      }
      if(section){
        if(sticks.visible){
          // Front, jog and tail all travel with the same sliding frame.
          const touch=stickHit(keyRay);
          if(touch&&touch.distance<near){near=touch.distance;note=touch.note;peg=false;}
        }
        for(const [k,o] of bodies.entries()){
          if(!o.visible)continue;
          if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
          for(let i=0;i<o.count;i++){
            o.getMatrixAt(i,instance);
            localRay.copy(keyRay).applyMatrix4(inverse.copy(instance).invert());
            if(!localRay.intersectsBox(o.geometry.boundingBox))continue;
            const touch=tests[k](localRay);
            if(!touch)continue;
            const d=localRay.at(touch.distance,localPoint).applyMatrix4(instance).distanceTo(keyRay.origin);
            if(d<near){near=d;note=i+o.userData.first+21;peg=false;}
          }
        }
      }
    }
    if(!note)return null;
    const blocks=open?['board','blocks','case','cast','bridge','tail','wrest-left','wrest-right','spruce','base','guide']
      :['case','board','blocks','rest',...lidParts];
    for(const key of blocks){
      const o=objects[key];
      if(!o.visible||peg&&key.startsWith('wrest'))continue;
      const before=cast[key](ray);
      if(before&&before.distance<near-.00054)return null;
    }
    return note;
  };
}
