import {shiftMm,headScale,rankWidth} from './shift.mjs'
import * as T from 'three'
import { deformFelt } from './contact.mjs'
import { bracket } from './bracket.mjs'
import { shading } from './shade.mjs'
import { finishes } from './finish.mjs'
import { group } from './workshop.mjs'
import { keyboard,keyFittings } from './key.mjs'
import { hammer } from './hammer.mjs'
import { frameRails,stack } from './stack.mjs'
import { damperSystem } from './damper.mjs'
import { H,K,J,W,R,U,blow,capstan,linkage,turn,around,sub,keyLimit,extraBore } from './linkage.mjs'
import { keyMotion } from '../instrument/register.mjs'
import { stateAt,lastDamped } from './action.mjs'

function anchored(root,name,at) {
  const g=group(root,name,...at)
  g.mount=group(g,name+' fittings',-at[0],-at[1])
  return g
}
const view=(x,y,z,a,b,fov,aspect)=>({position:[x,y,z],target:[a,b,0],fov,aspect})
// Elapsed time and velocity can keep changing during a held key or
// between strokes. Only an identical rigid pose may reuse the frame.
// A contact sample deforms individual vertices and always redraws.
export function samePose(a,b) {
  return a&&a.midi===b.midi&&!a.impact&&!b.impact&&
    a.key===b.key&&a.hammer===b.hammer&&a.jackHold===b.jackHold&&
    a.damper===b.damper&&a.pedal===b.pedal&&
    a.soft===b.soft&&a.concert===b.concert
}

export function createAction() {
  const scene=new T.Scene()
  const m=finishes(scene), shade=shading(m)
  const root=group(scene,'Grand action')
  root.scale.setScalar(.001)
  const carriage=group(root,'Action carriage')
  const {key,head,update:move}=mechanism(carriage,m)
  head.children.find(o=>o.material===m.white).name='Felt crown'
  let compress,bore=0
  const under=anchored(root,'Underlever',U)
  const {white,sharp,guide}=keyboard(carriage,key.mount,m)
  frameRails(carriage,m)
  bracket(carriage,m)
  const lift=damperSystem(root,under.mount,m)
  const presets={
    side:view(.316,.198,.49,.396,.105,29.6,1.58),
    whole:view(.2,.225,.81,.283,.097,20.2,2.29),
    escapement:view(.245,.189,.208,.347,.103,24.7,1.36),
    hammer:view(.624,.187,.325,.433,.127,33.5,1.35),
    contact:view(.439,.226,.057,.461,.189,17.8,1.45),
    damper:view(.654,.208,.396,.505,.119,30,1.05)
  }
  const camera=new T.PerspectiveCamera(presets.side.fov,1.7,.002,5)
  camera.position.fromArray(presets.side.position);camera.lookAt(...presets.side.target)
  let l,note,active
  function update(midi,state){
    note=midi;active=state
    // Keep the wire in focus while changing the bore. The keyframe,
    // stack, wire guide and lower lever move as a complete section.
    if(bore!==extraBore(midi)){
      compress?.dispose()
      compress=null
      bore=extraBore(midi)
      root.position.y=-bore*.001
    }
    const impact=state.velocity===0?null:state.impact
    l=linkage(impact?{...state,hammer:1+impact.hammerMm/blow}:state)
    sharp.visible=[1,3,6,8,10].includes(midi%12)
    white.visible=!sharp.visible
    guide.position.x=sharp.visible?56:0
    move(midi,state,l)
    const wireSection=lift(midi,state,impact)
    // The action slides toward the treble, underneath fixed wires.
    const shifted=impact?.soft??state.soft
    carriage.position.z=shifted?shiftMm(impact?.concert??state.concert):0
    if(impact)compress??=deformFelt(head,m,bore)
    compress?.(impact,l.hammer,wireSection,carriage.position.z)
    shade(l,state,midi<=lastDamped,sharp.visible)
  }
  const point=(label,p,z=6,stationary=false)=>({
    label,position:[p[0]*.001,p[1]*.001+root.position.y,(z+(stationary?0:carriage.position.z))*.001]
  })
  function points(){
    return [
      point('Key',around([sharp.visible?96:29,sharp.visible?67:58],K,l.key)),
      point('Balance pin',[246,55],2),
      point('Capstan',around([capstan[0],53],K,l.key),4),
      point('Wippen',around([388,75],W,l.w)),
      point('Jack',turn([0,29],l.jack,l.jackPin),2.5),
      point('Let-off button',[309,88],4),
      point('Knuckle',l.bearing),
      point('Repetition lever',turn(sub([363,114],R),l.rep,l.repPin)),
      point('Hammer',turn([130,31+bore*.6],l.hammer,H)),
      point('Backcheck',around([471,96],K,l.key)),
      point('String',[419,191+bore],3,true),
      ...(note<=lastDamped?[point('Damper',[507,204+bore+active.damper*5],6,true),
        point('Underlever',around([526,47],U,under.rotation.z),6,true)]:[])
    ]
  }
  function dispose(){
    compress?.dispose()
    head.release()
    release(root,m)
    scene.environment.dispose()
    scene.clear()
  }
  update(60,stateAt(60,64,-1))
  return {scene,camera,presets,update,points,dispose}
}

function release(root,m){
  const geometries=new Set()
  root.traverse(child=>{if(child.geometry)geometries.add(child.geometry)})
  for(const geometry of geometries)geometry.dispose()
  const textures=new Set()
  for(const part of Object.values(m)){
    if(part.map)textures.add(part.map)
    if(part.bumpMap)textures.add(part.bumpMap)
    part.dispose()
  }
  for(const texture of textures)texture.dispose()
}

function mechanism(root,m){
  const key=anchored(root,'Key',K),w=anchored(root,'Wippen',W)
  const rep=anchored(root,'Balancier',R)
  const jack=group(root,'Jack',...J),shank=group(root,'Hammer',...H)
  const adjust=stack(root,w.mount,jack,rep.mount,m)
  const head=hammer(shank,m)
  function update(midi,state,l=linkage(state)){
    key.rotation.z=l.key
    w.rotation.z=l.w
    rep.position.set(...l.repPin,0);rep.rotation.z=l.rep
    jack.position.set(...l.jackPin,0);jack.rotation.z=l.jack
    shank.rotation.z=l.hammer
    head.fit(midi)
    head.scale.z=headScale(midi)
    adjust(l)
  }
  return {key,w,rep,jack,shank,head,update}
}

// Native-mm template for the instrument view. Share one template between
// notes, using matrixWorld after each update to populate instance transforms.
export function createStackCompanion() {
  const root=new T.Group(),m=finishes(null)
  const parts=mechanism(root,m)
  const catcher=anchored(root,'Check wire and catcher',K)
  keyFittings(parts.key.mount,m,catcher.mount)
  function update(midi,state,pivotsOnly=false) {
    parts.update(midi,state)
    // Seat the capstan at rest and the catcher at full dip. Both follow
    // the same rigid key around its local balance pin throughout travel.
    const {local,angle}=keyMotion(midi-21),q=angle*state.key
    parts.key.position.set(...around(K,local,q),0)
    parts.key.rotation.z=q
    catcher.position.set(...around(K,local,q-angle),0)
    catcher.rotation.z=keyLimit+q-angle
    // The full rank compresses lateral spacing of the wippens. Cancel
    // that scale at the hammer, whose working width must stay in mm.
    parts.head.scale.z/=rankWidth
    // Once batched, the rank reads just these pivots, the two extensible
    // spring segments (also direct children) and the head on the shank.
    // All their fixed descendants already have baked local transforms.
    if(pivotsOnly){
      for(const pivot of root.children)pivot.updateWorldMatrix(false,false)
      parts.head.updateWorldMatrix(false,false)
    }else root.updateMatrixWorld(true)
  }
  update(60,stateAt(60,64,-1))
  return {root,...parts,update,dispose:()=>{parts.head.release();release(root,m)}}
}
