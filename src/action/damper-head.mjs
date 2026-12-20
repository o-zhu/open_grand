import * as T from 'three'
import { damperAt } from '../instrument/piano/dampers.mjs'
import { course,damperPatches } from '../instrument/piano/scale.mjs'
import { lastDamped } from './action.mjs'
import { H,shank } from './linkage.mjs'

// The case bake uses procedural textures. Give the same surfaces a local
// grain and cloth weave in the cutaway, matching the other workshop parts.
function grain(mesh,period) {
  // A pad's first end face shares vertices with the bevel in the rank.
  // Split those texture seams for the enlarged inspection view.
  if(mesh.userData.shape)mesh.geometry=mesh.geometry.toNonIndexed()
  const {position:p,normal}=mesh.geometry.attributes
  const uv=new T.BufferAttribute(new Float32Array(p.count*2),2)
  for(let i=0;i<p.count;i++){
    const x=p.getX(i)+mesh.position.x,y=p.getY(i),z=p.getZ(i)
    uv.setXY(i,1000*(x+.2*z)/period,1000*(y+.92*z)/period)
  }
  if(mesh.userData.shape)for(let i=0;i<p.count;i+=3){
    if(p.getX(i)!==p.getX(i+1)||p.getX(i)!==p.getX(i+2))continue
    const sign=Math.sign(normal.getX(i))
    for(let j=i;j<i+3;j++){
      normal.setXYZ(j,sign,0,0)
      uv.setXY(j,1000*p.getZ(j)/period,1000*p.getY(j)/period)
    }
  }
  mesh.geometry.setAttribute('uv',uv)
}

// Use the actual profiled heads from the instrument, including the slots
// for the copper windings and the split-to-flat transition in the tenor.
// The cutaway has its own wire, eye and lifting mechanism.
export function damperHeads(stem,m) {
  const heads=new Map()
  const cheek=m.damperCheek=m.maple.clone()
  cheek.onBeforeCompile=m.maple.onBeforeCompile
  const satin=m.damperSatin=m.piano.clone()
  satin.onBeforeCompile=m.piano.onBeforeCompile
  function build(midi){
    const i=midi-21,c=course(i),patch=damperPatches(i,c)
    const row=damperAt(new T.Group(),i)
    const [x,y,z]=c.end,dx=x-c.x,dz=z-c.z
    const travel=patch.behind*Math.hypot(dx,y-c.y,dz)
    const head=new T.Group()
    // Local x follows the wire. The cutaway draws lateral spacing in
    // case z, so undo the rank's projection onto a plane normal to x.
    head.position.set(H[0]+shank-stem.position.x+1000*travel,-1000*(c.wound||c.radius),0)
    head.scale.set(1000,1000,1000*Math.hypot(1,dz/dx))
    for(const part of [...row.children]){
      if(part.name==='Damper head'){
        satin.color.copy(part.material[0].color)
        satin.roughness=part.material[0].roughness
        satin.metalness=part.material[0].metalness
        cheek.color.copy(part.material[1].color)
        part.material=[satin,cheek]
      }
      else if(part.name==='Damper backing')part.material=m.crimson
      else if(part.userData.shape)part.material=m.white
      else continue
      grain(part,(Array.isArray(part.material)?cheek:part.material).userData.period)
      head.add(part)
    }
    heads.set(midi,head)
  }
  let current
  return midi=>{
    // Keep just one profile in the scene and release its GPU buffers
    // on change. The CPU meshes remain available for the next visit.
    if(current){
      current.removeFromParent()
      for(const part of current.children)part.geometry.dispose()
    }
    if(midi<=lastDamped&&!heads.has(midi))build(midi)
    current=heads.get(midi)
    if(current)stem.add(current)
  }
}
