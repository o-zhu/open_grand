import assert from 'node:assert/strict'
import {forwardPress} from '../src/action/force.mjs'
import {damperPickup,lastDamped} from '../src/action/action.mjs'
import {damperLift} from '../src/action/pedals.mjs'
import {trigger} from '../src/action/linkage.mjs'
import {scale} from '../src/audio/scale.mjs'
import {voicing} from '../src/audio/voicing.mjs'

const press=(m,f,pedal,step)=>forwardPress(m,f,voicing(scale[m-21]).mass,null,{pedal,step})
const near=(a,b,tol=1e-9)=>assert.ok(Math.abs(a-b)<=tol,JSON.stringify({a,b,tol}))
const crossover=(trigger-damperPickup)/(1-damperPickup)
const contactKey=lift=>damperPickup+(1-damperPickup)*lift

// The previous boolean-only experiment, with a fixed 8.615 g hammer.
for(const [pedal,speed,delay,bottom,loss] of [
  [false,2.4153230736076594,.06471797806929903,.066562149737779,.00042068271305461917],
  [true,2.488219329950062,.06432842435851116,.06609215145396793,0]
]){
  const r=forwardPress(60,5,.008615,null,{pedal})
  near(r.speed,speed,1e-8)
  near(r.delay,delay)
  near(r.bottom,bottom)
  near(r.energy.pickup,loss)
  assert.equal(r.at(-1).pedal,pedal)
}
for(const pedal of [-.01,1.01,NaN,Infinity,'0.5'])assert.throws(()=>press(60,5,pedal),RangeError)
const stats={cases:0,worstResidual:0,gravityError:0,quarterStep:{cases:0,speed:0,time:0,dip:0}}
for(const m of [21,60,lastDamped,lastDamped+1,108]){
  for(const f of [.45,.50,.55,.57,.60,.70,1.5,5,16]){
    const free=press(m,f,1)
    let previousPickup=0
    for(let i=0;i<=128;i++){
      const pedal=i/128,r=press(m,f,pedal),e=r.energy
      const damped=m<=lastDamped
      stats.cases++
      if(i===0||i===128){
        const {at,forceAt,...result}=r
        const {at:sample,forceAt:load,...original}=press(m,f,!!pedal)
        assert.deepEqual(result,original)
        near(at(r.release).damper,sample(r.release).damper)
        near(forceAt(r.rise),load(r.rise))
      }
      assert.ok(!r.timedOut&&r.maxKey>=0&&r.maxKey<=1)
      assert.equal(r.at(-1).pedal,pedal)
      near(r.threshold,free.threshold)
      for(const t of [-1,r.pickup??0,r.escapement??r.started??0,r.release,r.length-.03,r.length]){
        const s=r.at(t)
        const raised=Math.max(pedal,(s.key-damperPickup)/(1-damperPickup))
        near(s.damper,damped?raised:0)
        assert.ok(s.effectiveMass>0)
      }
      if(damped&&pedal<1&&r.maxKey>=contactKey(pedal)){
        assert.ok(r.pickup>0)
        near(r.at(r.pickup).key,contactKey(pedal))
        near(r.at(r.pickup).damper,pedal)
        assert.ok(r.pickup>previousPickup)
        previousPickup=r.pickup
        if(r.bottom)assert.ok(r.pickup<r.bottom)
      }else{
        assert.equal(r.pickup,null)
        near(e.pickup,0)
      }
      // Once the jack is free, subsequent pickup can still load the key
      // before bottom but cannot change the hammer's flight.
      if(!damped||pedal>=crossover){
        assert.equal(r.speed,free.speed)
        assert.equal(r.delay,free.delay)
        if(!damped)assert.deepEqual(r.energy,free.energy)
      }
      assert.ok(e.pickup>=0&&e.friction>=0&&e.impact<=e.launch&&e.launch<=e.input+1e-12)
      if(e.input>0)stats.worstResidual=Math.max(stats.worstResidual,Math.abs(e.residual/e.input))
      if(r.bottom&&free.bottom){
        // The hand raises the damper only the distance left above the tray.
        const work=r.damperMass*9.80665*.005*(1-pedal)
        stats.gravityError=Math.max(stats.gravityError,Math.abs(e.stored-free.energy.stored-work))
      }
    }
  }
}
assert.ok(stats.worstResidual<1e-6)
assert.ok(stats.gravityError<8e-7)
// User-facing slider positions include the initial lost motion of the pedal.
assert.equal(press(60,.55,damperLift(.60)).outcome,'fall-short')
assert.equal(press(60,.55,damperLift(.65)).outcome,'hit')
assert.ok(press(60,.5,.25).maxKey>press(60,.5,0).maxKey)
const late=press(60,5,damperLift(.95))
assert.ok(late.delay<late.pickup&&late.pickup<late.bottom&&late.energy.pickup>0)
const simultaneous=press(60,5,crossover)
near(simultaneous.escapement,simultaneous.pickup)

// Resolve both sides of the pickup/let-off crossing and both physical stops.
// Applying a single rigid impulse at partial lift would fail at let-off.
for(const m of [21,60,lastDamped])for(const f of [.7,1.5,5,16]){
  for(const pedal of [0,crossover,1]){
    const a=press(m,f,Math.max(0,pedal-1e-7)),b=press(m,f,Math.min(1,pedal+1e-7))
    near(a.speed,b.speed,1e-5)
    near(a.delay,b.delay,1e-7)
    near(a.bottom,b.bottom,1e-7)
    near(a.energy.pickup,b.energy.pickup,1e-8)
  }
}
const q=stats.quarterStep
for(const m of [21,60,lastDamped])for(const f of [.5,.55,.57,.7,1.5,5,16]){
  for(const pedal of [1e-8,.01,.1,.35,.72,.75,.765,crossover,crossover-1e-10,.8,.9,.98,1-1e-8]){
    const a=press(m,f,pedal),b=press(m,f,pedal,.00003125)
    assert.equal(a.outcome,b.outcome)
    q.cases++
    q.speed=Math.max(q.speed,Math.abs(a.speed-b.speed))
    q.dip=Math.max(q.dip,Math.abs(a.maxKey-b.maxKey))
    for(const k of ['pickup','bottom','escapement','delay','settled']){
      assert.equal(a[k]===null,b[k]===null)
      if(a[k]!==null)q.time=Math.max(q.time,Math.abs(a[k]-b[k]))
    }
  }
}
assert.ok(q.speed<1e-4&&q.dip<1e-5&&q.time<.00003)
console.log(JSON.stringify(stats,null,2))
