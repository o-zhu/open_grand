// Isolated force experiment. No score velocity, fit to onset times or synthesis
// lookup enters the drive. Coordinates, torques, masses and time below are SI.
import {K, dip, blow, shank, crown, crownRadius, check, trigger, keyLimit, escapeHeight,
  hammerAngle, drivenHeight, linkage, restJack, smooth, mix, unit} from './linkage.mjs'
import {damperPickup, lastDamped, resetTime, returnTime} from './action.mjs'

const {sin,cos,sqrt,abs,min,max}=Math
const g=9.80665, keyRadius=K[0]*.001, arm=shank*.001, feltOffset=(crown-crownRadius)*.001
const travel=dip*.001, atKey=k=>keyRadius*sin(k*keyLimit), keyAt=x=>Math.asin(x/keyRadius)/keyLimit
const off=atKey(trigger), takeUp=atKey(damperPickup), releaseAngle=hammerAngle(escapeHeight)
const checked=1-check/blow, dropped=escapeHeight-1.4/blow
const height=q=>1+(arm*sin(q)+feltOffset*(cos(q)-1))/(blow*.001)

// Hirschkorn (2004), A.1 and A.9, mirrored into the cutaway axes.
// COM coordinates are relative to each body's pin at rest. For the hammer
// preserve the reference distribution while matching the acoustic mass, i.e.
// I_pin = m_acoustic * (dY_crown / dAngle at first contact)^2.
const hammerX=.1022, hammerY=.0145, hammerFriction=.00101
const hammerScale=.01174/(2.90e-5+.01174*(hammerX**2+hammerY**2))
const hammerHeight=q=>hammerX*sin(q)+hammerY*cos(q)
const drive=k=>linkage({key:k,hammer:drivenHeight(k)})
function geometry(k){
  const q=drive(k)
  // Local differentiation of the same moving pins and orientations that are
  // rendered. Average tiny contact transitions over about 0.04 mm of key travel.
  const a=max(0,k-.002), b=min(1,k+.002), l=drive(a), r=drive(b)
  const dx=atKey(b)-atKey(a), rate=s=>(r[s]-l[s])/dx
  const key=rate('key'), w=rate('w'), j=rate('jack'), rep=rate('rep')
  let inertia=0, gravity=0
  function body(m,I,x,y,angle,angular,pin){
    const vx=(pin?(r[pin][0]-l[pin][0])*.001/dx:0)-angular*(x*sin(angle)+y*cos(angle))
    const vy=(pin?(r[pin][1]-l[pin][1])*.001/dx:0)+angular*(x*cos(angle)-y*sin(angle))
    inertia+=m*(vx*vx+vy*vy)+I*angular*angular
    gravity+=m*g*vy
  }
  body(.12008,2.75e-3,-.0514,.0158,q.key,key)
  body(.01196,1.69e-5,-.0502,-.0018,q.w,w)
  body(.00265,7.78e-7,-.0008,.0195,q.jack-restJack,j,'jackPin')
  body(.00371,4.10e-6,-.0021,-.0012,q.rep,rep,'repPin')
  const spring=.0042*(j-w)+.073*(q.rep-q.w)*(rep-w)
  const drag=.0122*key+.000397*(abs(w)+abs(j-w))+.00247*abs(rep-w)
  // The hammer has a one-sided derivative at let-off. Only include the
  // driven branch here. Kinetic energy leaves the key with the free hammer.
  const slope=k>trigger?0:(hammerAngle(drivenHeight(min(trigger,b)))-l.hammer)/(atKey(min(trigger,b))-atKey(a))
  const hammerGravity=hammerScale*g*(hammerX*cos(q.hammer)-hammerY*sin(q.hammer))*slope
  const damper=.005*key/((1-damperPickup)*keyLimit)
  return {inertia,gravity,spring,drag,slope,hammerGravity,damper,key}
}

// A small reusable geometry table keeps manipulation of the force slider cheap.
// The resting pickup and escapement are fixed geometry boundaries. Subdivide
// these tables at the actual pickup and end of load transfer for a lifted tray.
let tables
function geometryTables(){
  function grid(start,end,n){
    const data=Array.from({length:n+1},(_,i)=>{
      const x=i===n?end:mix(start,end,i/n)
      return geometry(x===off?trigger:unit(keyAt(x)))
    })
    return {start,end,n,data}
  }
  return [grid(0,takeUp,96),grid(takeUp,off,160),grid(off,travel,32)]
}

function mechanism(midi,mass,pedal){
  tables??=geometryTables()
  const pitch=unit((midi-21)/87)
  // The pedal is a settled lift fraction (5 mm full), on the same axis as
  // stateAt. The tail first catches up where the two supports are level.
  const catchX=atKey(damperPickup+(1-damperPickup)*pedal)
  const pickupX=midi<=lastDamped&&pedal<1&&catchX<travel?catchX:null
  const damperMass=pickupX===null?0:mix(.018,.009,pitch)
  // An initially seated damper keeps the original rigid pickup impulse. With
  // a raised tray, spread inertia transfer over the yielding contact pad.
  // The assumed 0.30 mm front travel is limited by the available clearance.
  const gap=pickupX===null?0:pickupX-takeUp
  const width=gap<1e-9?0:.00030*gap/Math.hypot(.00030,gap)
  const joined=pickupX===null?null:pickupX+width
  const hammerI=mass*arm**2
  const down=(51-5*pitch)*.001*g, up=.023*g
  const rest=tables[0].data[0]
  // Regulate the resting torque and dry friction to down- and up-weight.
  // The residuals represent balancing and unmodelled sliding losses.
  const balance=((down+up)/2-rest.gravity-rest.hammerGravity*hammerI-rest.spring)/rest.key
  const sliding=(down-up)/2-rest.drag-hammerFriction*rest.slope
  const edges=[...new Set([takeUp,off,travel,pickupX,joined].filter(x=>x!==null&&x<=travel))].sort((a,b)=>a-b)
  const branches=edges.map((end,i)=>{
    const start=edges[i-1]??0
    const grid=tables[start>=off?2:start>=takeUp?1:0]
    const h=start>=off?0:hammerI, d=pickupX!==null&&start>=pickupX?damperMass:0
    const ramp=d>0&&start<joined?{pickupX,width}:null
    const {n,data}=grid
    const values=data.map(q=>{
      const added=d*q.damper**2
      const M=q.inertia+h*q.slope**2+(ramp?0:added)
      const conservative=q.gravity+balance*q.key+q.spring+h*q.hammerGravity+d*g*q.damper
      const friction=q.drag+(h?hammerFriction*q.slope+sliding:0)
      return {M,conservative,friction,added}
    })
    return {offset:grid.start,span:grid.end-grid.start,end,n,values,ramp}
  })
  const slope=tables[1].data.at(-1).slope
  return {branches,hammerI,slope,pickupX,threshold:down,damperMass}
}

function sample({offset,span,n,values,ramp},x){
  const f=n*unit((x-offset)/span), i=min(n-1,Math.floor(f)), a=values[i], b=values[i+1]
  let M=mix(a.M,b.M,f-i), joining=0
  if(ramp){
    const u=unit((x-ramp.pickupX)/ramp.width), added=mix(a.added,b.added,f-i)
    M+=added*smooth(u)
    // Half the rate of entrained mass per metre. Geometric changes of lever
    // ratio are conservative and already included in the p coordinate.
    joining=3*added*u*(1-u)/ramp.width
  }
  return {M,root:sqrt(M),joining,conservative:mix(a.conservative,b.conservative,f-i),friction:mix(a.friction,b.friction,f-i)}
}

// p = sqrt(M(x)) * dx/dt. Then T = p²/2 and dp/dt = Q/sqrt(M).
// This retains the configuration-dependent inertia term without numerically
// differentiating an already differentiated constraint.
const viscous=.08 // N s / m, small residual speed-dependent loss
function derivative(branch,x,p,force){
  const {root,conservative,friction,joining}=sample(branch,x)
  const v=p/root, resistance=friction+viscous*v, pickup=joining*v*v
  return {v,dp:(force-conservative-resistance-pickup)/root,work:force*v,stored:conservative*v,loss:resistance*v,pickup:pickup*v}
}
function rk(branch,load,t,x,p,dt){
  const mid=load(t+.5*dt)
  const a=derivative(branch,x,p,load(t))
  const b=derivative(branch,x+a.v*dt/2,p+a.dp*dt/2,mid)
  const c=derivative(branch,x+b.v*dt/2,p+b.dp*dt/2,mid)
  const d=derivative(branch,x+c.v*dt,p+c.dp*dt,load(t+dt))
  const sum=k=>dt/6*(a[k]+2*b[k]+2*c[k]+d[k])
  return {x:x+sum('v'),p:p+sum('dp'),work:sum('work'),stored:sum('stored'),loss:sum('loss'),pickup:sum('pickup')}
}
function integrate(model,peak,rise,step){
  const {branches,pickupX,hammerI,slope}=model
  const load=t=>peak*smooth(t/rise)
  const energy={input:0,stored:0,friction:0,pickup:0,launch:0,stop:0}
  let t=0,x=0,p=0,index=0,omega=0
  let pickup=null,escapement=null,bottom=null,started=null
  const trace=[{t,x,v:0}]
  // Guard the singular case of a load infinitesimally above breakaway.
  while(t<rise+6){
    const branch=branches[index], {root,conservative,friction}=sample(branch,x)
    // Complementarity on the descending branch. Wait without creep until the
    // load can overcome the contact resistance, or stop if it never will.
    if(p===0){
      const needed=conservative+friction
      if(peak<=needed+1e-12)break
      if(load(t)<needed){
        let lo=t,hi=rise
        for(let n=0;n<36;n++){
          const m=(lo+hi)/2
          if(load(m)<needed)lo=m
          else hi=m
        }
        t=hi
        trace.push({t,x,v:0})
      }
      started??=t
    }
    let dt=min(step,.000035*root/max(p,1e-8))
    if(branch.ramp){
      const dx=branch.ramp.width/40
      dt=min(dt,dx*root/max(p,1e-8),sqrt(2*dx/peak)*root)
    }
    let next=rk(branch,load,t,x,p,dt)
    const event=next.x>=branch.end, stopped=next.p<0
    if(event||stopped){
      // End the time step exactly at each equation change or zero velocity.
      let lo=0,hi=dt
      for(let n=0;n<30;n++){
        const m=(lo+hi)/2, q=rk(branch,load,t,x,p,m)
        if(q.x>=branch.end||q.p<0)hi=m
        else lo=m
      }
      dt=hi
      next=rk(branch,load,t,x,p,dt)
    }
    t+=dt
    x=min(branch.end,next.x)
    p=max(0,next.p)
    energy.input+=next.work
    energy.stored+=next.stored
    energy.friction+=next.loss
    energy.pickup+=next.pickup
    const v=p/sample(branch,x).root
    trace.push({t,x,v})
    if(x<branch.end)continue
    if(x===pickupX){
      pickup=t
      const after=branches[index+1]
      if(!after.ramp){
        // Rigid limit. Conserve projected momentum across the impulse.
        const before=p*p/2, rootAfter=sample(after,x).root
        p*=sample(branch,x).root/rootAfter
        trace.at(-1).out=p/rootAfter
        energy.pickup+=before-p*p/2
      }
    }
    if(x===off){
      escapement=t
      omega=slope*v
      energy.launch=.5*hammerI*omega*omega
      p=v*sample(branches[index+1],x).root
    }else if(x===travel){
      bottom=t
      break
    }
    index++
  }
  energy.stop=p*p/2
  energy.residual=energy.input-energy.friction-energy.stored-energy.pickup-energy.launch-energy.stop
  function position(t){
    let l=0,h=trace.length-1
    if(t>=trace[h].t)return trace[h].x
    while(h-l>1){
      const i=(h+l)>>1
      if(trace[i].t>t)h=i
      else l=i
    }
    // Cubic Hermite interpolation retains the two distinct key speeds
    // either side of the pickup impulse when scrubbing at sub-step times.
    const a=trace[l],b=trace[h],dt=b.t-a.t,u=(t-a.t)/dt
    const y=mix(a.x,b.x,smooth(u))+dt*u*(1-u)*((1-u)*(a.out??a.v)-u*b.v)
    return min(b.x,max(a.x,y))
  }
  return {load,energy,omega,position,started,escapement,pickup,bottom,end:t,maxKey:unit(keyAt(x)),timedOut:!bottom&&p>0}
}

// Mean gravitational torque over an arc. The rise therefore uses exactly
// the change in gravitational potential between let-off and the string.
function gravity(a,b){
  if(abs(b-a)<1e-9)return g*hammerScale*(hammerX*cos(a)-hammerY*sin(a))
  return g*hammerScale*(hammerHeight(b)-hammerHeight(a))/(b-a)
}
function flight(midi,motion,I,contactFn){
  const {escapement,omega}=motion
  if(escapement===null)return {hit:false,delay:null,apex:null,caught:null,settled:null,
    speed:0,launch:0,contact:0,rebound:0,flight:null,follow:null}
  const friction=hammerFriction/I, up=gravity(releaseAngle,0)+friction
  const remaining=omega*omega+2*up*releaseAngle
  const hit=remaining>0
  const arrival=hit?sqrt(remaining):0, speed=arm*arrival
  const duration=hit?-2*releaseAngle/(omega+arrival):omega/up
  const top=escapement+duration, angle=hit?0:releaseAngle+omega*duration*.5
  const launch=omega*(arm*cos(releaseAngle)-feltOffset*sin(releaseAngle))
  const result=hit?contactFn?.(speed):null, register=unit((midi-21)/87)
  const contact=hit?result?.contact??mix(.0042,.00086,register):0
  const rebound=hit?result?.rebound??(.37+.11*register)*speed:0
  if(!Number.isFinite(contact)||contact<0||!Number.isFinite(rebound)||rebound<0)
    throw new RangeError('Contact duration and rebound speed must be nonnegative finite numbers')
  const start=rebound/arm
  function descent(rest){
    const target=hammerAngle(rest), down=gravity(angle,target)-friction
    return {rest,down,settled:top+contact+2*(angle-target)/(start+sqrt(start*start+2*down*(angle-target)))}
  }
  // An exceptionally weak strike can run out of aftertouch. If the key
  // has not seated the backcheck, the hammer rests on the repetition lever.
  const checkPath=descent(checked)
  const checks=hit&&motion.bottom!==null&&motion.bottom<=checkPath.settled
  const {rest,down,settled}=checks?checkPath:descent(dropped)
  function follow(t){
    const dt=t-escapement, f=t-top-contact
    if(t<top)return ['Free flight',height(releaseAngle+dt*(omega-.5*up*dt)),0]
    if(t<top+contact)return ['Contact',1,sin(Math.PI*(t-top)/contact)]
    if(t<settled)return [hit?'Rebound':'Drop',height(angle-f*(start+.5*down*f)),0]
    return [checks?'Checked':'Drop',rest,0]
  }
  const checkSpeed=checks?arm*(start+down*(settled-top-contact)):0
  return {hit,delay:hit?top:null,apex:top,caught:checks?settled:null,checkSpeed,settled,speed,launch,
    contact,rebound,flight:duration,follow}
}

function bounded(name,value,low,high){
  if(!Number.isFinite(value)||value<low||value>high)
    throw new RangeError(name+' must be between '+low+' and '+high)
  return value
}

// Peak is the commanded load, which can peak after key bottom. The only
// callback argument is the actual impact speed at the crown in m/s.
export function forwardPress(midi,peakNewtons,hammerMassKg,contactFn,options={}){
  if(!Number.isInteger(midi)||midi<21||midi>108)throw new RangeError('Expected a piano note from 21 to 108')
  const peak=bounded('Peak force (N)',peakNewtons,0,50)
  const mass=bounded('Effective hammer mass (kg)',hammerMassKg,.003,.025)
  const rise=bounded('Rise time (s)',options.rise??.06,.001,.5)
  const step=bounded('Maximum step (s)',options.step??.000125,.000005,.001)
  const hold=bounded('Hold time (s)',options.hold??.3,0,10)
  const pedal=options.pedal??false
  const lift=typeof pedal==='boolean'?+pedal:bounded('Damper lift',pedal,0,1)
  const model=mechanism(midi,mass,lift)
  const motion=integrate(model,peak,rise,step)
  const {energy,started,pickup,escapement,bottom,maxKey,timedOut}=motion
  const {follow,...free}=flight(midi,motion,model.hammerI,contactFn)
  energy.impact=.5*mass*free.speed*free.speed
  const outcome=free.hit?'hit':escapement===null?'stall':'fall-short'
  const release=max(hold,rise+.04,motion.end+.04,(free.settled??0)+.04)
  const length=release+returnTime
  const forceAt=t=>motion.load(t)*(1-smooth((t-release)/.012))
  const effectiveMass=model.branches[0].values[0].M
  function at(t){
    let key=0,hammer=0,compression=0,phase='Rest',jackHold=-1,ready=true
    const u=unit((t-release)/returnTime)
    if(t>=0&&t<length){
      key=unit(keyAt(motion.position(t)))*(1-smooth(u))
      const support=drivenHeight(key)
      if(escapement!==null&&t>=escapement){
        if(u===0){
          ;[phase,hammer,compression]=follow(t)
          ready=false
        }else{
          // Prescribed check release and repetition, as in the score action.
          hammer=mix(free.caught!==null?checked:dropped,support,smooth((u-.03)/.21))
          jackHold=.05-.16*smooth((u-.18)/.21)
          ready=t+1e-12>=release+resetTime
          phase=ready?'Return':'Repetition'
        }
      }else{
        hammer=support
        phase=u>0?(key>0?'Return':'Rest'):
          t>=max(motion.end,rise)&&escapement===null?'Stall':
          started===null||t<started?'Rest':'Drive'
        ready=u>0||key===0
      }
    }
    const damper=midi<=lastDamped?max(lift,unit((key-damperPickup)/(1-damperPickup))):0
    const x=atKey(key), branch=model.branches.find(b=>x<b.end)??model.branches.at(-1)
    return {key,hammer:unit(hammer),damper,pedal,phase,jackHold,compression,ready,
      force:forceAt(t),effectiveMass:sample(branch,x).M}
  }
  return {midi,peakNewtons,mass,rise,started,pickup,escapement,bottom,release,length,maxKey,
    ...free,outcome,at,forceAt,energy,effectiveMass,threshold:model.threshold,damperMass:model.damperMass,timedOut}
}
