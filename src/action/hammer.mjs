import * as T from 'three'
import {group,box,cut,rod,oval,bearing} from './workshop.mjs'
import {knuckle,radius,shank,crown,crownRadius,bassBore,extraBore} from './linkage.mjs'

// Keep the outer cheek and circular striking arc continuous with the
// inspection mesh used by the contact solver. On the cut faces a narrow
// band of underfelt follows the long taper of the hornbeam moulding.
// Dimensions in the plane of the shank. The arc covers the entire
// working stroke. A tangent shoulder draws the bass wool back in
// before the widest point. An uninterrupted semicircle here would
// make a nearly 41 mm wide bulb. Share this with the contact lens.
export function woolProfile(extra,inset){
  const r=crownRadius+extra-inset,y=crown-crownRadius
  const w=6.03-inset,a=extra?.486:Math.PI/2
  const x=r*Math.sin(a),h=y+r*Math.cos(a)
  const flank=extra?[
    [w,7.27+inset],[w+.54,13.25],[15.54-inset,23.6],[15.54-inset,34.7],
    [15.54-inset,43.4],[x+4.85*Math.cos(a),h-4.85*Math.sin(a)],[x,h]
  ]:[[w,7.27+inset],[w+.5,11.87],[r,y-7],[r,y]]
  return {r,y,a,flank}
}
function topFelt(extra) {
  const s=new T.Shape(),{r,y,a,flank}=woolProfile(extra,.60)
  s.moveTo(-flank[0][0],flank[0][1])
  for(let i=1;i<flank.length;i+=3){
    const [[x,p],[z,q],[v,t]]=flank.slice(i,i+3)
    s.bezierCurveTo(-x,p,-z,q,-v,t)
  }
  s.absarc(0,y,r,Math.PI/2+a,Math.PI/2-a,true)
  for(let i=flank.length-2;i>=2;i-=3)s.bezierCurveTo(...flank[i],...flank[i-1],...flank[i-2])
  s.closePath()
  return s
}
function core(felt,extra) {
  const s=new T.Shape()
  s.moveTo(-5.09,8.11)
  if(felt){
    s.bezierCurveTo(-4.28,15.27,-4.86,22.57+extra,-4.81,26.06+extra)
    s.bezierCurveTo(-4.76,30.5+extra,-2.87,35.24+extra,0,35.24+extra)
    s.bezierCurveTo(2.87,35.24+extra,4.76,30.5+extra,4.81,26.06+extra)
    s.bezierCurveTo(4.86,22.57+extra,4.28,15.27,5.09,8.11)
  }else{
    s.bezierCurveTo(-4.13,15,-2.8,32.83+extra,0,32.83+extra)
    s.bezierCurveTo(2.8,32.83+extra,4.13,15,5.09,8.11)
  }
  s.closePath()
  return s
}
export function hammer(parts,m) {
  rod(parts,m.hornbeam,[3,0,0],[shank+1.1,0,0],2.72,2.48,32,'Hammer shank')
  for(const sign of [-1,1]) {
    cut(parts,m.maple,[[-3.98,-1.2],[-2.15,-3.22],[8.52,-3.22],[11,-2.33],[11,2.37],
      [7.33,3.88],[-2.1,3.88],[-3.98,2]],2.4,sign*4.57,.36)
    rod(parts,m.wine,[0,0,sign*5.73],[0,0,sign*5.98],2.32)
  }
  bearing(parts,m,0,0,12.06,1.06)
  // Insert and rolled leather knuckle. Narrower core is visible on edge.
  const kn=group(parts,'Knuckle',knuckle,-7.2)
  box(kn,m.end,0,4.4,0,1.9,7.74,10,.18)
  for(const [r,z,mat] of [[radius,5.65,m.hide],[radius-.78,5.7,m.leather],[radius-1.12,5.77,m.white]]){
    rod(kn,mat,[0,0,-z],[0,0,z],r,r,36)
  }
  box(kn,m.graphite,0,1.25,0,1.69,5.1,11.68,.21)
  box(kn,m.graphite,0,2.54,0,1.36,5.25,11.76,.1)
  // Both sets share the drilled tail and the relieved backcheck face.
  const head=group(parts,'Hammer head',shank,0,0)
  const tail=new T.Shape()
  tail.moveTo(-4.52,-19)
  tail.lineTo(-1.8,-24.8);tail.lineTo(3.83,-24.8)
  tail.bezierCurveTo(6.2,-11,4.36,0,5.31,10)
  tail.lineTo(5.65,18);tail.lineTo(-5.33,18);tail.lineTo(-5.24,6)
  tail.bezierCurveTo(-4.2,-1,-6.65,-14,-4.52,-19)
  cut(head,m.moulding,tail,10.45,0,.24)
  const profiles=(holder,h)=>[
    cut(holder,m.white,topFelt(h),10.71,0,.60,'Felt crown',.08),
    cut(holder,m.underfelt,core(true,h),10.96,0,.14),
    cut(holder,m.moulding,core(false,h),11.16,0,.14)
  ]
  const shells=profiles(head,0)
  const plain=shells.map(o=>o.geometry)
  const bass=profiles(new T.Group(),bassBore).map(o=>o.geometry)
  let selected=plain
  head.fit=midi=>{
    const next=extraBore(midi)?bass:plain
    if(next===selected)return
    for(const [i,part] of shells.entries())part.geometry=next[i]
    selected=next
  }
  head.release=()=>{for(const geo of selected===plain?bass:plain)geo.dispose()}
  for(const sign of [-1,1]){
    const z=sign*5.66
    for(const x of [-3.11,3.11]){
      rod(head,m.lead,[x,11,z-sign*.31],[x,11,z],.51)
      oval(head,m.silver,x,11,z,.45,.45,.14)
    }
    rod(head,m.iron,[-3.11,11,z],[3.11,11,z],.31)
  }
  rod(head,m.end,[4.6,0,0],[5.56,0,0],2.32)
  return head
}
