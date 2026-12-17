import * as T from 'three'
import { group,box,cut,rod,wire,screw,bearing } from './workshop.mjs'
import { stringY, U,extraBore } from './linkage.mjs'
import { course } from '../instrument/piano/scale.mjs'
import { deformStrings } from './contact.mjs'
import { lastDamped } from './action.mjs'
import { damperHeads } from './damper-head.mjs'

export function damperSystem(frame,under,m) {
  const g=group(frame,'Damping system')
  const head=group(g,'Damper head and wire',507,stringY,0)
  const fitHead=damperHeads(head,m)
  const stem=rod(head,m.silver,[0,-112,6.94],[0,15.73,6.94],.85)
  stem.name='Damper wire'
  rod(head,m.iron,[0,14.24,4.4],[0,14.24,7.84],1.52).name='Damper eye'
  const post=group(head,'Damper post')
  wire(post,m.silver,[[0,-112,6.94],[0,-117,6.94],[0,-122,0],[0,-133,0]],.85)
  box(post,m.end,0,-132,0,9.73,17.28,10.76,.55)
  box(post,m.maple,0,-141.88,0,9,13,6.36,.53)
  screw(post,m,0,-131,5.6,2.26)
  // Threaded lead weights and the key-end tab on each underlever.
  cut(under,m.maple,[[482,45],[483.4,40.04],[488,37.7],[495,36.41],[554,43],[559,46],
    [559.3,55.14],[555,57.34],[489.2,50.65],[484.21,49.23]],11.12,0,.61)
  for(const x of [493.7,524,539.21]){
    const y=44.31+(x-493)*.106
    rod(under,m.end,[x,y,-5.64],[x,y,5.64],5.45)
    rod(under,m.lead,[x,y,-5.7],[x,y,5.7],4.77)
    rod(under,m.iron,[x,y,-5.76],[x,y,5.76],3.71)
  }
  bearing(under,m,507,46,11.46,1.61)
  bearing(under,m,...U,15.31,1.64)
  // Separate short sections of guide rail and upstop.
  box(g,m.walnut,570,98,-13,12,143,12,.9)
  box(g,m.maple,568.7,101,-13.7,7.5,140,13.55,.76)
  box(g,m.walnut,543,5.7,0,62,10.42,27,.93)
  box(g,m.end,555,3,0,86,4.8,29,.36)
  box(g,m.walnut,533,165.7,0,63,8.5,25,.92)
  box(g,m.green,507,169.98,6.94,4.8,.66,4.5,.28).name='Damper wire guide'
  box(g,m.hornbeam,540,157.73,0,47.8,7.3,24.85,.6)
  box(g,m.maple,544,69.85,0,45,6.7,22,.58)
  box(g,m.green,544,64.8,0,45,3.79,21.91,.62)
  box(g,m.walnut,566,36.64,0,17,53,13.46,.69)
  for(const z of [-6.48,6.48])cut(g,m.hornbeam,[[553,36],[553,54],[556,56],[562,56],[566,43],[566,36]],2.06,z,.56)
  box(g,m.maple,547,18,0,64,15.6,26,.97)
  box(g,m.green,533,27.58,0,35,3.89,21,.45)
  // The pedal tray swings about the underlever axis. Set its felt face
  // parallel to the bevelled lower edge, with the plank on the green stop.
  const tray=group(g,'Damper tray',...U)
  const bed=group(tray,'Tray bed',531.5-U[0],39.86-U[1])
  bed.rotation.z=Math.atan2(43-36.41,554-495)
  box(bed,m.end,0,-1.42-7.1/2,0,37.51,7.1,24,.6)
  box(bed,m.crimson,0,-1.42/2,0,37,1.42,20,.52)
  const liftAngle=lift=>-Math.asin(5*lift/(U[0]-507))
  screw(g,m,566,34,7.17,2.36)
  const strings=group(frame,'String course')
  // A section of the active speaking lengths. The wound scales get a real
  // continuous helix, wound around a slightly recessed cylindrical core.
  // Build one long copper winding and vary its draw range. Switching
  // through bass courses does not tessellate thousands of turns per note.
  const turns=640, segments=12, sides=7
  const axis=class extends T.Curve{
    getPoint(t,target=new T.Vector3()){
      const a=2*Math.PI*turns*t
      return target.set(t*turns*.45,.781*Math.cos(a),.781*Math.sin(a))
    }
  }
  const helix=new T.TubeGeometry(new axis(),turns*segments,.219,sides)
  const courses=Array.from({length:3},()=>{
    const core=rod(strings,m.string,[0,-.5,0],[0,.5,0],1,1,20)
    core.rotation.z=-Math.PI/2
    const wrapping=new T.Mesh(helix,m.copper)
    wrapping.name='Copper winding'
    strings.add(wrapping)
    return {core,wrapping}
  })
  const bend=deformStrings(strings,courses,helix)
  let selected,diameter,geometry
  function select(midi) {
    if(selected===midi)return
    selected=midi
    fitHead(midi)
    const extra=extraBore(midi)
    strings.position.y=extra
    post.position.y=-extra
    stem.position.y=(15.73-112-extra)/2
    stem.scale.y=1+extra/127.73
    const c=course(midi-21)
    const {count,radius,wound}=c
    const r=1000*(wound||radius),spacing=c.spacing*1000
    // The cutaway follows the centre wire. Wound unisons spread
    // continuously from the agraffe to the short bridge.
    const fan=(c.spread-c.pitch)/Math.hypot(c.x-c.end[0],c.y-c.end[1],c.z-c.end[2])
    geometry={count,radius:r,spacing,fan,wound:!!wound}
    diameter=2*r
    g.visible=under.visible=midi<=lastDamped
    const revolutions=Math.round(202/(r*.45))
    if(wound)helix.setDrawRange(0,revolutions*segments*sides*6)
    for(const [i,{core,wrapping}] of courses.entries()){
      core.visible=i<count
      wrapping.visible=!!wound&&core.visible
      if(!core.visible)continue
      const offset=i-(count-1)*.5,z=offset*spacing,slope=offset*fan
      core.rotation.y=wrapping.rotation.y=-Math.atan(slope)
      core.scale.set(wound?r*.87:r,202,wound?r*.87:r)
      core.position.set(383+101,stringY+r,z+22*slope)
      core.material=wound?m.bronze:m.string
      wrapping.scale.set(202/(.45*revolutions),r,r)
      wrapping.position.set(383,stringY+r,z-79*slope)
    }
  }
  return (midi,state,impact)=>{
    select(midi)
    bend(impact,geometry)
    head.position.y=stringY+extraBore(midi)+diameter+5*state.damper
    under.parent.rotation.z=liftAngle(state.damper)
    tray.rotation.z=liftAngle(state.pedal||0)
    return geometry
  }
}
