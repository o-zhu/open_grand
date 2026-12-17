// Measure the displayed triangles, with fresh traces from the listening DSP.
// The cutaway's frame is in metres. All reported errors are in millimetres.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import {laboratory} from '../src/audio/analysis.mjs'
import {course} from '../src/instrument/piano/scale.mjs'
import {strike,stateAt,setContactModel} from '../src/action/action.mjs'
import {H,crownRadius,crown,stringY,shank} from '../src/action/linkage.mjs'
import {createAction,createStackCompanion} from '../src/action/scene.mjs'

const measure=laboratory(new WebAssembly.Module(readFileSync(new URL('../src/audio/physical.wasm',import.meta.url))))
const view=createAction(),find=name=>view.scene.getObjectByName(name)
const cap=find('Felt crown'),plain=cap.geometry,original=cap.material,z0=cap.position.z
const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0))
const stats={frames:0,wireSamples:0,meshContacts:0,recontacts:0,unloaded:0,coreError:0,coilError:0,contactError:0,freeError:0}
const near=(x,y,eps)=>assert.ok(Math.abs(x-y)<=eps,`${x} outside ${y} ± ${eps}`)
const update=(m,s)=>{
  view.update(m,s)
  view.scene.updateMatrixWorld(true)
}
function checkCore(core,d,r,z,fan) {
  const p=core.geometry.attributes.position
  // Each ring has opposing vertices at ±r on the vertical axis.
  const n=core.geometry.parameters.radialSegments
  const pivot=new T.Vector3()
  for(let j=0;j<=202;j++){
    const a=j*(n+1),b=a+n/2
    pivot.set((p.getX(a)+p.getX(b))*.5,(p.getY(a)+p.getY(b))*.5,(p.getZ(a)+p.getZ(b))*.5)
    pivot.applyMatrix4(core.matrixWorld).multiplyScalar(1000)
    const x=Math.round(pivot.x-383)
    near(pivot.x,383+x,.00001)
    near(pivot.z,z+(x-79)*fan,.00001)
    const err=Math.abs(pivot.y-stringY-r-d[x])
    assert.ok(err<.00001)
    stats.coreError=Math.max(stats.coreError,err)
    stats.wireSamples++
  }
}
function checkCoil(mesh,base,w,fan) {
  assert.ok(mesh.visible)
  const p=mesh.geometry.attributes.position,b=base.geometry.attributes.position
  const {count}=mesh.geometry.drawRange
  assert.equal(count,base.geometry.drawRange.count)
  for(let i=0;i<count;i+=181){
    const k=mesh.geometry.index.getX(i)
    const x=b.getX(k)*base.scale.x
    const u=Math.max(0,Math.min(202,x)),a=Math.min(201,Math.floor(u))
    const y=(1-u+a)*w[a]+(u-a)*w[a+1]
    near(p.getX(k),x,.00002)
    near(p.getZ(k),b.getZ(k)*base.scale.z+x*fan,.00001)
    const err=Math.abs(p.getY(k)-b.getY(k)*base.scale.y-y)
    assert.ok(err<.00001)
    stats.coilError=Math.max(stats.coilError,err)
  }
}
function inspect(m,v,soft,concert=false) {
  measure.shiftStop(concert)
  const t=measure(m,v,soft,true),p=strike(m,v)
  const scale=course(m-21),r=(scale.wound||scale.radius)*1000
  const bypass=soft&&!concert&&scale.count===3
  const frames=new Set([0,t.peak,t.size-1])
  for(let j=1;j<18;j++)frames.add(Math.floor(t.size*j/18))
  // Sample every engagement and the intervening opens, even if very short.
  let pressing=false
  for(let j=0;j<t.size;j++){
    const now=t.samples[j*4]>0
    if(now!==pressing){
      if(now&&j>1)stats.recontacts++
      frames.add(j)
      pressing=now
    }
  }
  for(const j of frames){
    const state=stateAt(m,v,p.delay+(j+.5)/t.rate)
    const impact=t.shapeAt(j)
    assert.equal(impact.soft,soft)
    update(m,{...state,impact})
    assert.ok(cap.geometry!==plain)
    const angle=find('Hammer').rotation.z
    const highest=H[1]+shank*Math.sin(angle)+(crown-crownRadius)*Math.cos(angle)+crownRadius
    near(highest,stringY+impact.hammerMm,1e-7)
    assert.equal(find('Action carriage').position.z,soft?(concert?1:2.55):0)
    // The original straight wires must not remain underneath the moving set.
    assert.ok(find('String course').children.filter(o=>o.isMesh).every(o=>!o.visible))
    for(const [k,w] of impact.wires.entries()){
      const offset=k-(scale.count-1)*.5
      const z=1000*offset*(scale.pitch*(1-scale.at)+scale.spread*scale.at)
      const fan=offset*(scale.spread-scale.pitch)/Math.hypot(scale.x-scale.end[0],scale.y-scale.end[1],scale.z-scale.end[2])
      const core=find('Displaced wire '+(k+1))
      assert.ok(core.visible)
      checkCore(core,w,r,z,fan)
      if(scale.wound)checkCoil(find('Displaced winding '+(k+1)),find('Copper winding'),w,fan)
      ray.ray.origin.set(.462,.215,z*.001)
      const hits=ray.intersectObject(cap)
      if(bypass&&k===0){
        assert.equal(hits.length,0)
        const box=new T.Box3().setFromObject(cap,true)
        assert.ok(box.min.z*1000>z+r)
      }else{
        assert.ok(hits.length>0)
        const gap=stringY+w[79]-1000*hits[0].point.y
        assert.ok(gap>-.012)
        // The reported compression is the maximum across the course.
        // On an off-axis rebound a second wire can be completely free
        // while its neighbour is pressed. Check its actual clearance
        // against the tilted circular crown at the strike line.
        const load=t.ledger[7*j+k]
        if(load===0){
          const x=H[0]+shank*Math.cos(angle)-(crown-crownRadius)*Math.sin(angle)
          const radius=crownRadius+(m<41?6.35:0)
          const sag=radius-Math.sqrt(radius**2-(462-x)**2)
          const arm=z-find('Action carriage').position.z
          const free=Math.max(0,w[79]+sag-impact.hammerMm-arm*impact.roll)
          const error=Math.abs(gap-free)
          stats.freeError=Math.max(stats.freeError,error)
          assert.ok(error<.018,JSON.stringify({m,v,k,j,gap,free,load}))
          if(impact.feltMm>.055&&free>.018){
            assert.ok(gap>0)
            stats.unloaded++
          }
        }else if(impact.feltMm>.055){
          stats.contactError=Math.max(stats.contactError,Math.abs(gap))
          assert.ok(Math.abs(gap)<.018)
          stats.meshContacts++
        }
      }
    }
    stats.frames++
  }
  const resting=stateAt(m,v,-1)
  update(m,resting)
  assert.equal(find('Displaced wires').visible,false)
  assert.equal(find('Action carriage').position.z,0)
  assert.equal(cap.geometry===plain,m>=41)
  assert.equal(cap.material,original)
  assert.equal(cap.position.z,z0)
  const n=find('String course').children.filter(o=>o.isMesh&&o.visible).length
  assert.equal(n,scale.count*(scale.wound?2:1))
}
try {
  for(const [m,v] of [[21,127],[21,54],[31,88],[34,96],[49,127],[60,54],[73,107],[93,84],[108,127]]){
    inspect(m,v,false)
    inspect(m,v,true)
  }
  for(let m=29;m<=40;m++)inspect(m,82,true,true)
  assert.ok(stats.recontacts>0)
  assert.equal(measure(60,0,false,true),null)
  const t=measure(60,64,false,true)
  const impact=t.shapeAt(t.peak)
  update(60,{...stateAt(60,0,strike(60,0).delay),velocity:0,impact})
  assert.equal(cap.geometry,plain)
  const stack=createStackCompanion(),hit=stateAt(60,64,strike(60,64).delay)
  stack.update(60,hit)
  const reference=new T.Box3().setFromObject(stack.root,true)
  stack.update(60,{...hit,impact})
  assert.ok(new T.Box3().setFromObject(stack.root,true).equals(reference))
  stack.dispose()
  for(const m of [21,29,33,34,40,41,60,88,108]){
    inspect(m,79,true)
    inspect(m,79,true,true)
  }
  // F1 in the long shift reaches the treble wire of the pair first
  // during recontact. The other wire is momentarily above the felt.
  assert.ok(stats.unloaded>0)
  measure.shiftStop(false)
  // Check a transition directly between courses, including disposal mid-trace.
  update(60,{...hit,impact})
  update(21,{...hit,impact:measure(21,127,false,true).shapeAt(8)})
  assert.equal(find('Displaced wire 2').visible,false)
  assert.equal(find('Displaced wire 3').visible,false)
  console.log('Crown and wire checks passed',stats)
}finally {
  view.dispose()
  setContactModel(null)
}
