import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {forwardPress} from '../src/action/force.mjs'
import {K,blow,keyLimit,trigger,escapeHeight,drivenHeight,letOff,hammerAngle} from '../src/action/linkage.mjs'
import {damperPickup,lastDamped,returnTime,resetTime} from '../src/action/action.mjs'
import {scale} from '../src/audio/scale.mjs'
import {voicing} from '../src/audio/voicing.mjs'
import {laboratory} from '../src/audio/analysis.mjs'

const mass=m=>voicing(scale[m-21]).mass
const press=(m,f,options)=>forwardPress(m,f,mass(m),null,options)
const near=(a,b,tol=1e-9)=>assert.ok(Math.abs(a-b)<=tol,JSON.stringify({a,b,tol}))
const x=s=>.001*K[0]*Math.sin(s.key*keyLimit), y=s=>.001*blow*s.hammer
const results={}
const low=press(60,.2), stall=press(60,.5), miss=press(60,.55), quiet=press(60,.57), full=press(60,5)
near(low.maxKey,0)
near(low.energy.input,0)
near(low.threshold,(51-5*39/87)*.00980665)
near(press(60,low.threshold).maxKey,0)
assert.ok(stall.maxKey>damperPickup&&stall.maxKey<trigger)
assert.equal(stall.outcome,'stall')
assert.equal(stall.escapement,null)
assert.equal(stall.bottom,null)
assert.equal(stall.at(stall.release).phase,'Stall')
assert.equal(miss.outcome,'fall-short')
assert.ok(miss.escapement>0&&miss.apex>miss.escapement)
assert.ok(miss.at(miss.apex).hammer>escapeHeight&&miss.at(miss.apex).hammer<1)
near(miss.at(miss.settled).hammer,1-(letOff+1.4)/blow)
assert.ok(quiet.hit&&quiet.speed>0&&quiet.speed<.2)
const weakTreble=press(108,.476)
assert.equal(weakTreble.caught,null) // The check never seats on this weak treble blow.
assert.equal(weakTreble.outcome,'hit')
assert.equal(weakTreble.at(weakTreble.settled).phase,'Drop')
for(const p of [low,stall,miss,quiet,full]){
  near(p.length-p.release,returnTime)
  near(p.forceAt(-1),0)
  near(p.forceAt(0),0)
  near(p.forceAt(p.rise/2),p.peakNewtons/2)
  near(p.forceAt(p.rise),p.peakNewtons)
  near(p.forceAt(p.length),0)
  if(!p.hit){
    near(p.contact,0)
    near(p.speed,0)
    assert.equal(p.delay,null)
    assert.equal(p.caught,null)
  }
  let prev=0
  for(let i=-1;i<=1400;i++){
    const t=i*p.length/1400,s=p.at(t)
    for(const z of [s.key,s.hammer,s.compression,s.damper])assert.ok(z>=0&&z<=1)
    assert.ok(s.effectiveMass>0)
    if(!p.hit)assert.ok(s.phase!=='Contact'&&s.phase!=='Checked'&&s.hammer<1)
    if(!p.escapement||t<p.escapement)near(s.hammer,drivenHeight(s.key))
    if(t<=p.release)assert.ok(s.key>=prev-1e-10)
    if(t>=p.release+p.length/1400)assert.ok(s.key<=prev+1e-10)
    prev=s.key
  }
  near(p.at(p.length).key,0)
  near(p.at(p.length).hammer,0)
  assert.equal(p.at(p.length).phase,'Rest')
  assert.ok(p.at(p.length).ready)
}

// Check the impulses independently of the solver's own energy quadrature.
const dt=1e-7
function speeds(p,t){
  const l=p.at(t-dt),r=p.at(t+dt),s=p.at(t)
  return {before:l.effectiveMass,after:r.effectiveMass,u:(x(s)-x(l))/dt,v:(x(r)-x(s))/dt}
}
const pick=speeds(full,full.pickup),off=speeds(full,full.escapement)
assert.ok(pick.after>pick.before&&pick.u>pick.v)
near(pick.before*pick.u,pick.after*pick.v,1e-6)
near(full.energy.pickup,.5*(pick.before*pick.u**2-pick.after*pick.v**2),2e-7)
near(full.at(full.pickup).key,damperPickup)
near(full.at(full.escapement).key,trigger)
near(full.at(full.escapement).hammer,escapeHeight)
near(off.u,off.v,1e-5)
near(full.energy.launch,.5*(off.before-off.after)*off.u**2,2e-7)
near((y(full.at(full.delay))-y(full.at(full.delay-dt)))/dt,full.speed,3e-6)
near(full.energy.impact,.5*mass(60)*full.speed**2)
const theta=hammerAngle(escapeHeight), reference=.01174*(.1022**2+.0145**2)+2.9e-5
const hammerKg=.01174*mass(60)*.13**2/reference
const comRise=.0145*(1-Math.cos(theta))-.1022*Math.sin(theta)
near(full.energy.launch-full.energy.impact,hammerKg*9.80665*comRise-.00101*theta,1e-10)
assert.equal(full.at(full.delay).phase,'Contact')
near(full.at(full.delay+.5*full.contact).compression,1)
assert.equal(full.at(full.caught).phase,'Checked')
near(full.at(full.caught).hammer,1-12.7/blow)
assert.ok(full.at(full.release+resetTime).ready)
assert.ok(full.forceAt(full.started)>0)
near(full.forceAt(full.started),full.threshold,1e-9)
assert.equal(press(60,.55,{pedal:true}).outcome,'hit')
assert.ok(press(60,5,{pedal:true}).speed>full.speed)
assert.ok(press(60,5,{rise:.12}).speed<full.speed)
assert.ok(press(60,5,{rise:.03}).speed>full.speed)
assert.ok(forwardPress(60,5,.012).speed<full.speed)
assert.ok(forwardPress(60,5,.006).speed>full.speed)
const strong=press(60,16)
assert.ok(strong.forceAt(strong.escapement)<16)

// A real contact solve receives the unrounded impact speed, even below the
// quietest scored attack. It has no effect on the preceding motion.
const probe=laboratory(new WebAssembly.Module(readFileSync(new URL('../src/audio/physical.wasm',import.meta.url))))
let calls=0
for(const [m,f] of [[60,.5],[60,.55],[60,.57],[60,5],[21,16],[108,16]]){
  const ref=press(m,f)
  let measurement
  const p=forwardPress(m,f,mass(m),speed=>{
    calls++
    near(speed,ref.speed)
    return measurement=probe.bySpeed(m,speed)
  })
  assert.equal(p.hit,!!measurement)
  if(!p.hit)continue
  near(p.delay,ref.delay)
  near(p.contact,measurement.contact)
  near(p.rebound,measurement.rebound)
  near(p.energy.impact,measurement.joules,p.energy.impact*1e-6)
}
assert.equal(calls,4)

let count=0,worstResidual=0,smallestMass=Infinity,largestMass=0
for(let m=21;m<=108;m++){
  let speed=0,delay=Infinity
  for(const f of [.20,.5,.55,.7,1,1.5,2,3,5,10,16]){
    const p=press(m,f)
    assert.ok(!p.timedOut&&p.maxKey>=0&&p.maxKey<=1)
    const e=p.energy
    if(e.input>0)worstResidual=Math.max(worstResidual,Math.abs(e.residual/e.input))
    assert.ok(e.impact<=e.launch&&e.launch<=e.input+1e-12)
    assert.ok(e.friction>=0&&e.pickup>=0)
    smallestMass=Math.min(smallestMass,p.effectiveMass)
    largestMass=Math.max(largestMass,p.effectiveMass)
    if(p.hit){
      assert.ok(p.speed>speed&&p.delay<delay)
      assert.ok(p.escapement<p.delay&&p.delay+p.contact<p.settled&&p.settled<p.release)
      assert.equal(m<=lastDamped,p.pickup!==null)
      if(m<=lastDamped)assert.ok(p.pickup<p.escapement)
      speed=p.speed
      delay=p.delay
    }else assert.equal(speed,0)
    count++
  }
  const pedal=press(m,5,{pedal:true})
  assert.equal(pedal.pickup,null)
  near(pedal.energy.pickup,0)
  near(pedal.at(-1).damper,+(m<=lastDamped))
  if(m>lastDamped)near(pedal.speed,press(m,5).speed)
}
assert.ok(worstResidual<1e-6)
results.sweep={count,smallestMass,largestMass,worstResidual}
let speedError=0,timeError=0,dipError=0
for(const [m,f] of [[21,.58],[60,.5],[60,.55],[60,.57],[60,5],[60,16],[108,.476],[108,.48],[108,16]]){
  const a=press(m,f),b=press(m,f,{step:.00003125})
  assert.equal(a.outcome,b.outcome)
  speedError=Math.max(speedError,Math.abs(a.speed-b.speed))
  dipError=Math.max(dipError,Math.abs(a.maxKey-b.maxKey))
  for(const key of ['pickup','escapement','bottom','delay','settled']){
    assert.equal(a[key]===null,b[key]===null)
    if(a[key]!==null)timeError=Math.max(timeError,Math.abs(a[key]-b[key]))
  }
}
results.quarterStep={speedError,timeError,dipError}
assert.ok(speedError<1e-4&&timeError<.00003&&dipError<1e-5,JSON.stringify(results.quarterStep))

// Broad scales read from the two published load-cell graphs.
// A smooth approximation to each ramp cannot reproduce those exact inputs.
const forte=press(60,10,{rise:.060}),piano=press(60,1.5,{rise:.190})
assert.ok(forte.bottom>.04&&forte.bottom<.08)
assert.ok(piano.bottom>.14&&piano.bottom<.24)
results.loadCellScale={forte:forte.bottom,piano:piano.bottom}
results.middleC={speed:full.speed,delay:full.delay,threshold:full.threshold,energy:full.energy}
for(const args of [[60,-1,.009],[60,5,NaN],[60,5,.009,null,{step:0}],[60,5,.009,null,{rise:0}],[20,5,.009],
  [60,5,.009,()=>({contact:.01,rebound:-1})]])assert.throws(()=>forwardPress(...args),RangeError)
console.log(JSON.stringify(results,null,2))
