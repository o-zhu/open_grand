// Exercise the full-width action in metres, with the side mechanism in mm.
// Uses the baked action light data from sh tools/instrument-bake.sh.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import {around,blow,capstan,crown,dip,H,K,radius,roller,shank,trigger,W,wippenAngle} from '../src/action/linkage.mjs'
import {createStackCompanion} from '../src/action/scene.mjs'
import {stateAt,strike} from '../src/action/action.mjs'
import {createInstrument} from '../src/instrument/scene.mjs'
import {keyPlan} from '../src/instrument/keyframe.mjs'
import {headBank} from '../src/instrument/rank.mjs'
import {balanceHeight,keyMotion,keyPivots,register} from '../src/instrument/register.mjs'
import {railLine,sections} from '../src/instrument/hammer-frame.mjs'
import {course,surveyBridge,surveyFront} from '../src/instrument/piano/scale.mjs'
import {dampers} from '../src/instrument/piano/dampers.mjs'
import {duplex} from '../src/instrument/piano/duplex.mjs'

const v=(...xyz)=>new T.Vector3(...xyz)
const mm=x=>+(1000*x).toFixed(5)
const near=(a,b,e,what)=>assert(Math.abs(a-b)<e,what+'  '+a+' vs '+b)
async function decoded(){
  const old=globalThis.fetch
  try{
    globalThis.fetch=async path=>new Response(readFileSync(new URL('../assets/'+path,import.meta.url)))
    return await createInstrument({extensions:{has:()=>false},domElement:{clientHeight:742}})
  }finally{globalThis.fetch=old}
}
const action=await decoded(),{keys,scene}=action
for(const name of ['Rails','Action frame','Key sticks','action Hammer head','action Bass head']){
  const object=scene.getObjectByName(name)
  const {tags}=object.geometry.attributes
  const table=object.material.uniforms.materialMap.value.image
  let lo=1,hi=0
  for(let i=0;i<tags.count;i++){
    const z=tags.getZ(i)
    const light=tags.getX(i)>=256?table.data[4*(table.width+z)+1]:z
    lo=Math.min(lo,light);hi=Math.max(hi,light)
  }
  assert(lo>0&&hi<1&&hi-lo>.35,'Missing action lighting on '+name)
}
const pose=(name,i)=>{
  const m=new T.Matrix4()
  const bank=name==='Hammer head'?headBank(scene,i):scene.getObjectByName('action '+name)
  bank.getMatrixAt(i-bank.userData.first,m)
  return m
}
const frames=keys.map((_,i)=>register(i))
const boreAt=i=>i<20?54.35:48
const rest=[],wires=[],survey=[]
let maxLength=0,peakError=0,railError=0
for(const [i,{impact}]of frames.entries()){
  const c=course(i),a=surveyFront(i),b=surveyBridge(i),dx=c.x-a
  if(i>=20)near(c.end[0]-b[0],dx,1e-15,'Both bearings move together')
  else assert(dx-(c.end[0]-b[0])>.00013&&dx-(c.end[0]-b[0])<.00022,'Adjustment for bass rise')
  const felt=headBank(scene,i).geometry.attributes.position
  assert.deepEqual(c.end.slice(1),b.slice(1))
  const m=pose('Hammer head',i),p=v()
  let high=-Infinity
  for(let k=0;k<felt.count;k++){
    p.fromBufferAttribute(felt,k).applyMatrix4(m)
    high=Math.max(high,p.y)
  }
  rest.push(high)
  survey.push(a+(b[0]-a)*c.at)
  peakError=Math.max(peakError,Math.abs(impact.y-high-.001*blow))
  const line=railLine(i,impact.z)
  railError=Math.max(railError,Math.abs(line.x-impact.x))
  near(impact.y-.001*(boreAt(i)-crown),line.y,.00024,'Rail elevation')
  for(let j=0;j<c.count;j++){
    const h=j-(c.count-1)*.5,r=c.wound||c.radius
    const start=v(c.x,c.y,c.z+h*c.pitch),end=v(...c.end)
    end.z+=h*c.spread
    const oldLength=Math.hypot(b[0]-a,(i<20?.871:c.y)-b[1],end.z-start.z)
    maxLength=Math.max(maxLength,Math.abs(oldLength-start.distanceTo(end)))
    wires.push({start,end,r,i,j,box:new T.Box3().setFromPoints([start,end]).expandByScalar(r+.04)})
  }
}
assert.equal(wires.length,243)
assert(maxLength<1e-15&&railError<.00130&&peakError<.00041)
const bassStep=rest[19]-rest[20],stackStep=frames[19].stackY-frames[20].stackY
near(bassStep,.0095,.00004,'Rest line across E2–F2')
near(stackStep,.00315,.00004,'Stack step after boring')
const bedGauge=frames.map(({impact})=>impact.y-.679)
near(bedGauge[19],.0254*8,.00005,'E2 bed to wire')
near(bedGauge[20],.0254*7.625,.0001,'F2 bed to wire')
const banks=sections.map(([first,last])=>{
  const ys=rest.slice(first,last+1),rise=Math.max(...ys)-Math.min(...ys)
  assert(rise<(first?.00027:.0014),'Uneven bank')
  for(let i=first;i<last;i++){
    const a=frames[i].impact,b=frames[i+1].impact,pitch=b.z-a.z
    assert(a.x>b.x&&a.x-b.x<.0019&&pitch>.013&&pitch<.015,'Plateau or jog at '+(i+21))
  }
  const step=first?frames[first].impact.x-frames[first-1].impact.x:0
  assert(Math.abs(step)<.00531)
  return {keys:[first+1,last+1],oldStep:mm(first?survey[first]-survey[first-1]:0),step:mm(step),crestRange:mm(rise)}
})

// Gauge the actual packed key covers from below. The front and balance
// punchings are in the separate sliding frame. Sample them off the pins.
function keyboardGauge(){
  const row=scene.getObjectByName('keys'),frame=scene.getObjectByName('Action frame')
  const {position,tags}=row.geometry.attributes
  const read=(o,x,z,up=false)=>{
    const probe=new T.Raycaster(v(x,up?.70:.79,z),v(0,up?1:-1,0),0,.1)
    const hit=probe.intersectObject(o,false)[0]
    assert(hit,'Missing '+o.name+' at '+[x,z])
    return hit.point.y
  }
  const limits=keys.map(()=>new T.Box3()),noses=[],p=v()
  let shoulder=0,sharpFront=Infinity,edge=Infinity,lipLow=Infinity
  const felt=new T.Box3(),board=scene.getObjectByName('board').geometry.attributes
  for(let j=0;j<board.tags.count;j++)if(board.tags.getY(j)===36){
    p.fromBufferAttribute(board.position,j)
    if(Math.abs(p.x-.201)<.003&&Math.abs(p.y-.7525)<.003)felt.expandByPoint(p)
  }
  near(felt.min.x,.19936,.000006,'Felt projection')
  near(felt.max.x,.20250,.000006,'Felt mounting')
  for(let j=0;j<position.count;j++){
    const i=tags.getW(j)-128-21
    assert(i>=0&&i<88,'Missing key motion tag')
    const {pivot,angle}=keyMotion(i),{x,y}=p.fromBufferAttribute(position,j)
    limits[i].expandByPoint(p)
    // A vertex reaches minimum X as it passes the pivot height
    // or at full stroke if the entire point stays above the pivot.
    const t=Math.min(angle,Math.atan2(y-balanceHeight,pivot-x))
    const [u,h]=around([x,y],[pivot,balanceHeight],t)
    edge=Math.min(edge,u)
    if(keys[i][2])sharpFront=Math.min(sharpFront,u)
    else if(x<.1)shoulder=Math.max(shoulder,x)
    if(x<.036)lipLow=Math.min(lipLow,h)
  }
  assert(sharpFront-shoulder>.00035&&edge>.0333&&lipLow>.7346)
  const gauge=.679+.0254*(2+19/32)
  let stop=Infinity,neighbour=Infinity
  const stock=scene.getObjectByName('Key sticks')
  let balanceError=0,frontError=0,dipError=0,shim=0,clear=Infinity
  for(const [i,plan]of keyPlan(keys,frames).entries()){
    const [,z,sharp]=keys[i],{angle,pivot}=keyMotion(i),b=limits[i]
    assert(Math.max(-b.min.z,b.max.z)+.00255<.618,'Cheek at '+plan.midi)
    clear=Math.min(clear,sharp?felt.min.x-b.max.x:felt.min.y-b.max.y)
    const x=sharp?.116:.060,u=plan.centre(plan.balance)*.001
    const washer=read(frame,x,z+.003)
    near(read(frame,x,z+.0101),washer,.000001,'Front felt width')
    const a=plan.centre(234.85)*.001
    stop=Math.min(stop,read(frame,.23485,a,true)-read(stock,.23485,a))
    const [x0,y0]=around([x,washer],[pivot,balanceHeight],-angle)
    frontError=Math.max(frontError,Math.abs(read(row,x0,z+.003,true)-y0))
    const support=read(frame,pivot,u+.003)
    shim=Math.max(shim,support-balanceHeight)
    balanceError=Math.max(balanceError,Math.abs(support-read(stock,pivot,u+.003,true)))
    assert(support-read(frame,pivot+.003,u+.002)>.001,'Rounded balance bearing')
    if(sharp){
      // The wide rear punching projects under two naturals. Lower both
      // neighbours fully and check that they miss the sharp's felt.
      for(const k of [-1,1]){
        const m=keyMotion(i+k),p=z+k*.008
        const [a,b]=around([x,read(frame,x,p)],[m.pivot,balanceHeight],-m.angle)
        neighbour=Math.min(neighbour,read(row,a,p,true)-b)
      }
      // At a common station on either side of the opening the naturals
      // give the local datum for the 1/2 inch sharp height.
      const side=d=>read(row,.130,z+d*.008)
      const top=read(row,.130,z)
      near(top-(side(-1)+side(1))/2,.0127,.000044,'Sharp height')
      const rise=.0254/32*(1-(z/keys.at(-1)[1])**2)
      near(top,gauge+.0035+.0127+rise,.000006,'Sharp crown')
    }else{
      const lip=b.min.x+.00159,top=read(row,lip,z)
      const low=read(row,lip,z,true)
      near(top-low,.0035,.000011,'Cover')
      const end=around([lip,top],[pivot,balanceHeight],angle)
      dipError=Math.max(dipError,Math.abs(top-end[1]-.001*dip))
      noses.push(low)
    }
  }
  assert.equal(noses.length,52)
  for(const [j,h]of noses.entries()){
    const rise=.0254/32*(1-((j-25.5)/25.5)**2)
    near(h,gauge+rise,.000006,'Natural '+j)
  }
  assert(clear>.00057&&frontError<.000006&&balanceError<.000001&&dipError<.000001)
  assert(shim>.00035&&shim<.00036)
  assert(stop>.00015&&stop<.001&&neighbour>.00085,'Free stroke under stop and over adjacent felt')
  return {rise:mm(Math.max(...noses)-noses[0]),edge:mm(edge),lipLow:mm(lipLow),
    stop:mm(stop),neighbour:mm(neighbour),sharpCorner:mm(sharpFront-shoulder),felt:mm(clear),shim:mm(shim),
    frontError:mm(frontError),balanceError:mm(balanceError),dipError:mm(dipError)}
}
const keyboardMm=keyboardGauge()

// Probe the slot in the moving repetition lever from inside. Check the
// actual leading face of the jack against both ends of the undercut.
function slotGauge(){
  const donor=createStackCompanion(),deck=donor.rep.mount,probe=new T.Raycaster()
  const distance=(mesh,p,d)=>{
    probe.set(p.applyMatrix4(deck.matrixWorld),d.transformDirection(deck.matrixWorld))
    return probe.intersectObject(mesh,true)[0]?.distance??Infinity
  }
  near(130-distance(deck,v(345,130,4.2),v(0,-1,0)),roller(0)[1]-radius,.0001,'Knuckle shelf')
  const rows=[118.87,121.35,123.9].map(y=>[y,339-distance(deck,v(339,y,0),v(-1,0,0))])
  let gap=Infinity
  for(const velocity of [1,80,127]){
    const {delay}=strike(60,velocity)
    for(let i=0;i<=64;i++){
      const t=i<32?delay*i/32:delay+(i-32)*.004
      donor.update(60,stateAt(60,velocity,t,delay+.035))
      for(const [y,face]of rows){
        const x=325+distance(donor.jack,v(325,y,0),v(1,0,0))
        assert(Number.isFinite(x+face),'Incomplete jack or slot')
        gap=Math.min(gap,x-face)
      }
    }
  }
  donor.dispose()
  assert(gap>.5,'Jack touches front of repetition slot')
  return +gap.toFixed(4)
}
const slotMm=slotGauge()

// The key, capstan and backcheck use two anchor groups to seat opposite
// ends of their arcs. Test the resulting transforms, including float32
// truncation, against a single rigid rotation about each balance pin.
let heel=0,contact=0
for(let i=0;i<88;i++){
  const {local,pivot,angle}=keyMotion(i)
  near(keyPivots[2*i],pivot,2e-8,'Shader pivot')
  near(keyPivots[2*i+1],angle,2e-9,'Shader angle')
  for(let j=0;j<=128;j++){
    const t=j/128
    const center=around([capstan[0],capstan[1]-5.5],local,angle*t)
    const gap=around(center,W,-wippenAngle(t))[1]-capstan[1]+5.5
    heel=Math.max(heel,Math.abs(gap)*.001)
  }
}
assert(heel<.000010,'Capstan slips off heel')
const atRest=frames.map((_,i)=>pose('Check wire and catcher',i))
for(const t of [0,.35,.64,trigger,1]){
  action.update(new Map(keys.map(([m])=>[m,{key:t,hammer:t,jackHold:-1}])),false,0)
  for(const [i,{impact,transform}]of frames.entries()){
    const {local,pivot,angle}=keyMotion(i)
    const cap=v(capstan[0]-K[0],capstan[1]-K[1],0).applyMatrix4(pose('Key',i))
    const target=v(...around(capstan,local,angle*t),0).applyMatrix4(transform)
    near(cap.distanceTo(target),0,1e-7,'Capstan mounting')
    const from=v(217,0,0).applyMatrix4(atRest[i])
    const check=v(217,0,0).applyMatrix4(pose('Check wire and catcher',i))
    near(check.distanceTo(v(...around([from.x,from.y],[pivot,balanceHeight],angle*t),from.z)),0,1e-7,'Check mounting')
    if(t===1){
      const tip=v(0,boreAt(i),0).applyMatrix4(pose('Hammer head',i))
      const bore=v(shank,0,0).applyMatrix4(pose('Hammer',i))
      near(bore.distanceTo(tip),.001*boreAt(i),1e-7,'Bore')
      near(bore.distanceTo(v(...H,0).applyMatrix4(transform)),.001*shank,1e-7,'Shank')
      contact=Math.max(contact,tip.distanceTo(impact))
    }
  }
}
assert(contact<1e-7)
// From directly overhead, touch the exposed wood behind each key. A
// horizontal ray skims the top at rest and clears the row at full dip.
const sticks=scene.getObjectByName('Key sticks'),plan=keyPlan(keys,frames)
const caster=new T.Raycaster(),pressed=new Map(keys.map(([m])=>[m,{key:1,hammer:0,jackHold:-1}]))
const touch=(p,d)=>{caster.set(p.add(sticks.position),d);return action.pick(caster)}
const views=['exploded','regulation']
for(const view of views){
  assert(action.presets[view],view+' camera')
  action.setOpenwork(true,view)
  for(const name of ['keys','Key sticks','Rails','Action frame','action Hammer head'])
    assert(scene.getObjectByName(name).visible,view+' '+name)
  if(view==='regulation')for(const name of ['strings','dampers','case','backaction','ground'])
    assert(!scene.getObjectByName(name).visible,'Unexpected '+name+' on bench')
  for(const [soft,concert]of [[false,false],[true,true],[true,false]]){
    action.update(new Map(),false,0,{soft,concert})
    near(sticks.position.z,soft?(concert?.001:.00255):0,1e-12,'Action shift')
    if(view==='regulation')for(let i=0;i<88;i++){
      const tip=v(0,boreAt(i),0).applyMatrix4(pose('Hammer head',i))
      tip.y+=.025
      assert.equal(touch(tip,v(0,-1,0)),i+21,'Hammer pick '+(i+21))
    }
    const side=()=>touch(v(.235,.7417,-.78),v(0,0,1))
    assert.equal(side(),21)
    action.update(pressed,false,0,{soft,concert})
    assert.equal(side(),null)
    for(const p of plan){
      const x=around([.26,.742],[p.balance*.001,balanceHeight],p.angle)[0]
      const hit=touch(v(x,.98,p.centre(260)*.001),v(0,-1,0))
      assert.equal(hit,p.midi,view+' keystick '+p.midi)
    }
  }
  sticks.visible=false
  assert.equal(touch(v(.26,.98,plan[0].centre(260)*.001),v(0,-1,0)),null,'Hidden sticks')
  sticks.visible=true
}


// Separation at the overstringing. Treat the entire copper course as
// wound, a conservative radius near both bearings. A point on a finite
// segment is closest to one triangle at a face, an edge or an endpoint.
const line=new T.Line3(),ray=new T.Ray(),triangle=new T.Triangle()
const p=v(),q=v(),delta=v(),work=v()
function pointEdge(x,a,b){return line.set(a,b).closestPointToPoint(x,true,work).distanceTo(x)}
function edgeEdge(a,b,c,d){
  p.subVectors(b,a);q.subVectors(d,c);delta.subVectors(c,a)
  const pp=p.dot(p),pq=p.dot(q),qq=q.dot(q),dp=p.dot(delta),dq=q.dot(delta)
  const den=pp*qq-pq*pq
  if(den>1e-24){
    const x=(qq*dp-pq*dq)/den,y=(pq*dp-pp*dq)/den
    if(x>=0&&x<=1&&y>=0&&y<=1)return delta.addScaledVector(p,-x).addScaledVector(q,y).length()
  }
  return Math.min(pointEdge(a,c,d),pointEdge(b,c,d),pointEdge(c,a,b),pointEdge(d,a,b))
}
function meshGap({start,end,r},o){
  const {index,attributes:{position}}=o.geometry,{a,b,c}=triangle
  const vertex=(v,k)=>v.fromBufferAttribute(position,index?index.getX(k):k).applyMatrix4(o.matrixWorld)
  ray.set(start,p.subVectors(end,start).normalize())
  let best=Infinity
  for(let j=0;j<(index?.count??position.count);j+=3){
    vertex(a,j);vertex(b,j+1);vertex(c,j+2)
    if(ray.intersectTriangle(a,b,c,false,work)&&work.distanceToSquared(start)<=end.distanceToSquared(start))return -r
    best=Math.min(best,start.distanceTo(triangle.closestPointToPoint(start,work)),
      end.distanceTo(triangle.closestPointToPoint(end,work)),
      edgeEdge(start,end,a,b),edgeEdge(start,end,b,c),edgeEdge(start,end,c,a))
  }
  return best-r
}
const field=new T.Group()
dampers(field);duplex(field)
const heads=field.children.filter(o=>o.userData.damper>=41)
const pins=field.children.filter(o=>o.userData.bridgePin?.midi>=41)
const copper=wires.filter(w=>w.i<20),plain=wires.filter(w=>w.i>=20)
let crossing=Infinity,pin=Infinity,raised=Infinity
for(const o of heads)o.position.y+=.005
field.updateMatrixWorld(true)
for(const w of copper){
  for(const u of plain)crossing=Math.min(crossing,edgeEdge(w.start,w.end,u.start,u.end)-w.r-u.r)
  for(const o of pins)if(w.box.intersectsBox(new T.Box3().setFromObject(o)))pin=Math.min(pin,meshGap(w,o))
  for(const o of heads)if(w.box.intersectsBox(new T.Box3().setFromObject(o)))
    o.traverse(child=>{if(child.isMesh)raised=Math.min(raised,meshGap(w,child))})
}
assert([crossing,pin,raised].every(Number.isFinite)&&crossing>.0095&&pin>.0165&&raised>.003)

// At impact check each felt against every other course. Preserve the
// changing Z offset but put the head in plate-local coordinates.
const otherWire=[],touchWire=[]
const padding=.003+Math.max(...wires.map(w=>w.r))
const sample={geometry:null,matrixWorld:new T.Matrix4()}
action.setOpenwork(true,'hammers')
for(const shift of [0,1,2.55]){
  action.update(new Map(keys.map(([m])=>[m,{key:1,hammer:1,jackHold:-1}])),false,0,{soft:shift>0,concert:shift===1})
  scene.updateMatrixWorld(true)
  let gap=Infinity,struck=0,error=0,miss=Infinity
  for(let i=0;i<88;i++){
    const m=sample.matrixWorld
    const head=headBank(scene,i)
    sample.geometry=head.geometry
    if(!head.geometry.boundingBox)head.geometry.computeBoundingBox()
    head.getMatrixAt(i-head.userData.first,m)
    m.premultiply(head.matrixWorld)
    m.elements[13]-=.031
    // The expanded box admits every wire within 3 mm of the felt.
    const box=head.geometry.boundingBox.clone().applyMatrix4(m).expandByScalar(padding)
    for(const w of wires){
      // Test whole wire segments against the actual placed, bevelled
      // felt. The long stop omits only wire zero of each trichord.
      if(w.i===i){
        const d=meshGap(w,sample)
        if(shift===2.55&&w.j===0&&course(i).count===3)miss=Math.min(miss,d)
        else{
          error=Math.max(error,Math.abs(d))
          struck++
        }
        continue
      }
      ray.set(w.start,p.subVectors(w.end,w.start).normalize())
      if(!box.containsPoint(w.start)&&(!ray.intersectBox(box,work)||
        work.distanceToSquared(w.start)>w.start.distanceToSquared(w.end)))continue
      gap=Math.min(gap,meshGap(w,sample))
    }
  }
  assert.equal(struck,shift===2.55?168:243)
  assert(error<.000003&&miss>.00030,'Crown seating at '+shift+' mm shift')
  touchWire.push({shift,struck,error:mm(error),miss:miss<Infinity?mm(miss):null})
  assert(gap>.00050&&gap<.003,'Neighbouring wire clearance at '+shift+' mm shift')
  otherWire.push(mm(gap))
}
action.dispose()
console.log(JSON.stringify({views,banksMm:banks,keyboardMm,slotMm,mm:{touchWire,otherWire,bassStep:mm(bassStep),stackStep:mm(stackStep),
  gauge:[0,19,20,87].map(i=>mm(bedGauge[i])),railError:mm(railError),peakError:mm(peakError),heel:mm(heel),
  crossing:mm(crossing),pin:mm(pin),raised:mm(raised)},metres:{maxLength,contact}},null,2))
