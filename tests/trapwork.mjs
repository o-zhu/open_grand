// Run after the bake. --gpu also reads back the actual WebGL2 vertex
// shader in Chrome. No server, external resources or image comparison.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import {createInstrument} from '../src/instrument/scene.mjs'
import {solidVertex} from '../src/instrument/finish.mjs'
import {buildPiano} from '../src/instrument/piano.mjs'
import {ports} from '../src/instrument/piano/trap-motion.mjs'
import {boardFront,boardTop,glue} from '../src/instrument/piano/board-plan.mjs'
import {damperPickup} from '../src/action/action.mjs'
import {damperLift} from '../src/action/pedals.mjs'

const near=(a,b,tol,what)=>assert.ok(Math.abs(a-b)<tol,what+' expected '+b+' got '+a)
const mm=x=>+(1000*x).toFixed(5)
const V=(...v)=>new T.Vector3(...v)
const bounds=o=>new T.Box3().setFromObject(o,true)
const center=o=>bounds(o).getCenter(V())
const meshes=g=>{const list=[];g.traverse(o=>{if(o.isMesh)list.push(o)});return list}
const stats={}
const saved=globalThis.fetch
let app
try{
  globalThis.fetch=async path=>new Response(readFileSync(new URL('../assets/'+path,import.meta.url)))
  app=await createInstrument({extensions:{has:()=>false},domElement:{clientHeight:742}})
}finally{globalThis.fetch=saved}
const scenePart=name=>app.scene.getObjectByName(name)
const piano=buildPiano()
piano.updateMatrixWorld(true)
const source=meshes(piano),named=name=>source.filter(o=>o.name===name)
const families=['bed','pedals','backaction']
const markers=(v,tag)=>[tag,...v.toArray().map(x=>Math.round(x*1e5))].join('/')
for(const name of families){
  // Compare *all* distinct vertices and motion assignments with the
  // 10 μm packed coordinates. Catch stale tags even if counts match.
  const {position,tags}=scenePart(name).geometry.attributes
  const shipped=new Set(),point=V(),authored=new Set()
  for(let i=0;i<position.count;i++)shipped.add(markers(point.fromBufferAttribute(position,i),tags.getW(i)))
  for(const o of source.filter(o=>o.userData.train===name)){
    const [mode,id]=o.userData.motion??[0,0]
    const pos=o.geometry.getAttribute('position')
    for(let i=0;i<pos.count;i++){
      const k=markers(point.fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld),128*mode+id)
      assert.ok(shipped.has(k),name+' '+o.name+' missing at '+k)
      authored.add(k)
    }
  }
  assert.equal(shipped.size,authored.size)
  stats[name+'Positions']=shipped.size
}

// Cast through the *shipped* keybed from just below the mechanisms.
// An uncut finish layer would close the opening even with a bored upper rail.
const bed=scenePart('bed')
const hit=(o,x,y,z,down=false,distance=.2)=>{
  const ray=new T.Raycaster(V(x,y,z),V(0,down?-1:1,0),0,distance)
  return ray.intersectObject(o,false)[0]?.point.y
}
for(const {x,z,r,name} of ports){
  assert.equal(hit(bed,x,.52,z),undefined,name)
  for(let j=0;j<36;j++){
    const u=Math.cos(j*Math.PI/18),v=Math.sin(j*Math.PI/18)
    const at=(radius,down)=>hit(bed,x+u*radius,down?.71:.52,z+v*radius,down)
    assert.equal(at(r-.00015,false),undefined,name+' blocked')
    near(at(r+.0002,false),.63455,.00001,name+' underside')
    near(at(r+.0002,true),.679,.00001,name+' top')
  }
}
const plugs=named('Maple plug')
assert.equal(plugs.length,15)
const frame=scenePart('Action frame')
// The rails mesh in the browser may be batched. Identify all 15
// glides by their actual contact rings on the underside of the frame.
const rails=frame.geometry.getAttribute('position')
let minBearing=Infinity
for(const plug of plugs){
  const p=center(plug)
  near(bounds(plug).max.y,.679,1e-7,'Plug bearing height')
  let count=0
  for(let i=0;i<rails.count;i++){
    const q=V().fromBufferAttribute(rails,i)
    if(Math.abs(q.y-.679)>.00001||Math.abs(q.x-p.x)>.008||Math.abs(q.z-p.z)>.009)continue
    count++
    for(const shift of [0,.00255]){
      const d=Math.hypot(q.x-p.x,q.z+shift-p.z)
      minBearing=Math.min(minBearing,.0102*Math.cos(Math.PI/24)-d)
    }
  }
  assert.ok(count>=8,'No matching foot at '+p.toArray())
}
assert.ok(minBearing>.0019)
stats.glideMarginMm=mm(minBearing)

// Locate each turn of the return spring from the shipped vertices,
// then cast through the matching face of the maple runner.
const toes=[[],[]],clamp=[],spring=bed.geometry.attributes
for(let i=0;i<spring.position.count;i++){
  if(spring.tags.getW(i)!==16*128)continue
  const p=V().fromBufferAttribute(spring.position,i)
  if(Math.abs(p.x-.490)<.0121)clamp.push(p)
  else toes[Number(p.x>.490)].push(p)
}
assert.ok(clamp.length&&toes.every(row=>row.length>30))
const ends=toes.map(row=>{
  const p=row.reduce((a,b)=>a.z<b.z?a:b)
  const r=new T.Raycaster(V(p.x,.686,.7075),V(0,0,-1),0,.02)
  const hit=r.intersectObject(frame,false)[0]
  near(hit.point.z,p.z,.000006,'Frame return seat')
  return {vertices:row,z:hit.point.z,x:hit.point.x}
})
stats.returnSpanMm=mm(ends[1].x-ends[0].x)

// The independent key tails reach the posts only through covered pads.
// Every wire has a real lower seat and slides in its drilled barrel.
const bends=named('Damper wire bend'),barrels=named('Damper wire barrel')
const arms=named('Underlever body'),tabs=named('Sostenuto tab')
for(const list of [arms,tabs,bends,barrels,named('Top post')])assert.equal(list.length,71)
assert.equal(named('Underlever flange').length,142)
assert.equal(named('Underlever weight').length,28*3+18*2+18)
let worstBend=0,minSeat=Infinity
const tips=bends.map((bend,i)=>{
  const barrel=barrels[i],c=center(barrel),tip=V(),axis=V()
  const p=bend.geometry.getAttribute('position')
  const n=bend.geometry.parameters.radialSegments
  assert.equal(bend.parent.userData.damper,i+21)
  for(let j=0;j<n;j++){
    const at=k=>V().fromBufferAttribute(p,k).applyMatrix4(bend.matrixWorld)
    tip.add(at(p.count-1-n+j))
    axis.add(at(j))
  }
  tip.divideScalar(n);axis.divideScalar(n)
  worstBend=Math.max(worstBend,Math.abs(axis.x-tip.x))
  near(c.distanceTo(tip),0,1e-7,'Wire seat '+(i+21))
  for(let j=0;j<12;j++){
    const a=j*Math.PI/6
    const top=r=>hit(barrel,c.x+r*Math.sin(a),.754,c.z+r*Math.cos(a),true)
    assert.equal(top(.00085),undefined)
    near(top(.0011),.749,1e-7,'Barrel lip')
  }
  minSeat=Math.min(minSeat,bounds(barrel).max.y-tip.y)
  return tip
})
assert.ok(worstBend<.007&&minSeat>.0039)
stats.longestWireBendXMm=mm(worstBend)
stats.minWireSeatMm=mm(minSeat)
const supports=named('Guide support')
assert.equal(supports.length,5)
const panel=named('Sitka board')[0],foot=named('Long bridge foot')[0]
let landingError=0,bridgeGap=Infinity
for(const o of supports){
  const {z}=center(o),front=boardFront(z),box=bounds(o)
  for(const u of [-.0035,0,.0035])for(const d of [.002,.006,.010,.014,.0164]){
    const x=front+d,v=z+u
    const y=hit(o,x,glue,v),surface=hit(panel,x,glue+.02,v,true)
    near(y,boardTop(x,v),.00001,'Guide plan')
    near(y,surface,.00001,'Guide landing on the actual board')
    landingError=Math.max(landingError,Math.abs(y-surface))
  }
  // Bound the nearest point in X by every triangle crossing the shoe's Z.
  const {index,attributes:{position}}=foot.geometry
  for(let i=0;i<(index?.count??position.count);i+=3){
    const tri=[0,1,2].map(j=>foot.localToWorld(V().fromBufferAttribute(position,index?index.getX(i+j):i+j)))
    if(tri.every(p=>p.z<box.min.z)||tri.every(p=>p.z>box.max.z))continue
    bridgeGap=Math.min(bridgeGap,...tri.map(p=>p.x-box.max.x))
  }
}
assert.ok(bridgeGap>.005,'Guide on bridge')
stats.landingErrorMm=mm(landingError)
stats.bridgeGapMm=mm(bridgeGap)

// Measure the free lift remaining at each post with a key held down.
// Rotate the actual pierced lever beyond normal travel until the upper
// edge reaches the forward underside of the stop felt.
const stop=named('Damper stop felt')[0]
const play=arms.map(arm=>{
  const p=arm.localToWorld(V(704.17,0,0)),h=hit(stop,p.x,.73,p.z)
  const posed=arm.clone(false),about=new T.Matrix4().makeTranslation(726,723,0)
  const undo=about.clone().invert(),spin=new T.Matrix4()
  let lo=.005,hi=.009
  for(let j=0;j<17;j++){
    const rise=(lo+hi)/2
    spin.makeRotationZ(-Math.asin(rise/.0645))
    posed.matrixWorld.copy(arm.matrixWorld).multiply(about).multiply(spin).multiply(undo)
    const y=hit(posed,p.x,.74,p.z,true)
    assert.ok(isFinite(y)&&isFinite(h))
    if(y<h)lo=rise
    else hi=rise
  }
  return lo-.005
})
near(play[0],.0254*3/32,.00008,'Bass stop')
near(play.at(-1),.0254/16,.00008,'Treble stop')
assert.ok(play.every((d,i)=>!i||d<play[i-1]))
stats.freeLiftMm=[mm(play[0]),mm(play.at(-1))]
console.log('Bed, pedals and back action passed',stats)

// Check contact at both saddle positions, through lost motion and the
// three-pedal combinations. Probe actual pad and toe vertices as well as
// the otherwise empty centres of the bearings, holes and sockets.
async function motion(){
  const probes=[]
  function point(mode,id,...p){
    const offset=3*probes.length/7
    probes.push(...p,0,0,1,128*mode+id)
    return output=>V().fromArray(output,offset)
  }
  const leaf=ends.map(({vertices,z})=>({tips:vertices.map(p=>point(16,0,...p)),z}))
  const fixture=clamp.map(p=>[p,point(16,0,...p)])
  const {position,tags}=scenePart('Key sticks').geometry.attributes
  const pads=arms.map(()=>[])
  for(let i=0;i<position.count;i++){
    const p=V().fromBufferAttribute(position,i)
    if(p.x>.585&&Math.abs(p.y-.712)<1e-7)pads[tags.getW(i)-149].push(p)
  }
  const sth=named('Tray lifting felt')[0],box=sth.geometry
  box.computeBoundingBox()
  const parts=arms.map((arm,i)=>{
    const id=21+i,{min,max}=new T.Box3().setFromPoints(pads[i])
    assert.ok(max.x-min.x>.027&&max.z-min.z>.011)
    const pad=[min,max].map(v=>point(1,id,...v))
    const {position}=arm.geometry.attributes,profile=new Map()
    for(let j=0;j<position.count;j++){
      const p=V().fromBufferAttribute(position,j).applyMatrix4(arm.matrixWorld)
      if(position.getX(j)<661&&p.y<.724)profile.set(p.toArray().join('/'),p)
    }
    const toe=[...profile.values()].map(v=>point(9,id,...v))
    const post=mode=>point(mode,id,...arm.localToWorld(V(661.5,723,0)))
    const contact=sth.localToWorld(V(0,box.boundingBox.max.y,arm.parent.position.z-sth.position.z))
    near(.7166-contact.y,.003175,.000002,'Resting clearance')
    tabs[i].geometry.computeBoundingBox()
    const tab=tabs[i].localToWorld(tabs[i].geometry.boundingBox.min.clone())
    const tabEdge=[652.1,659.37].map(x=>point(12,id,...tabs[i].localToWorld(V(x,739.01,0))))
    return {pad,toe,tabEdge,post:post(9),fork:post(10),wire:point(2,id,...tips[i]),
      barrel:point(10,id,...center(barrels[i])),tab:point(12,id,...tab),
      rear:point(9,id,...arm.localToWorld(V(695,716.6,0))),tray:point(8,0,...contact)}
  })
  const pitman=named('Damper pitman')[0],shaft=bounds(pitman),{x,z}=center(pitman)
  const end=(o,sign=1)=>o.localToWorld(V(0,sign*o.geometry.parameters.height/2,0))
  const seats=[
    [point(8,0,...end(named('Pitman socket')[0])),point(6,2,x,shaft.max.y,z)],
    [point(5,2,...end(named('Pitman cushion')[0])),point(6,2,x,shaft.min.y,z)]
  ]
  const links=['Shift pin','Sostenuto link','Damper pitman'].map((name,i)=>{
    const o=named(name)[0],[mode,id]=o.userData.motion
    const radius=i===2?.0063:o.geometry.parameters.radiusTop
    const [a,b]=[-1,1].map(s=>point(mode,id,...end(o,s)))
    return {a,b,radius}
  })
  const rods=named('Riser ball').map((o,id)=>{
    const c=center(o)
    seats.push([point(3,id,...c),point(4,id,...c)])
    const crown=named('Pedal cushion')[id],h=bounds(crown).max.y
    return [point(4,id,c.x,h,c.z),point(5,id,c.x,h,c.z)]
  })
  const pin=center(named('Crank pin')[0])
  seats.push([point(11,0,...pin),point(13,1,...named('Crank fork')[0].parent.getWorldPosition(V()))])
  const relay=[point(6,1,...end(named('Sostenuto cup')[0])),links[1].a]
  const shift=point(6,0,...center(named('Shift pin crown')[0]))
  const lip=named('Sostenuto blade')[0]
  lip.geometry.computeBoundingBox()
  const extent=lip.geometry.boundingBox.max
  const across=V(1,0,0).transformDirection(arms[0].matrixWorld)
  const lipEdge=point(11,0,...lip.localToWorld(V(extent.x-.23,extent.y,0)))
  const lipBottom=point(11,0,...lip.localToWorld(V(extent.x,-extent.y,0)))
  const foot=point(3,2,.2311,.0615,.088)
  const captures=new Set([21,22,44,45,68,69,91])
  const cases=[],uniforms=scenePart('pedals').material.uniforms
  const all=new Set(arms.map((_,i)=>i+21))
  function pose(key,depth,stop=0,hold=false,captured=captures){
    const lift=damperLift(depth)
    const inputs=arms.map((_,i)=>{
      const dip=Array.isArray(key)?key[i]:key
      return {key:dip,damper:Math.max(0,(dip-damperPickup)/(1-damperPickup))}
    })
    const sound=new Map(key?inputs.map((state,i)=>[i+21,state]):[])
    app.update(sound,lift,0,{depth,soft:stop>0,concert:stop===1,sostenuto:hold,captured})
    assert.deepEqual(uniforms.levers.value.toArray(),[+(stop>0),+hold,depth])
    const travel=uniforms.shiftTravel.value
    near(travel,stop*.001,1e-8,'Shift travel')
    near(frame.position.z,travel,1e-8,'Moving drawer')
    cases.push({captured,inputs,hold,depth,lift:uniforms.trayLift.value,shift:travel,
      notes:[...uniforms.notes.value],mask:uniforms.caught.value.toArray()})
  }
  for(const stop of [0,1,2.55])for(const key of [0,.2,damperPickup,.4,.5,.65,.8,.95,1])pose(key,0,stop)
  for(const depth of [.03,.07,.11,.14,.15,.22,.4,.5,.6,.7,.8,.9,1])pose(0,depth)
  for(const key of [0,.4,.5,.54,.56,.58,.6,.62,.65,.7,.75,.82,.92,1])pose(key,.5,2.55,true)
  pose(1,1,2.55,true)
  pose(0,0,0,true)
  pose(0,0,0,true,all)
  // An out-of-phase row catches a one-note indexing error that can
  // disappear if every key has exactly the same travel.
  pose(arms.map((_,i)=>((17*i)%71)/70),0,2.55)
  const output=await gpu(probes,cases,[...uniforms.keyMotion.value])
  let maxJoint=0,maxContact=0,maxPad=0,margin=Infinity,maxDip=0,maxCup=0,latched=0
  let bore=Infinity,bypass=Infinity
  for(const [k,{inputs,depth,lift,shift:travel,hold,captured}] of cases.entries()){
    const result=output[k]
    for(const {tips,z} of leaf){
      const dz=tips.map(p=>p(result).z)
      near(Math.min(...dz),z+travel,.000006,'Shift spring following runner')
      assert.ok(Math.max(...dz)<.707,'Return spring hits case')
    }
    for(const [q,probe] of fixture)near(probe(result).z,q.z,1e-7,'Spring centre moves')
    for(const [a,b] of seats)maxJoint=Math.max(maxJoint,a(result).distanceTo(b(result)))
    for(const [a,b] of [...rods,relay])maxCup=Math.max(maxCup,Math.abs(a(result).y-b(result).y))
    for(const [i,{a,b,radius}] of links.entries()){
      const u=a(result),v=b(result),{x,z,r}=ports[i]
      // At both faces of the bed, include the projection of a tilted
      // cylinder and bound the inscribed circle of the polygonal hole.
      const width=radius*u.distanceTo(v)/(v.y-u.y)
      for(const y of [.63455,.679]){
        const t=(y-u.y)/(v.y-u.y)
        assert.ok(t>0&&t<1)
        const q=u.clone().lerp(v,t)
        bore=Math.min(bore,r*Math.cos(Math.PI/24)-Math.hypot(q.x-x,q.z-z)-width)
      }
    }
    near(shift(result).z,-.024+travel,.000001,'Bell crank')
    const dip=.0615-foot(result).y
    if(depth===1)near(dip,.01032,.0001,'Right pedal full stroke')
    maxDip=Math.max(maxDip,dip)
    const edge=lipEdge(result)
    for(const [i,p] of parts.entries()){
      const {key,damper}=inputs[i]
      const caught=hold&&captured.has(i+21),level=caught?1:Math.max(lift,damper)
      const left=p.pad[0](result),right=p.pad[1](result),wire=p.wire(result)
      near(wire.y,.745+.005*level,.000001,'Lift '+(i+21))
      maxJoint=Math.max(maxJoint,p.post(result).distanceTo(p.fork(result)),
        p.barrel(result).distanceTo(wire))
      const shelf=p.tray(result),back=p.rear(result)
      assert.ok(back.y>=shelf.y-.000002,'Tray crossing')
      if(depth>=.14&&level===lift)
        maxContact=Math.max(maxContact,Math.hypot(shelf.x-back.x,shelf.y-back.y))
      let gap=Infinity
      for(const v of p.toe){
        const toe=v(result),t=(toe.x-left.x)/(right.x-left.x)
        if(t<0||t>1)continue
        const d=toe.y-T.MathUtils.lerp(left.y,right.y,t)
        gap=Math.min(gap,d)
        if(d<.0001)margin=Math.min(margin,toe.z-left.z-travel,right.z+travel-toe.z)
      }
      assert.ok(gap>=-.000025&&isFinite(gap),'Toe through pad '+(i+21)+' gap '+mm(gap))
      if(key>=damperPickup&&level===damper)maxPad=Math.max(maxPad,Math.abs(gap))
      const tab=p.tab(result)
      if(caught){
        near(tab.y,edge.y,.000018,'Sostenuto bearing')
        assert.ok(tab.dot(across)<edge.dot(across)-.0012)
        latched++
      }else if(hold){
        const [a,b]=p.tabEdge.map(probe=>probe(result)),limit=lipBottom(result)
        const t=(limit.dot(across)-a.dot(across))/(b.dot(across)-a.dot(across))
        if(t>=0)bypass=Math.min(bypass,limit.y-T.MathUtils.lerp(a.y,b.y,t))
        if(level===1)assert.ok(tab.dot(across)>edge.dot(across)&&tab.y<edge.y-.001,'Folding tab '+(i+21))
      }
    }
  }
  assert.ok(bore>.003,'Port clearance '+mm(bore))
  assert.ok(bypass>.00004,'Blade clearance '+mm(bypass))
  assert.ok(margin>.001,'Side margin '+mm(margin))
  assert.ok(maxJoint<.000003,'Pins open by '+mm(maxJoint)+' mm')
  assert.ok(maxContact<.000003,'Tray error '+mm(maxContact)+' mm')
  assert.ok(maxPad<.000025,'Toe error '+mm(maxPad)+' mm')
  assert.ok(maxCup<.00015,'Cup error '+mm(maxCup)+' mm')
  console.log('GPU pedal and key travel passed',{poses:cases.length,keys:parts.length,latched,
    portGapMm:mm(bore),bypassMm:mm(bypass),pedalDipMm:mm(maxDip),pinErrorMm:mm(maxJoint),trayErrorMm:mm(maxContact),
    padErrorMm:mm(maxPad),padSideMarginMm:mm(margin),cupErrorMm:mm(maxCup)})

  // A mode shared with the shift spring would move the fallboard sideways
  // even though the scene graph shows a stationary pivot. Check the
  // packed vertex shader against the rigid transform at both soft stops.
  const cover=scenePart('board'),{position:wood,tags:ids}=cover.geometry.attributes
  const coverProbes=[],points=[],poses=[]
  for(let i=0;i<wood.count;i+=Math.max(1,Math.floor(wood.count/512))){
    const p=V().fromBufferAttribute(wood,i)
    points.push(p)
    coverProbes.push(...p,0,ids.getY(i),1,ids.getW(i))
  }
  for(const angle of [0,.25,.5,.75,1]){
    app.setFallboard(angle)
    cover.updateWorldMatrix(true,false)
    for(const shift of [0,.001,.00255])
      poses.push({...cases[0],shift,matrix:cover.matrixWorld.toArray()})
  }
  const transformed=await gpu(coverProbes,poses,[...uniforms.keyMotion.value])
  let worst=0
  for(const [k,{matrix}] of poses.entries()){
    const rotation=new T.Matrix4().fromArray(matrix)
    for(const [j,p] of points.entries()){
      const out=V().fromArray(transformed[k],3*j)
      worst=Math.max(worst,out.distanceTo(p.clone().applyMatrix4(rotation)))
    }
  }
  assert.ok(worst<.000001,'Pedals moved the fallboard by '+mm(worst)+' mm')
  console.log('GPU swivel passed',{poses:poses.length,vertices:points.length,errorMm:mm(worst)})
}
if(process.argv.includes('--gpu'))await motion()

async function gpu(probes,cases,pivots){
  const {chromium}=await import('playwright-core')
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    const page=await browser.newPage();
    const source='#version 300 es\n#define attribute in\n#define varying out\n'+
      'precision highp float; precision highp int; in vec3 position,normal;'+
      'uniform mat4 modelMatrix,viewMatrix,projectionMatrix; uniform vec3 cameraPosition;\n'+solidVertex;
    const input=Buffer.from(new Float32Array(probes).buffer).toString('base64');
    const run=await page.evaluate(({source,inputs,cases,pivots})=>{
      const gl=document.createElement('canvas').getContext('webgl2');
      const program=gl.createProgram();
      for(const [kind,code] of [[gl.VERTEX_SHADER,source],[gl.FRAGMENT_SHADER,
          '#version 300 es\nprecision highp float;out vec4 fragment;void main(){fragment=vec4(1.);}']]){
        const shader=gl.createShader(kind);
        gl.shaderSource(shader,code);gl.compileShader(shader);
        if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
        gl.attachShader(program,shader);
      }
      gl.transformFeedbackVaryings(program,['P'],gl.INTERLEAVED_ATTRIBS);
      gl.linkProgram(program);
      if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
      gl.useProgram(program);
      const data=Uint8Array.from(atob(inputs),c=>c.charCodeAt(0));
      const count=data.byteLength/28;
      gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
      for(const [name,size,offset] of [['position',3,0],['tags',4,12]]){
        const loc=gl.getAttribLocation(program,name);
        gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,size,gl.FLOAT,false,28,offset);
      }
      const stream=gl.createBuffer(),target=gl.TRANSFORM_FEEDBACK_BUFFER;
      gl.bindBuffer(target,stream);gl.bufferData(target,12*count,gl.STREAM_READ);
      gl.bindBufferBase(target,0,stream);gl.enable(gl.RASTERIZER_DISCARD);
      const uniform=name=>gl.getUniformLocation(program,name);
      gl.uniform2fv(uniform('keyMotion'),pivots);
      const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]
      return cases.map(({depth,lift,shift,hold,notes,mask,matrix=identity})=>{
        gl.uniformMatrix4fv(uniform('modelMatrix'),false,matrix)
        gl.uniform3f(uniform('levers'),Number(shift>0),+hold,depth);
        gl.uniform1f(uniform('trayLift'),lift);
        gl.uniform1f(uniform('shiftTravel'),shift);
        gl.uniform3fv(uniform('caught'),mask);
        gl.uniform4fv(uniform('notes'),notes);
        gl.beginTransformFeedback(gl.POINTS);gl.drawArrays(gl.POINTS,0,count);gl.endTransformFeedback();
        const out=new Uint8Array(12*count);
        gl.getBufferSubData(target,0,out);
        if(gl.getError())throw Error('Position transform readback failed');
        let raw='';
        for(let i=0;i<out.length;i+=32768)raw+=String.fromCharCode(...out.subarray(i,i+32768));
        return btoa(raw);
      });
    },{source,inputs:input,cases,pivots});
    return run.map(s=>new Float32Array(Uint8Array.from(Buffer.from(s,'base64')).buffer));
  }finally{await browser.close();}
}
