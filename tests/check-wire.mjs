// Source geometry, in mm. Probe both ends of the steel wire against the
// actual key and catcher solids. No baked assets or renderer required.
import assert from 'node:assert/strict'
import * as T from 'three'
import {createAction,createStackCompanion} from '../src/action/scene.mjs'
import {keyboard} from '../src/instrument/piano/keyboard.mjs'
import {sticks} from '../src/instrument/keyframe.mjs'
import {register} from '../src/instrument/register.mjs'
import {blow,check} from '../src/action/linkage.mjs'

const V=(...args)=>new T.Vector3(...args),mm=new T.Matrix4().makeScale(1000,1000,1000)
const material=new T.MeshBasicMaterial(),ray=new T.Raycaster()
function solid(o,matrix=mm){
  const mesh=new T.Mesh(o.geometry,material)
  mesh.matrixWorld.multiplyMatrices(matrix,o.matrixWorld)
  return mesh
}
// Look back towards a point from well outside a solid. A positive depth
// means the point lies behind the entry face in this direction.
function depth(mesh,point,dir){
  ray.set(point.clone().addScaledVector(dir,60),dir.clone().negate())
  const hit=ray.intersectObject(mesh,false)[0]
  assert(hit,'Missed '+mesh.geometry.type)
  return 60-hit.distance
}
const ranges={}
function measure(label,value,lo,hi){
  assert(value>=lo&&value<=hi,label+' '+value)
  const [a,b]=ranges[label]??[Infinity,-Infinity]
  ranges[label]=[Math.min(a,value),Math.max(b,value)]
}
function inspect(root,stock,mid,matrix=mm){
  const wires=root.getObjectsByProperty('name','Backcheck wire')
  assert.equal(wires.length,1)
  const wire=wires[0],block=root.getObjectByName('Backcheck')
  const wood=solid(block.children[0],matrix),cover=solid(block.children.at(-1),matrix)
  const {position:p}=wire.geometry.attributes
  const {radialSegments:n,tubularSegments:end}=wire.geometry.parameters
  const world=matrix.clone().multiply(wire.matrixWorld)
  const ring=i=>Array.from({length:n},(_,j)=>V().fromBufferAttribute(p,i*(n+1)+j).applyMatrix4(world))
  const axis=i=>ring(i).reduce((s,v)=>s.add(v),V()).divideScalar(n)
  const a=axis(0),b=axis(end),middle=axis(end/2)
  const u=middle.clone().sub(a).normalize(),v=b.clone().sub(axis(end*3/4)).normalize()
  for(const j of [0,end/2,end])measure('offCentre',Math.abs(axis(j).z-mid),0,.0001)
  for(const q of ring(end/2))measure('diameter',2*q.distanceTo(middle),2.824,2.826)
  for(const [j,q] of ring(0).entries()){
    if(!(j%2))measure('overRidges',2*q.distanceTo(a),2.999,3.001)
    measure('keyDepth',depth(stock,q,u),6,14)
    measure('keyFloor',depth(stock,q,u.clone().negate()),2,8)
  }
  for(const q of ring(end)){
    const down=v.clone().negate(),d=depth(wood,q,down)
    measure('mapleDepth',d,8,13)
    measure('coverOverWood',depth(cover,q,down)-d,.5,1.2)
  }
  // Rear edge in side elevation. Infer the bend from the intersection
  // of the two straight legs between the key and the wrapped heel.
  const back=y=>{
    const q=b.clone().add(V(0,y,0))
    q.x+=depth(wood,q,V(1,0,0))
    return q
  }
  const edge=back(12).sub(back(-5)).normalize()
  measure('rearDegrees',T.MathUtils.radToDeg(Math.atan2(edge.y,edge.x)),68,72)
  measure('wireToRearDegrees',T.MathUtils.radToDeg(v.angleTo(edge)),0,.05)
  const bottom=a.y+u.y*depth(stock,a,u)
  const top=b.y-v.y*depth(cover,b,v.clone().negate())
  const bend=a.y+u.y*b.clone().sub(a).cross(v).z/u.clone().cross(v).z
  measure('bendFraction',(bend-bottom)/(top-bottom),.6,.72)
  // Return wire-local points so subsequent poses test movement relative
  // to the key, independent of the placement of that key in the piano.
  world.invert()
  return [a.applyMatrix4(world),b.applyMatrix4(world)]
}
// The original checking face has a fixed seat at full dip. Compare the
// actual cover centre and its orientation in action coordinates.
function checked(root){
  const face=root.getObjectByName('Backcheck').children.find(o=>
    o.material.name==='Synthetic buckskin'&&o.geometry.type==='RoundedBoxGeometry')
  const local=root.matrixWorld.clone().invert().multiply(face.matrixWorld)
  const target=V(462.99+.6*Math.cos(.475),104.25-.6*Math.sin(.475),0)
  measure('faceOffset',V().applyMatrix4(local).distanceTo(target),0,1e-8)
  assert(Math.abs(Math.atan2(local.elements[1],local.elements[0])+.475)<1e-8)
}
const pose=key=>({key,hammer:key*(1-check/blow),damper:key,velocity:0})
const section=createAction()
section.scene.updateMatrixWorld(true)
inspect(section.scene,solid(section.scene.getObjectByName('Spruce keystick').children[0]),0)
section.update(60,pose(1))
section.scene.updateMatrixWorld(true)
checked(section.scene.getObjectByName('Action carriage'))
section.dispose()

const front=new T.Group()
keyboard(front)
const keys=front.children.filter(o=>o.userData.key).map(o=>{
  const {midi,black}=o.userData.key,b=new T.Box3().setFromObject(o)
  return [midi,(b.min.z+b.max.z)/2,+black]
})
assert.equal(keys.length,88)
const row=sticks(keys),rank=createStackCompanion()
row.updateMatrixWorld(true)
for(const [i,[midi]] of keys.entries()){
  const {transform,impact}=register(i)
  const place=mm.clone().multiply(transform)
  rank.update(midi,pose(0))
  const ends=inspect(rank.root,solid(row.getObjectByName('Key stick '+midi)),1000*impact.z,place)
  const stem=rank.root.getObjectByName('Backcheck wire')
  const inKey=()=>rank.key.matrixWorld.clone().invert().multiply(stem.matrixWorld)
  const base=inKey()
  for(const t of [.25,.5,.75,1]){
    rank.update(midi,pose(t))
    const moved=inKey()
    for(const p of ends){
      const drift=p.clone().applyMatrix4(base).distanceTo(p.clone().applyMatrix4(moved))
      measure('slip',drift,0,1e-8)
    }
  }
  checked(rank.root)
}
rank.dispose()
console.log('Section and 88 backchecks',Object.fromEntries(Object.entries(ranges).map(([k,ab])=>[k,ab.map(v=>+v.toFixed(5))])))
