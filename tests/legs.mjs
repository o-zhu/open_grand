// Measure the authored surfaces, including the oblique caster orientations.
import * as T from 'three'
import {closed} from './solid.mjs'
import assert from 'node:assert/strict'
import {buildPiano} from '../src/instrument/piano.mjs'
import {rimClearance} from '../src/instrument/piano/case-plan.mjs'

const g=buildPiano()
g.updateMatrixWorld(true)
const V=(...xyz)=>new T.Vector3(...xyz)
const box=o=>new T.Box3().setFromObject(o,true)
const near=(actual,target,name)=>assert(Math.abs(actual-target)<1e-7,name+' '+actual+' vs '+target)
const all=(o,n)=>o.getObjectsByProperty('name',n)
const ray=new T.Raycaster(V(),V(0,1,0),0,.0003)
const pads=all(g,'Leg bearer')
const timber=g.getObjectsByProperty('isMesh',true).filter(o=>o.userData.brace||
  ['Laminated lining','Lining joint','Case'].includes(o.name))
const contact=(parts,x,y,z)=>{
  ray.ray.origin.set(x,y-.00015,z)
  const face=ray.intersectObjects(parts,false)[0]
  assert(face,'Missing bearing at '+[x,y,z])
  near(face.point.y,y,face.object.name)
  return face.object.name
}
const measured={}
function minimum(key,value,limit){
  assert(value>limit,key+' '+value)
  measured[key]=Math.min(measured[key]??Infinity,+(value*1000).toFixed(4))
}
// Moving the action or lifting away the foundation leaves the apron
// with the stationary keybed. Each step seats at its own timber datum.
const apron=g.getObjectByName('Keybed rear apron'),bearing=g.getObjectByName('Apron bearing')
const bearer=g.getObjectByName('Rear stay bearer'),heel=g.getObjectByName('Crossblock heel')
for(const o of [apron,bearing]){
  closed(o)
  assert.equal(o.userData.train,'bed')
}
near(box(apron).min.x,box(bearer).max.x,'Bearer joint')
near(box(apron).min.y,box(bearer).min.y,'Apron underside')
near(box(bearing).min.x,box(heel).max.x,'Heel return')
near(box(bearing).min.y,box(apron).max.y,'Apron step')
for(const [i,z]of [-.574,-.461,-.346,-.23,-.093].entries()){
  contact([heel],.842,box(apron).max.y,z)
  for(const x of [.91,.944]){
    contact([bearing],x,box(apron).max.y,z)
    assert.equal(contact(timber,x,box(bearing).max.y,z),'Soundboard brace '+(i+1))
  }
}
const supports=['Bass','Treble','Tail'].map(n=>g.getObjectByName(n+' support'))
for(const [j,leg]of supports.entries()){
  const {x,z}=leg.position,tail=j===2,y=tail?.652:.5975
  const get=name=>leg.getObjectByName(name),part=name=>box(get(name))
  const plate=get(tail?'Tail landing':'Front landing'),seat=get(tail?'Tail seat':'Front seat')
  const shaft=get(['Bass leg','Treble leg','Tail leg'][j])
  const socket=get('Socket block')
  closed(socket,1)
  const h=box(socket).min.y
  for(const rise of [.004,.034,.064]){
    const width=.078+rise*(.0852-.078)/.068
    for(const direction of [V(1,0,0),V(0,0,1)]){
      const origin=V(x,h+rise,z).addScaledVector(direction,-.060)
      const face=new T.Raycaster(origin,direction,0,.061).intersectObject(socket,false)[0]
      near(.060-face.distance,width/2,'Socket taper')
    }
  }
  const stack=[plate,seat,shaft,get('Ankle lip'),get('Socket block'),get('Mounting flange'),
    get('Race seam'),get('Swivel race'),get('Swivel bearing'),get('Swivel neck'),get('Fork deck')]
  near(box(leg).max.y,y,'Bearing datum')
  for(let i=1;i<stack.length;i++)near(box(stack[i]).max.y,box(stack[i-1]).min.y,stack[i].name)
  if(tail){
    closed(plate,2)
    // The curved front corners must still cover the whole leg seat.
    for(const dx of [-.061,0,.061])for(const dz of [-.236,0,.236])
      contact([plate],x+dx,box(seat).max.y,z+dz)
    const screws=all(leg,'Tail pad screw')
    assert.equal(screws.length,2)
    for(const [i,screw]of screws.entries()){
      screw.children.forEach(o=>closed(o))
      const p=screw.getWorldPosition(V()),end=box(screw).max.y
      near(end,y,'Tail screw length')
      // Check each slot and shoulder from below. The centre of the
      // pierced pad must be open through to the correct brace.
      const up=new T.Raycaster(p.clone().setY(.62),V(0,1,0),0,.033)
      assert.equal(up.intersectObject(plate,false).length,0)
      for(const dz of [-.004,0,.004]){
        up.ray.origin.copy(screw.localToWorld(V(0,-.001,dz)))
        const hit=up.intersectObject(screw,true)[0]
        assert.equal(hit.object.name,dz?'Pad screw head':'Pad screw body')
        near(hit.point.y,p.y+(dz?.00008:.00152),'Slot depth')
      }
      for(let k=0;k<24;k++){
        const dx=.0078*Math.cos(k*Math.PI/12),dz=.0078*Math.sin(k*Math.PI/12)
        up.ray.origin.set(p.x+dx,.62,p.z+dz)
        assert.equal(up.intersectObject(plate,false).length,0)
        assert.equal(up.intersectObject(screw,true).length,0)
        assert.equal(contact(timber,p.x+dx,end,p.z+dz),'Soundboard brace '+(i+2))
      }
    }
    // Contact on both radial braces, the lining and the rolled case.
    for(const t of [-.18,.15])assert.match(contact(timber,x-.039,y,z+t),/^Soundboard brace/)
    for(const t of [-.231,0,.231]){
      contact(timber,x,y,z+t)
      contact(timber,x+.049,y,z+t)
    }
    const {position}=plate.geometry.attributes,p=V()
    for(let k=0;k<position.count;k++){
      p.fromBufferAttribute(position,k).applyMatrix4(plate.matrixWorld)
      minimum('rimSetback',rimClearance(p.x,p.z),.009)
    }
  }else{
    const bearer=pads.find(o=>Math.sign(o.position.z)===Math.sign(z))
    const a=box(bearer),b=box(plate)
    for(const axis of ['x','z'])minimum('bearerInset',Math.min(b.min[axis]-a.min[axis],a.max[axis]-b.max[axis]),.0029)
    for(const dx of [-.257,0,.257])for(const dz of [-.062,.062])contact([bearer],x+dx,y,z+dz)
  }
  // The washer needs an entire flat annulus. Its head also has to fit
  // outside the widest part of the curved shoulder.
  const washers=all(leg,'Landing washer')
  assert.equal(washers.length,2)
  for(const washer of washers){
    const b=box(washer),p=b.getCenter(V()),a=box(shaft)
    minimum('washerToFlare',Math.max(b.min.x-a.max.x,a.min.x-b.max.x,b.min.z-a.max.z,a.min.z-b.max.z),.009)
    for(let k=0;k<24;k++){
      const t=k*Math.PI/12
      contact([tail?seat:plate],p.x+.0108*Math.cos(t),b.max.y,p.z+.0108*Math.sin(t))
    }
  }

  const fork=get('Brass caster'),wheels=all(fork,'Roller')
  const inverse=fork.matrixWorld.clone().invert()
  const bounds=o=>{
    const b=new T.Box3(),m=inverse.clone().multiply(o.matrixWorld)
    const {position}=o.geometry.attributes,p=V()
    for(let k=0;k<position.count;k++)b.expandByPoint(p.fromBufferAttribute(position,k).applyMatrix4(m))
    return b
  }
  assert.equal(wheels.length,2)
  const axle=bounds(get('Axle')),axis=axle.getCenter(V())
  near(axis.x,-.044,'Trail');near(axis.y,.045,'Hub')
  // The polygon bores must admit the axle all the way through. Test
  // distances to edges, including the midpoint between adjacent vertices.
  for(const o of fork.children)if(['Roller','Hub washer','Axle bushing'].includes(o.name)){
    const m=inverse.clone().multiply(o.matrixWorld),{index,attributes}=o.geometry
    const point=i=>V().fromBufferAttribute(attributes.position,index.getX(i)).applyMatrix4(m).sub(axis)
    const radius=axle.getSize(V()).x*.5
    let margin=Infinity
    for(let k=0;k<index.count;k++){
      const p=point(k),d=point(k%3===2?k-2:k+1).sub(p)
      const t=T.MathUtils.clamp(-(p.x*d.x+p.y*d.y)/(d.x*d.x+d.y*d.y||1),0,1)
      margin=Math.min(margin,Math.hypot(p.x+t*d.x,p.y+t*d.y)-radius)
    }
    minimum('axleInBore',margin,.00028)
  }
  for(const [i,wheel]of wheels.entries()){
    const wheelBox=bounds(wheel),cheek=bounds(all(fork,'Fork cheek')[i])
    const washer=bounds(all(fork,'Hub washer')[i])
    near(box(wheel).min.y,0,'Floor');near(wheelBox.max.y,.09,'Wheel')
    minimum('treadToDeck',part('Fork deck').min.y-wheelBox.max.y,.0029)
    minimum('wheelToFork',i?cheek.min.z-wheelBox.max.z:wheelBox.min.z-cheek.max.z,.00149)
    minimum('wheelToWasher',i?washer.min.z-wheelBox.max.z:wheelBox.min.z-washer.max.z,.00029)
  }
  // Conservative plane test for the whole released screw, shoe and handle.
  for(const o of fork.children)if(/^(Pressure|Brake|Handle)/.test(o.name))
    minimum(o.name==='Pressure screw'?'screwToTread':'brakeToTread',box(o).min.y-.09,.001)
  const stem=bounds(get('Caster stem')),flange=bounds(get('Mounting flange'))
  near(flange.max.y,.122,'Mounting height');near(flange.getSize(V()).x,.0615,'Flange diameter')
  near(stem.max.y,.172,'Insert height');near(bounds(get('Fork deck')).getSize(V()).z,.105,'Fork width')
  near(stem.getSize(V()).x,.0275,'Stem diameter')
  // Rays through the actual socket clear both ends of the stem.
  const up=new T.Raycaster(V(),V(0,1,0),0,part('Stem end').max.y-.115)
  for(let k=0;k<32;k++){
    const t=k*Math.PI/16
    up.ray.origin.set(x+.014*Math.cos(t),.115,z+.014*Math.sin(t))
    assert.equal(up.intersectObject(get('Socket block'),false).length,0)
  }
}
near(supports[0].position.x,supports[1].position.x,'Pair X')
near(supports[0].position.z,-supports[1].position.z,'Pair Z')
console.log('Leg clearances in mm',measured)
