// Node-only cross-check of the authored solids, shipped geometry, live rank
// and acoustic model. Run from any directory with node tests/geometry.mjs.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import {navigationMeshes} from '../src/instrument/model.mjs'
import {headBank} from '../src/instrument/rank.mjs'
import {createInstrument} from '../src/instrument/scene.mjs'
import {course} from '../src/instrument/piano/scale.mjs'
import {duplex} from '../src/instrument/piano/duplex.mjs'
import {frontDuplex,tensionField} from '../src/instrument/piano/strings.mjs'
import {register} from '../src/instrument/register.mjs'
import {stateAt,strike,lastDamped} from '../src/action/action.mjs'
import {shiftMm} from '../src/action/shift.mjs'
import {laboratory} from '../src/audio/analysis.mjs'
import {scale} from '../src/audio/scale.mjs'
import {voicing} from '../src/audio/voicing.mjs'
import spans from '../src/audio/duplex.json' with {type:'json'}

const read=path=>readFileSync(new URL('../'+path,import.meta.url))
const vector=(...args)=>new T.Vector3(...args)
const near=(actual,expected,tol,what)=>assert.ok(Math.abs(actual-expected)<tol,
  `${what} expected ${expected} ± ${tol}, got ${actual}`)
const stats={wires:0,copper:0,front:0,rear:0,pads:0,maxFanDelta:0,maxRearDelta:0,stops:[]}

// Decode the same assets as the browser. No server or GL context is needed
// for the instance transforms, wire buffers or the packed damper geometry.
async function scene(){
  const saved=globalThis.fetch
  try{
    globalThis.fetch=async path=>{
      assert.match(path,/^\.\/instrument\/(grand|light|rank)\.bin$/)
      return new Response(read('assets/'+path))
    }
    return await createInstrument({extensions:{has:()=>false},domElement:{clientHeight:742}})
  }finally{globalThis.fetch=saved}
}
const app=await scene(),find=name=>app.scene.getObjectByName(name)
// Wide navigation changes only the triangle index. The precise meshes
// must be back in place for hit tests and every subsequent still frame.
{
  const saved=globalThis.fetch
  try{
    globalThis.fetch=async path=>new Response(read('assets/'+path))
    const motion=await navigationMeshes(app.scene)
    const originals=app.scene.children.map(o=>o.geometry)
    motion.use(true)
    let changed=0
    app.scene.children.forEach(({geometry:g,name},i)=>{
      const full=originals[i]
      if(full===g)return
      changed++
      assert(!['case','keys','cast','lid','board','pedals'].includes(name))
      assert.equal(g.attributes.position,full.attributes.position)
      assert(g.index.count<full.index.count&&g.index.count%3===0)
      assert(g.index.array.every(v=>v<g.attributes.position.count))
    })
    assert(changed>0)
    motion.use(false)
    app.scene.children.forEach((o,i)=>assert.equal(o.geometry,originals[i]))
    motion.dispose()
  }finally{globalThis.fetch=saved}
}
const authored=new T.Group()
tensionField(authored)
duplex(authored)
authored.position.y=.031
authored.updateMatrixWorld(true)
const parts=new Map(authored.children.map(o=>[o.name,o]))
const byWire=tag=>new Map(authored.children.filter(o=>o.userData[tag]).map(o=>{
  const {midi,index}=o.userData[tag]
  return [midi+'/'+index,o]
}))
const strings=byWire('string'),copper=byWire('winding')
const mean=list=>list.reduce((p,v)=>p.add(v),vector()).divideScalar(list.length)
const {origin,bridge,wrap}=find('strings').geometry.attributes
{
  const {width,height,data}=find('strings').material.uniforms.wireLight.value.image
  assert.equal(height,origin.count)
  assert.equal(data.length,height*width)
  for(let k=0;k<height;k++){
    const row=data.subarray(k*width,(k+1)*width)
    assert(Math.max(...row)-Math.min(...row)>12,'Unlit or constant wire '+k)
  }
}
// Verify the actual shipped brass as well as the lever animation. The
// middle spoon is straight. Both outer spoons sweep out by the same amount.
{
  const {position,tags}=find('pedals').geometry.attributes
  const toes=[[],[],[]],rods=[[],[],[]]
  for(let k=0;k<position.count;k++){
    const t=tags.getW(k),v=vector().fromBufferAttribute(position,k)
    if(t>=384&&t<387&&v.x<.373)toes[t-384].push(v)
    if(t>=512&&t<515&&Math.abs(v.y-.533)<.00001)rods[t-512].push(v)
  }
  const key=p=>p.toArray().map(x=>Math.round(x*1e5)).join('/')
  const mirror=v=>vector(v.x,v.y,.046-v.z)
  for(const [i,points] of toes.entries()){
    assert(points.length>500)
    const other=new Set(toes[2-i].map(key))
    for(const v of points)assert(other.has(key(mirror(v))),'Asymmetric spoon '+i)
    const axis=.023+.065*(i-1)
    const centred=points.filter(v=>v.x>.341)
    near(mean(centred).z,axis,.000011,'pedal axle')
    near(new T.Box3().setFromPoints(rods[i]).getCenter(vector()).z,axis,.000011,'pedal rod')
    const tip=.023+.0937*(i-1)
    const end=points.filter(v=>Math.abs(v.x-.22*(i-1)*(v.z-tip)-.2311)<.00001)
    assert.equal(end.length,32)
    near(mean(end).z,tip,.000011,'toe centre')
  }
}
const rows=scale.map(()=>[])
for(let k=0;k<origin.count;k++)rows[origin.getW(k)].push(k)
const endpoints=rod=>[-.5,.5].map(t=>vector(0,t*rod.geometry.parameters.height,0).applyMatrix4(rod.matrixWorld))

// The leads and returns are baked, unlike the live speaking wires. Catch
// stale assets by checking the vertices against the 10 µm packing grid.
function checkBake(){
  const key=({x,y,z})=>[x,y,z].map(v=>Math.round(v*1e5)).join('/')
  const packed=new Set(),point=vector()
  for(const batch of ['wrest-left','wrest-right','cast','bridge','tail']){
    const pos=find(batch).geometry.attributes.position
    for(let k=0;k<pos.count;k++)packed.add(key(point.fromBufferAttribute(pos,k)))
  }
  for(const o of authored.children){
    if(!/^(Lead |Crossing |After |Duplex crown |Capo |Counterbearing )/.test(o.name))continue
    const pos=o.geometry.attributes.position
    for(let k=0;k<pos.count;k++)assert(packed.has(key(point.fromBufferAttribute(pos,k).applyMatrix4(o.matrixWorld))),
      o.name+' absent from 3D assets, check the instrument bake')
  }
}
checkBake()

// Read the highest point of each transverse section of a rear duplex
// crown directly from the mesh, independently of the extractor metadata.
function rearSpan(id,j,p,pin,hitch){
  const crest=parts.get('Duplex crown '+p.midi)
  const pos=crest.geometry.attributes.position,sections=new Map()
  for(let k=0;k<pos.count;k++){
    const v=vector().fromBufferAttribute(pos,k).applyMatrix4(crest.matrixWorld)
    if(!sections.has(v.z)||v.y>sections.get(v.z).y)sections.set(v.z,v)
  }
  const peak=[...sections.values()].sort((a,b)=>a.z-b.z)[j+1]
  const u=(peak.x-pin.x)/(hitch.x-pin.x)
  assert(u>0&&u<1,id)
  const wire=pin.clone().lerp(hitch,u)
  near(wire.z,peak.z,1e-7,id+' rear bearing')
  assert(wire.y>peak.y&&wire.y-peak.y<course(p.midi-21).radius,id)
  const length=pin.distanceTo(wire)
  near(length,spans[p.midi-21][1][j],2e-7,id+' rear table')
  if(p.midi>=74&&j===1){
    const ratio=p.midi>=103?1:p.midi>=92?2/3:p.midi>=85?.5:p.midi>=77?1/3:.25
    const delta=Math.abs(length-p.length*ratio)
    assert(delta<.00026,id+' exceeds half-millimetre plan rounding')
    stats.maxRearDelta=Math.max(stats.maxRearDelta,delta)
  }
  stats.rear++
}

const centres=scale.map((p,i)=>{
  assert.equal(p.midi,i+21)
  const c=course(i),m=p.midi,n=m<=28?1:m<=33?2:3
  assert.equal(p.count,n)
  assert.equal(rows[i].length,n)
  assert.deepEqual(spans[i].map(end=>end.length),[m>=74?3:0,m>=57?3:0])
  const start=[],end=[],hits=[]
  for(const [j,k] of rows[i].entries()){
    const id=m+'/'+j,rod=strings.get(id),[a,b]=endpoints(rod)
    start.push(a);end.push(b)
    near(a.distanceTo(vector().fromBufferAttribute(origin,k)),0,2e-7,id+' runtime origin')
    near(b.distanceTo(vector().fromBufferAttribute(bridge,k)),0,2e-7,id+' runtime bridge')
    near(bridge.getW(k),rod.geometry.parameters.radiusTop,1e-10,id+' core')
    near(wrap.getZ(k),j-(n-1)*.5,1e-8,id+' unison offset')
    const length=a.distanceTo(b),delta=Math.abs(length-p.length)
    // The audio scale uses one centreline length for a unison. The two
    // outer wires can be slightly longer and shorter in the fanned bass.
    assert(delta<(m>=29&&m<=40?.00056:1e-10),id+' speaking length')
    stats.maxFanDelta=Math.max(stats.maxFanDelta,delta)
    const hit=a.clone().lerp(b,p.at)
    hits.push(hit)
    if(m<=40){
      const jacket=copper.get(id),w=jacket.userData.winding
      near(wrap.getX(k),w.radius,2e-10,id+' winding radius')
      near(wrap.getY(k),w.from,2e-9,id+' winding start')
      near(w.from,scale[i].jacket.front,1e-9,id+' exposed front steel')
      near(w.to,length-scale[i].jacket.back,1e-9,id+' exposed rear steel')
      assert(w.from+w.taper<length*p.at&&length*p.at<w.to-w.taper,id)
      near(jacket.localToWorld(vector(0,length*p.at,0)).distanceTo(hit),0,1e-9,id+' winding axis')
      stats.copper++
    }else assert.equal(wrap.getX(k),0)
    const [entry,pin]=endpoints(parts.get('Crossing '+id)),[exit,hitch]=endpoints(parts.get('After '+id))
    near(b.distanceTo(entry),0,1e-9,id+' bridge entry')
    near(pin.distanceTo(exit),0,1e-9,id+' bridge exit')
    if(m>=57)rearSpan(id,j,p,pin,hitch)
    if(m>=74){
      near(frontDuplex(i,j),spans[i][0][j],5.1e-8,id+' front table')
      stats.front++
    }
    stats.wires++
  }
  const a=mean(start),b=mean(end),axis=b.clone().sub(a).normalize()
  near(a.distanceTo(b),p.length,1e-10,m+' centre length')
  near(b.distanceTo(vector(...p.bridge).add(vector(0,.031,0))),0,1e-10,m+' acoustic bridge')
  near(voicing(p).at,p.at,1e-12,m+' acoustic strike fraction')
  near(register(i).impact.distanceTo(mean(hits).sub(vector(0,c.wound||c.radius,0))),0,1e-10,m+' crown')
  for(let j=1;j<n;j++)near(hits[j].z-hits[j-1].z,p.spacing,1e-10,m+' strike spacing')
  return {a,axis,hits,radius:c.wound||c.radius}
})
assert.equal(stats.wires,243);assert.equal(stats.copper,39)
assert.equal(stats.front,105);assert.equal(stats.rear,156)

// Project every packed white felt vertex onto the actual speaking axis.
// The audio integral should cover precisely the two occupied intervals.
const ranges=scale.map(()=>[[Infinity,-Infinity],[Infinity,-Infinity]])
const {position,tags}=find('dampers').geometry.attributes
for(let k=0;k<position.count;k++)if(tags.getY(k)===41){
  const i=tags.getW(k)-256-21,p=scale[i],{a,axis}=centres[i]
  const x=vector().fromBufferAttribute(position,k).sub(a).dot(axis)-p.length*(p.at+p.pad.behind)
  const pair=ranges[i][Number(x>0)]
  pair[0]=Math.min(x,pair[0]);pair[1]=Math.max(x,pair[1])
}
for(const [i,p] of scale.entries()){
  assert.equal(!!p.pad,p.midi<=lastDamped)
  for(const [side,ends] of ranges[i].entries()){
    if(!p.pad){assert.equal(ends[0],Infinity);continue}
    for(const [end,value] of ends.entries()){
      const expected=(2*side-1)*p.pad.offset+(end-.5)*p.pad.size
      near(value,expected,.00001,p.midi+' damper patch')
      const t=p.at+p.pad.behind+value/p.length
      assert(t>p.at&&t<1)
    }
    stats.pads++
  }
}
assert.equal(stats.pads,142)

// A vertical separating plane between the complete E2 and F2 assemblies.
// Any combination of their lifts preserves this projection.
const normal=vector(.21,0,-1).normalize()
let bass=Infinity,tenor=-Infinity
for(let k=0;k<position.count;k++){
  const midi=tags.getW(k)-256
  if(midi===40)bass=Math.min(bass,vector().fromBufferAttribute(position,k).dot(normal))
  if(midi===41)tenor=Math.max(tenor,vector().fromBufferAttribute(position,k).dot(normal)+normal.y*.005)
}
stats.padClearance=bass-tenor
assert(Number.isFinite(stats.padClearance)&&stats.padClearance>.0005,'E2 / F2 vertical separation plane')

// All notes at nominal impact. Ask the WASM solver which wire it bypassed
// and ray-test the real crown at each wire, including the lateral bevel.
const probe=laboratory(new WebAssembly.Module(read('src/audio/physical.wasm')))
const instance=new T.Matrix4()
const sample=new T.Mesh(headBank(app.scene,0).geometry,new T.MeshBasicMaterial({side:T.DoubleSide}))
const box=new T.Box3(),ray=new T.Raycaster(vector(),vector(0,-1,0),0,.04)
app.setOpenwork(true,'hammers')
for(const [mode,mm] of [['normal',0],['concert',1],['traditional',2.55]]){
  const concert=mode==='concert',soft=mm>0
  assert.equal(soft?shiftMm(concert):0,mm)
  probe.shiftStop(concert)
  const chord=new Map(scale.map(({midi:m})=>[m,stateAt(m,80,strike(m,80).delay)]))
  app.update(chord,0,0,{soft,concert})
  app.scene.updateMatrixWorld(true)
  for(const name of ['keys','keyframe','Key sticks','Rails','action Hammer head','action Bass head'])near(find(name).position.z,mm*.001,1e-12,name)
  for(const name of ['strings','dampers','cast','guide'])assert.equal(find(name).position.z,0)
  const row={mode,mm,struck:0,bypassed:0,maxGap:0}
  for(const [i,{hits,radius}] of centres.entries()){
    const m=i+21,skip=mode==='traditional'&&hits.length===3
    assert.equal(probe(m,80,soft,true).bypass,skip)
    const head=headBank(app.scene,i)
    sample.geometry=head.geometry
    head.getMatrixAt(i-head.userData.first,instance)
    sample.matrixWorld.multiplyMatrices(head.matrixWorld,instance)
    for(const [j,wire] of hits.entries()){
      ray.ray.origin.copy(wire)
      const first=ray.intersectObject(sample,false)[0]
      if(skip&&j===0){
        assert(!first,m+' bypass')
        box.makeEmpty()
        const pos=head.geometry.attributes.position
        for(let k=0;k<pos.count;k++)if(pos.getY(k)>45)
          box.expandByPoint(vector().fromBufferAttribute(pos,k).applyMatrix4(sample.matrixWorld))
        const clearance=box.min.z-wire.z-radius
        assert(clearance>0,m+' edge')
        row.minClearance=Math.min(row.minClearance??Infinity,clearance)
        row.bypassed++
      }else{
        assert(first,m+' missing wire '+j)
        near(first.distance,radius,.00001,m+' contact '+j)
        row.maxGap=Math.max(row.maxGap,Math.abs(first.distance-radius))
        row.struck++
      }
    }
  }
  assert.equal(row.struck,mode==='traditional'?168:243)
  stats.stops.push(row)
}
sample.material.dispose()
app.dispose()
console.log(JSON.stringify({units:'metres unless labelled mm',...stats},null,2))
