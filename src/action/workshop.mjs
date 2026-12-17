import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
export const v=p=>new T.Vector3(...p)
export function group(parent,name,x=0,y=0,z=0) {
  const g=new T.Group()
  g.position.set(x,y,z);g.name=name
  parent.add(g)
  return g
}
function attach(parent,m,geometry,x,y,z,name) {
  const {period}=m.userData
  const grain=geometry.type==='CylinderGeometry'?Math.PI/2:m.userData.grain
  if(period) {
    const p=geometry.attributes.position,uv=geometry.attributes.uv
    // Grain stays on the part as it rotates. Slight biases break the
    // repetition at mitres and keep the top and side surfaces continuous.
    for(let i=0;i<p.count;i++){
      const a=p.getX(i),b=p.getY(i),d=p.getZ(i)
      uv.setXY(i,(a*Math.cos(grain)+b*Math.sin(grain)+x*.71+.2*d)/period,
                 (b*Math.cos(grain)-a*Math.sin(grain)+d*.92+y*.42)/period)
    }
  }
  const part=new T.Mesh(geometry,m)
  part.name=name||m.name
  part.position.set(x,y,z);parent.add(part)
  return part
}
export function box(parent,m,x,y,z,w,h,d,r=.24,name) {
  return attach(parent,m,r>0?new RoundedBoxGeometry(w,h,d,2,r):new T.BoxGeometry(w,h,d),x,y,z,name)
}
// Cross section in the (x,y) plane with a small eased bead on the perimeter.
export function cut(parent,m,points,d,z=0,b=.18,name,edge=b) {
  const shape=points instanceof T.Shape?points:new T.Shape(points.map(p=>new T.Vector2(...p)))
  const geometry=new T.ExtrudeGeometry(shape,{
    depth:d-edge*2,bevelEnabled:b>0,bevelSize:b,bevelThickness:edge,bevelSegments:3,curveSegments:10
  })
  return attach(parent,m,geometry,0,0,z-d*.5+edge,name)
}
export function rod(parent,m,p,q,r,r2=r,n=22,name) {
  const a=v(p),b=v(q),axis=b.clone().sub(a)
  const mesh=attach(parent,m,new T.CylinderGeometry(r2,r,axis.length(),n),...a.lerp(b,.5).toArray(),name)
  mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize())
  return mesh
}
export function oval(parent,m,x,y,z,a,b,c) {
  const geometry=new T.SphereGeometry(1,28,16)
  geometry.scale(a,b,c)
  return attach(parent,m,geometry,x,y,z)
}
export function wire(parent,m,points,r=.38,segs=30,n=9) {
  return attach(parent,m,new T.TubeGeometry(new T.CatmullRomCurve3(points.map(v)),segs,r,n,false),0,0,0)
}
export function spindle(g,m,x,y,z,profile) {
  const geom=new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),32)
  return attach(g,m,geom,x,y,z)
}
export function bearing(g,m,x,y,width,r=1.2){
  const d=.5*width
  rod(g,m.iron,[x,y,-d-.08],[x,y,d+.08],r*1.4)
  rod(g,m.silver,[x,y,-d-.16],[x,y,d+.16],r)
  for(const s of [-1,1])rod(g,m.iron,[x,y,s*(d+.16)],[x,y,s*(d+.166)],.26,.21,10)
}
export function screw(g,m,x,y,z,r,axis=Math.PI/2){
  const a=group(g,'Slotted screw',x,y,z)
  a.rotation.x=axis
  spindle(a,m.bronze,0,0,0,[[0,-.66],[r+.29,-.66],[r+.29,-.17],[r,-.11],[0,-.09]])
  spindle(a,m.silver,0,0,0,[[0,-.24],[r,-.24],[r,.42],[r*.91,.63],[r*.8,.73],[0,.74]])
  const slot=box(a,m.iron,0,.755,0,r*1.87,.03,r*.24,.01)
  slot.rotation.y=.69+x
  return a
}
// A split spring with moving bearings. Keep the rest of the coil fixed and
// update the free ends on each frame without allocating any GPU buffers.
export function link(parent,m,r) {
  const shaft=rod(parent,m,[0,0,0],[0,1,0],r,r,10)
  const up=new T.Vector3(0,1,0)
  return (p,q)=>{
    const a=v(p),b=v(q),dir=b.clone().sub(a)
    shaft.position.copy(a).lerp(b,.5)
    shaft.scale.y=dir.length()
    shaft.quaternion.setFromUnitVectors(up,dir.normalize())
  }
}
