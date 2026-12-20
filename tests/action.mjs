import assert from 'node:assert/strict'
import * as T from 'three'
import {strike,stateAt,setContactModel,returnTime,resetTime,planRepeat,damperPickup} from '../src/action/action.mjs'
import {keyFor,drivenHeight,linkage,around,turn,sub,capstan,roller,jackLength,radius,button,tender,
  K,H,W,R,U,restJack,keyLimit,escapeHeight,trigger,blow,dip,check,letOff} from '../src/action/linkage.mjs'
import {createAction,createStackCompanion,samePose} from '../src/action/scene.mjs'

function near(a,b,tolerance=1e-8){
  assert.ok(Math.abs(a-b)<=tolerance,`${a} should be within ${tolerance} of ${b}`)
}
const results={}
near(K[0]*Math.sin(keyLimit),dip)
assert.ok(drivenHeight(damperPickup)>=1/3&&drivenHeight(damperPickup)<=.5)
for(let m=21;m<=108;m++){
  let last={delay:Infinity,speed:0}
  for(let v=1;v<=127;v++){
    const p=strike(m,v)
    assert.ok(p.delay<last.delay&&p.speed>last.speed)
    assert.ok(p.contact>0&&p.caught>p.delay+p.contact)
    const before=stateAt(m,v,p.escapement),contact=stateAt(m,v,p.delay),caught=stateAt(m,v,p.caught)
    near(before.key,trigger)
    near((1-before.hammer)*blow,letOff)
    near(contact.hammer,1)
    near((1-caught.hammer)*blow,check)
    assert.equal(contact.phase,'Contact')
    assert.equal(caught.phase,'Checked')
    assert.equal(caught.damper,m<=91?1:0)
    near(p.launch**2-2*9.80665*letOff*.001,p.speed**2)
    // Compare incoming speed to the derivative at the end of free flight.
    const dt=.0000001
    near((1-stateAt(m,v,p.delay-dt).hammer)*blow*.001/dt,p.speed,1e-6)
    last=p
  }
}
results.strikes=88*127
const quiet=strike(60,0)
assert.equal(quiet.speed,0)
near(stateAt(60,0,1e-6).hammer,0,1e-9)
for(let j=0;j<=7000;j++){
  const s=stateAt(60,0,j/10000,.61)
  assert.ok(s.hammer<1&&s.phase!=='Contact'&&s.phase!=='Checked')
}
results.silentGapMm=blow*(1-stateAt(60,0,quiet.delay).hammer)
near(results.silentGapMm,letOff-quiet.launch**2*1000/(2*9.80665))
const min={},max={}
function sample(k,v){
  assert.ok(Number.isFinite(v),k)
  min[k]=Math.min(min[k]??Infinity,v)
  max[k]=Math.max(max[k]??-Infinity,v)
}
// Contact pairs are evaluated in the frame of their respective levers.
// Positive distance means clearance. The jack has a radiused cap.
for(const v of [0,1,64,127]){
  for(let j=0;j<=6900;j++){
    const t=j/10000,s=stateAt(60,v,t,.61)
    const l=linkage(s)
    const [x,y]=turn(sub(l.bearing,l.jackPin),-l.jack)
    const gap=Math.hypot(Math.max(0,Math.abs(x)-1.17),Math.max(0,y-jackLength+.72))-radius-.72
    sample('jack',gap)
    if(s.phase==='Drive')sample('jackDrive',gap)
    const cap=around(around([capstan[0],capstan[1]-5.5],K,l.key),W,-l.w)
    sample('capstan',cap[1]+5.5-capstan[1])
    const shelf=turn(sub(l.bearing,l.repPin),-l.rep)[1]-(roller(0)[1]-R[1])
    sample('shelf',shelf)
    sample('button',button[1]-turn(tender,l.jack-restJack,l.jackPin)[1])
    const seat=around([462.99,104.25],K,l.key-keyLimit)
    const [dx,dy]=turn(sub(turn([134,-25],l.hammer,H),seat),.475+keyLimit-l.key)
    if(Math.abs(dy)<15.9)sample('check',-dx)
    if(s.phase==='Checked'){
      near(dx,0,.05)
      assert.ok(gap>1)
    }
    if(s.key>=damperPickup){
      const lever=around([495,35.84],U,-Math.asin(5*s.damper/51))
      const tab=around([495,31.831],K,l.key)
      sample('damper',lever[1]-tab[1])
    }
  }
}
assert.ok(min.jack>-.02&&max.jackDrive<.04)
near(min.capstan,0)
near(max.capstan,0)
assert.ok(min.shelf>=-1e-8&&min.button>=-1e-8)
assert.ok(min.check>-.05)
assert.ok(min.damper>-.05&&max.damper<.05)
results.clearancesMm={min,max}
for(let i=0;i<=1000;i++)near(drivenHeight(keyFor(escapeHeight*i/1000)),escapeHeight*i/1000)

// Vary the contact law independently of the key. Even a staccato key
// released before the end of contact must never snap the hammer to rest.
const base=strike(60,64)
for(const [contact,rebound] of [[.00062,1.92],[.0038,.41],[.007,.01],[.01,0]]){
  setContactModel(()=>({contact,rebound}))
  const p=strike(60,64)
  near(p.delay,base.delay)
  near(p.contact,contact)
  near(p.rebound,rebound)
  near(stateAt(60,64,p.delay+contact*.5).compression,1)
  near((1-stateAt(60,64,p.caught).hammer)*blow,check)
  for(const held of [0,p.delay+.004,p.caught,.25]){
    let prev=stateAt(60,64,p.delay,held)
    for(let i=1;i<=3800;i++){
      const t=p.delay+i*.0001
      const s=stateAt(60,64,t,held)
      for(const field of ['key','hammer','damper'])assert.ok(s[field]>=0&&s[field]<=1)
      assert.ok(Math.abs(s.hammer-prev.hammer)<.006)
      if(prev.ready)assert.ok(s.ready)
      prev=s
    }
    assert.equal(prev.phase,'Rest')
  }
}
setContactModel(null)
assert.deepEqual(strike(60,64),base)
const held=.4
assert.equal(stateAt(60,64,held+resetTime-.0001,held).ready,false)
assert.equal(stateAt(60,64,held+resetTime,held).ready,true)
assert.equal(stateAt(60,64,held+returnTime+.001,held,true).damper,1)
assert.equal(stateAt(92,64,held+returnTime+.001,held,true).damper,0)
assert.ok(stateAt(60,64,held+.014,held).hammer>stateAt(60,64,held,held).hammer)
let solved=0,worst=0
for(const oldV of [1,22,64,127])for(const velocity of [1,4,33,66,127]){
  const old={start:0,velocity:oldV,end:strike(60,oldV).delay+.015,from:0}
  assert.equal(planRepeat(60,velocity,old.end+.01,old),null)
  for(let j=30;j<300;j+=2){
    const time=old.end+j*.001,p=planRepeat(60,velocity,time,old)
    if(!p)continue
    const s=stateAt(60,oldV,time-p.delay,old.end)
    assert.ok(s.ready)
    const first=stateAt(60,velocity,0,1,false,p.initialKey)
    near(first.key,s.key,2e-6)
    near(first.hammer,s.hammer,3e-6)
    near(p.speed,strike(60,velocity).speed)
    assert.ok(p.delay<=strike(60,velocity).delay)
    solved++
    worst=Math.max(worst,Math.abs(first.key-s.key))
  }
}
results.repeats={solved,worst}

// Independent geometry checks using the displayed meshes in world coordinates.
const unmoving={midi:60,...stateAt(60,64,-1),elapsed:.91,soft:false,concert:true}
assert(samePose(unmoving,{...unmoving,elapsed:1.17}))
for(const change of [{midi:61},{hammer:.01},{key:.01},{jackHold:.1},{damper:.1},
    {pedal:.1},{soft:true},{concert:false},{impact:{}}]){
  assert(!samePose(unmoving,{...unmoving,...change}),JSON.stringify(change))
  assert(!samePose({...unmoving,...change},unmoving),JSON.stringify(change))
}
const study=createAction()
const item=name=>study.scene.getObjectByName(name)
const bounds=o=>new T.Box3().setFromObject(o,true)
const head=item('Hammer head')
let meshError=0
for(let i=0;i<=100;i++){
  const s=stateAt(60,64,strike(60,64).delay*i/100)
  study.update(60,s)
  study.scene.updateMatrixWorld(true)
  meshError=Math.max(meshError,Math.abs(1000*bounds(head).max.y-(190-(1-s.hammer)*blow)))
}
assert.ok(meshError<.05)
results.meshCrownMaxErrorMm=meshError
for(let midi=21;midi<=108;midi++){
  const p=strike(midi,64)
  study.update(midi,stateAt(midi,64,p.delay))
  study.scene.updateMatrixWorld(true)
  near(1000*bounds(head).max.y,190,.004)
  const cores=item('String course').children.filter(o=>o.visible&&o.name==='Music wire')
  assert.equal(cores.length,midi<29?1:midi<34?2:3)
  assert.equal(item('Damping system').visible,midi<=91)
  const sharp=[1,3,6,8,10].includes(midi%12)
  assert.equal(item('Sharp').visible,sharp)
  assert.equal(item('Front rail and pin').position.x,sharp?56:0)
  assert.ok(study.points().every(p=>p.position.every(Number.isFinite)))
}
study.update(60,stateAt(60,64,-1))
study.scene.updateMatrixWorld(true)
const low=bounds(item('Underlever')).min.y
study.update(60,stateAt(60,64,base.caught))
study.scene.updateMatrixWorld(true)
const rise=(bounds(item('Underlever')).min.y-low)*1000
assert.ok(rise>5&&rise<7)
study.dispose()
const companion=createStackCompanion()
companion.update(29,stateAt(29,60,strike(29,60).delay))
near(bounds(companion.head).max.y,196.35,.004)
companion.dispose()
console.log('Action checks passed',JSON.stringify(results,null,2))
