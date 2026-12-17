// Small frame hardware, in millimetres. The final mesh carries the same
// material attributes as the moving parts of the grand action.
import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';

export function finish(hex,period=0,roughness=.43,metalness=.012){
  return {color:new T.Color(hex),roughness,metalness,userData:{period}};
}
export const maple=finish(0xf7dcb9,39),lime=finish(0xf7e3c1,39),
  endGrain=finish(0xc9955e,39),walnut=finish(0x92623c,39),
  brass=finish(0xe1b364,0,.32,.78),bronze=finish(0xb4844e,0,.4,.68),
  screw=finish(0x6c645d,0,.33,.73),nickel=finish(0xcdc8c2,0,.24,.82),
  shadow=finish(0x241f1e,0,.64,.06),cloth=finish(0xad1729,28,.89);
export function assembly(g,x=0,y=0,z=0){
  const a=new T.Group();
  a.position.set(x,y,z);g.add(a);return a;
}
export function part(g,geometry,m,x=0,y=0,z=0){
  const a=new T.Mesh(geometry,m);
  a.position.set(x,y,z);g.add(a);return a;
}
export function spindle(g,m,x,y,z,profile,n=14){
  return part(g,new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),n),m,x,y,z);
}
export function block(g,m,x,y,z,w,h,d,r=0){
  const geo=r?new RoundedBoxGeometry(w,h,d,1,r):new T.BoxGeometry(w,h,d);
  return part(g,geo,m,x,y,z);
}
export function pin(g,m,x,lo,hi,z,r,R=r,n=12){
  return part(g,new T.CylinderGeometry(R,r,hi-lo,n),m,x,(lo+hi)/2,z);
}
export function profile(g,m,outline,d,z=0,fillet=0,bore){
  const shape=new T.Shape(outline.map(p=>new T.Vector2(...p)));
  if(bore){
    const hole=new T.Path();
    hole.absarc(...bore,0,Math.PI*2,true);shape.holes.push(hole);
  }
  const geom=new T.ExtrudeGeometry(shape,{depth:d-2*fillet,curveSegments:7,bevelEnabled:fillet>0,
    bevelSize:fillet,bevelThickness:fillet,bevelSegments:1});
  return part(g,geom,m,0,0,z-d/2+fillet);
}

// Two rolled shoulders flank the driver slot. Leave the floor of the
// recess down in the head so it remains visible in a grazing reflection.
export function fastener(g,x,y,z,r,turn,metal=screw){
  const a=assembly(g,x,y,z);a.rotation.y=turn;
  const h=r*.23,n=16;
  spindle(a,bronze,0,0,0,[[0,-.34],[r+.24,-.34],[r+.24,-.08],[r+.09,.02],[0,.03]],n);
  spindle(a,metal,0,0,0,[[0,-.06],[r,-.06],[r,.43*h],[0,.43*h]],n);
  block(a,shadow,0,h*.434,0,1.98*r,.04,r*.276);
  const pos=[],idx=[];
  for(const side of [-1,1]){
    const first=pos.length/3,start=idx.length;
    for(let j=0;j<=8;j++)for(const [scale,height]of [[1,.41],[.95,.71],[.82,.98]]){
      const edge=Math.asin(.124/scale),q=edge+(Math.PI-2*edge)*j/8;
      const k=pos.length/3;
      pos.push(Math.cos(q)*scale*r,h*height,side*Math.sin(q)*scale*r);
      if(j&&height!==.41)idx.push(k-4,k-3,k,k-4,k,k-1);
      if(j>1&&height===.98)idx.push(first+2,k,k-3);
    }
    if(side<0)for(let i=start;i<idx.length;i+=3)[idx[i],idx[i+1]]=[idx[i+1],idx[i]];
    const k=first+8*3;
    // A separate, dark flank gives the slot a crisp lip. Sharing
    // normals across this corner would round off the driver opening.
    const edge=new T.BufferGeometry(),flank=[];
    for(const j of [first,first+2,k+2,k])flank.push(...pos.slice(3*j,3*j+3));
    edge.setAttribute('position',new T.Float32BufferAttribute(flank,3));
    edge.setIndex(side<0?[0,1,2,0,2,3]:[0,2,1,0,3,2]);edge.computeVertexNormals();
    part(a,edge,shadow);
  }
  const geom=new T.BufferGeometry();
  geom.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geom.setIndex(idx);geom.computeVertexNormals();part(a,geom,metal);
}
