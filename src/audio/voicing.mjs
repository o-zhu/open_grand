import upper from './upper.json' with {type:'json'}
import {hall} from './hall.mjs'
import {woundModes} from './winding.mjs'
import {shiftMm} from '../action/shift.mjs'
import shank from './shank.json' with {type:'json'}
import participation from './participation.json' with {type:'json'}
import {trayRate} from '../action/pedals.mjs'
import {termination} from './termination.mjs'
import freeLengths from './duplex.json' with {type:'json'}
import {coastDistance,escapeGap} from '../action/action.mjs'
import {check} from '../action/linkage.mjs'
import pressurePhase from './phase.json' with {type:'json'}
import directivity from './directivity.json' with {type:'json'}
import residues from './residues.json' with {type:'json'}
import {boardDB,bridgeAdmittance} from '../board/board.mjs'
// All coefficients are low-dimensional physical or radiation parameters.
// Table III, Chabassier et al., JASA 134 (2013). SI stiffness is rescaled
// to mm compression before interpolation to avoid interpolating unlike units.
const hammer = [
  [21,12.9,2.4,4e8],[27,12,2.4,4e8],[36,10.2,2.27,2e9],
  [53,9,2.4,1e9],[73,7.9,2.6,2.8e10],[91,6.77,3,2.3e11],
  [108,5.6,3,3.8e11]
].map(([m,g,p,k])=>[m,g*.001,p,Math.log(k*10**(-3*p))])
export const interp=(x,pts,k=1)=>{
  let j=1;while(j<pts.length-1&&x>pts[j][0])j++
  const p=pts[j-1],r=pts[j]
  return p[k]+(r[k]-p[k])*Math.min(1,Math.max(0,(x-p[0])/(r[0]-p[0])))
}
const {sin,cos,exp,log2,PI,sqrt,min,max}=Math
// Normalized complex side projection of a pair of virtual microphones.
// Blend into a geometric delay estimate beyond the resolved plate band.
function stereo(m,f,bridge,image,rate,aperture,treble){
  const row=directivity[m-21]
  let a=0,b=0
  if(f>30&&f<1210){
    const index=24*log2(f/30),i=Math.floor(index),k=index-i
    const read=j=>((1-k)*row.charCodeAt(2*i+j)+k*row.charCodeAt(2*i+j+2)-79)/44
    a=read(0);b=read(1)
  }
  const far=min(1,max(0,(f-870)/340))
  const d=Math.hypot(1.72-bridge[0],-.42-bridge[2],.95)-Math.hypot(1.30-bridge[0],.02-bridge[2],.95)
  const angle=2*PI*f*d/343
  const near=(1-far)*.58*min(1,f/130)
  const spread=min(1,max(0,(f-1260)/1680))
  const q=a*near+far*(.16+.17*spread)*cos(angle*.61)
  const p=b*near-far*(.29+.27*spread)*sin(angle)
  const presence=treble?interp(m,[[50,0],[61,.30],[67,.63],[73,.97],[77,1],[81,.6768],[85,.4888],[93,.24],[100,0]]):0
  const blend=presence*interp(f,[[300,0],[530,.92],[900,1],[2900,.92],[4300,.46],[7300,0]])
  // The short courses are offset towards the rim. Project
  // the common pressure using a fraction of the geometric path length.
  // This is fixed for both views. Only the side projection changes.
  const phase=-1.16*sin(.126*angle)
  const common=cos(.92*phase*blend)
  if(!image)return [q,p,common]
  // A closer baffled pair. Blend the signed plate directivity with
  // the inter-capsule time difference at the bridge.
  const width=interp(m,image)
  const delay=width*Math.tanh(1.8*sin(angle*.54))
  const across=(aperture?min(.81,.62*interp(m,aperture)):.62)*Math.tanh((1.18*p-delay)/.62)
  // The aperture shelf in core.c rotates the differential pickup.
  // Undo that rotation for this quadrature path to avoid left/right
  // jumps as the signed phase changes. Keep the rolloff in the bass.
  const z=exp(-2*PI*582/rate),w=2*PI*f/rate
  const u=1-z*cos(w),v=z*sin(w),k=.713*(1-z)/(u*u+v*v)
  const re=1-k*u,im=k*v
  const projection=across/(re*re+im*im)**.81
  const A=.17*Math.tanh(q/.29)+projection*im,B=projection*re
  // Preserve the transfer of the in-phase side signal. The remaining
  // directional part uses the plate angle and the physical aperture.
  // Account for the frequency-dependent side shelf on both terms.
  if(!blend)return [A,B]
  const norm=re*re+im*im
  const side=A*re-B*im,delayP=A*im+B*re
  const shift=(1-blend)*Math.atan(delayP)+blend*phase
  const offset=(1-.06*blend)*sqrt(1+delayP*delayP)*sin(shift)
  return [(side*re+offset*im)/norm,(offset*re-side*im)/norm,common]
}
function pressure(m,f){
  const index=min(128.999,max(0,24*log2(f/30))),i=Math.floor(index)
  const row=pressurePhase[m-21]
  const a=(row.charCodeAt(i)-79)*PI/39,b=(row.charCodeAt(i+1)-79)*PI/39
  let angle=a+(index-i)*Math.atan2(sin(b-a),cos(b-a))
  if(f>1170)angle-=2*PI*(f-1170)*.0038
  return angle
}
// Broad modes of the register-dependent bridge and loss response.
// Linear in semitones, piecewise linear in partial order.
function response(surface,order,m,n){
  if(!surface)return 0
  let j=1
  while(j<order.length-1&&n>order[j])j++
  const weight=min(1,(n-order[j-1])/(order[j]-order[j-1]))
  return (1-weight)*interp(m,surface,j)+weight*interp(m,surface,j+1)
}
export function voicing(p,fit={},color=0){
  const {midi:m,mu,length:L,count,bridge}=p
  const cents=fit.tuning?interp(m,fit.tuning):.00045*(m-69)**3
  const hz=p.hz*2**(cents/1200)
  const B=p.B*(fit.tuning?interp(m,fit.tuning,2):1)
  const tension=mu*(2*L*hz)**2/(1+B)
  const mass=interp(m,hammer),measured=interp(m,hammer,2)
  // Effective stiffness is referenced to a common compression. At the
  // short end of the scale a tapered exponent and relaxation replace
  // an instantaneous elastic law prone to deep cancellation notches.
  const power=interp(m,[[75,measured],[81,2.61],[86,2.81],[89,2.99],[92,3],[94,2.85],[96,2.79],[97,2.63],[100,2.42],[102,2.37],[108,2.3]])
  const stiffness=fit.stiff?interp(m,fit.stiff):1
  const hardening=interp(m,[[75,1],[81,2.15],[84,2.86],[87,4.45],[89,5.46],[90,6.65],[91,8.92],[92,11.7],[93,14.62],[94,16.7],[95,18.3],[96,17.1],[97,11.7],[99,5.8],[102,8],[105,14],[108,22]])
  const K=exp(interp(m,hammer,3))*(.26**(measured-power))*hardening*stiffness*interp(m,[[21,.95],[45,.81],[65,.60],[80,.62],[91,.85],[108,1]])*2**(color*1.55)
  const at=p.at
  const gain=(fit.level?10**(interp(m,fit.level)/20):1)*.007
  const pitch=(m-21)/87,loss=fit.loss?interp(m,fit.loss):1
  const width=.0055-.0036*pitch
  return {m,mu,L,width,count,bridge,cents,hz,B,tension,mass,power,K,at,gain,pitch,loss}
}
// Resolve two short-lived components of the bridge pressure near each
// of the first four wire modes. Use the nearest measured or computed
// direction for each one. Pull large gaps and near coincidences towards
// the local spacing estimate. Both components follow the actual motion.
function platePickup(d,i,m,n,f,model){
  const {offset,weight,seconds,phase,sidePhase,direct}=model
  const aperture=interp(m,[[48,0],[54,.15],[60,.66],[67,.92],[71,1.12],[77,1],[82,.74],[87,.77],[91,.51],[99,.12],[108,0]])
  const order=interp(n,[[1,1],[2,.97],[3,.96],[4,.89]])
  const orientation=sin(.744*f+.954*m)>=0?1:-1
  for(let j=0;j<2;j++){
    const wanted=f+(j===0?-1:1)*orientation*offset[j]*(.94+.165*cos(.0528*f+j*7.14))
    let hz=0,amp=0,angle=0,across=0
    for(const a of residues){
      if(Math.abs(a.hz-wanted)>=Math.abs(hz-wanted))continue
      hz=a.hz
      const [l,r,q,p]=a.gains
      amp=.94+.26*Math.tanh(2*Math.abs(a.weights[i]))
      angle=Math.atan2(q+p,l+r)+(a.weights[i]<0?PI:0)
      across=Math.atan2(q-p,l-r)
    }
    for(const [k,h] of upper.frequency.entries()){
      if(Math.abs(h-wanted)>=Math.abs(hz-wanted))continue
      hz=h
      const a=upper.gain[k],t=4*i
      amp=.95
      angle=Math.atan2(a[t]+a[t+2],a[t+1]+a[t+3])
      across=Math.atan2(a[t]-a[t+2],a[t+1]-a[t+3])
    }
    const level=weight[j]*order*aperture*amp
    let drift=hz-f
    if(Math.abs(drift)<5||Math.abs(drift)>1.43*Math.abs(wanted-f))drift=(wanted-f)+.13*(drift-wanted+f)
    const u=phase+angle-2*PI*drift*.003
    const v=sidePhase+across-2*PI*drift*.003
    const g=level*direct
    d.platePole(i,n-1,j,f+drift,(1+.147*cos(hz))/seconds[j],
      g*cos(u),g*sin(u),level*cos(v),level*sin(v))
  }
}

// Early radiation outside the resolved string partials. The lower field
// uses plate directions and bridge mode shapes. Unresolved modes above
// that band use smooth pressure weights and deterministic decorrelation.
// Prepare once. The audio loop only advances damped, shared oscillators.
function arrivals(d,rate,forte,flex){
  if(!forte?.body&&!flex)return
  if(forte?.body){
    d.responseMix(forte.spread,forte.aperture,forte.field)
    d.perspective(...(forte.concert??[0,0,0,0,0,0]))
    d.colourRise(...(forte.bloom??[0,0,0,0,0]))
    d.offAxis(7,210,.64,1,10**(-9/40))
    d.offAxis(8,2190,.94,10**(-2.9/40),10**(2.74/40))
  }
  const bands=[34,112,225,420,691,1135,1780,2620,3750,5120,7280,10670]
  const decay=[[40,8.35],[72,8.95],[167,9.1],[334,9.82],[725,12.73],[1140,15.1],[2500,16.72],[4830,20.4],[6800,20.2],[10200,21.5]]
  const rise=[[40,95],[169,82],[375,90],[1200,133],[2480,188],[4800,186],[7700,149],[10500,151]]
  const roots=residues.map(({hz},k)=>[hz,0,k,1])
  roots.push([72.2,1,0,1.24],[89.8,1,1,.84],[103.2,1,2,.71])
  for(const [k,f] of upper.frequency.entries()){
    roots.push([f,2,k,1],[f*(1.008+.002*cos(k*9.8)),2,k,.94])
  }
  for(let k=0;k<72;k++)roots.push([7012*(10544/7012)**(k/71),3,k,1])
  const modes=roots.sort((a,b)=>a[0]-b[0]).filter(([f])=>f<.445*rate)
  const band=modes.map(([f],j)=>{
    d.platePath(j,f,interp(f,decay)*(1+.135*sin(42.823*j+.0217*f)),
      interp(f,rise)*(1+.19*cos(6.289*f-.543*j)))
    const index=bands.findIndex(hz=>hz>f)
    return index===-1?bands.length-2:max(0,index-1)
  })
  for(let i=0;i<88;i++){
    const m=i+21,power=new Float64Array(bands.length-1)
    const row=modes.map(([f,kind,k,weight],j)=>{
      let l,r,q,p
      if(kind===0){
        const shape=residues[k].weights[i]
        const [a,b,x,y]=residues[k].gains
        l=a;r=b;q=x;p=y
        const mag=sqrt(.5*(l*l+r*r+q*q+p*p))
        weight*=shape/((Math.abs(shape)+.33)**.84*(mag+.0001)**.74)
      }else if(kind===2){
        const a=upper.gain[k],t=4*i
        q=.0002*a[t];l=.0002*a[t+1];p=.0002*a[t+2];r=.0002*a[t+3]
        weight/=(sqrt(.5*(l*l+r*r+q*q+p*p))+.0001)**.71
      }else{
        const phase=k*7.1708+sin(.98*k+.941*m)*2.473+m*.037*k
        const pan=.93*cos(4.1*k-1.23*m)*(kind===1?.17:1)
        weight*=k%2?-1:1
        l=cos(phase+pan);r=cos(phase-pan);q=sin(phase+pan);p=sin(phase-pan)
      }
      const angle=sin(j*1.641+f*.12)*2.74+.0138*f
      const c=weight*cos(angle),s=weight*sin(angle)
      power[band[j]]+=.25*weight*weight*(l*l+r*r+q*q+p*p)
      return [c*l-s*q,c*r-s*p,c*q+s*l,c*p+s*r]
    })
    const factors=power.map((e,b)=>forte?.body?interp(m,forte.body,b+1)/(sqrt(e)+1e-14):0)
    const gains=power.map((e,b)=>flex&&b<flex[0].length-1?interp(m,flex,b+1)/(sqrt(e)+1e-14):0)
    for(let j=0;j<row.length;j++){
      const [l,r,q,p]=row[j],a=factors[band[j]]
      d.excitation(i,j,l,r,q,p,a,gains[band[j]])
    }
  }
}

// A second, slower contribution to the pressure of the speaking wires.
// The relative level of the early and late field varies with register
// and partial. These are empirical pressure ratios and rise times.
// No scheduled events or sampled pressure enter this calibration.
function ringingBody(d,i,m,body){
  const row=body?.[m]
  if(!row)return
  const {envelope,first,early,late}=row
  return n=>{
    const e=first[n-1],r=early[n-1],s=late[n-1]
    if(e||r||s)d.sounding(i,n-1,10**(e/20)-1,10**(r/20)-1,10**(s/20)-1,...envelope)
  }
}

// Modal observation of a finite strike patch, with the signed shear force
// T*k*(1+B*n^2)*q/omega at the distal end. Wound-string inertia is in mu.
export function prepare(d,scale,rate,fit={},color=0,refine=1) {
  d.init(rate)
  const strong=fit.close?.forte
  if(strong?.drive){
    const {speed,span,db,mix}=strong.drive
    d.contourMix(...mix)
    for(let i=0;i<88;i++){
      d.hammerRange(i,span[i])
      for(let k=0;k<speed.length;k++)d.pressurePoint(i,k,speed[k],db[i][k])
    }
  }
  if(strong?.activity)d.activity(...strong.activity)
  arrivals(d,rate,strong,fit.close?.treble?.plate)
  hall(d,scale)
  d.refinementFactor(refine)
  d.regulation(coastDistance,escapeGap,check*.001)
  d.traySpring(trayRate)
  d.stops(.001*shiftMm(false),.001*shiftMm(true))
  const pi2=PI*2
  // A small set of smooth corrections to the effective acoustic pickup.
  // Fit these to early and sustained energies, never to audio samples.
  const paths=scale.map(({midi})=>Array.from({length:12},(_,k)=>fit.attack?interp(midi,fit.attack,k+1):0))
  const ratioFromDB=x=>10**(x/20)
  for (const p of scale){
    const {m,mu,L,width,count,bridge,hz,B,tension,mass,power,K,at,gain,pitch,loss}=voicing(p,fit,color)
    const i=m-21
    const [intrinsic=0,shared=0,unison=0,...curve]=fit.regulation?.[i]??[]
    if(curve.length)d.response(i,...curve)
    if(fit.projection)for(const [stop,bank] of fit.projection.entries()){
      const coefficients=bank[m]
      if(coefficients)for(let j=0;j<coefficients.length;j++)d.powerCurve(i,stop,j,coefficients[j])
    }
    // Residual close-pair radiation and loss, interpolated by harmonic
    // number. All dynamics still share one moving wire and hammer.
    const close=fit.close
    const sounding=ringingBody(d,i,m,strong?.carry)
    if(close?.catch)d.checkRadiation(i,...[1,2,3].map(k=>interp(m,close.catch,k)*Math.LN10/20))
    const correction=(key,n)=>close?response(close[key],close.orders,m,n):0
    const forte=(key,n)=>close?.forte?response(close.forte[key],close.orders,m,n):0
    const impact=interp(m,[[21,.023],[40,.023],[54,.020],[64,.018],[70,.012],[73,.012],[78,.0097],[84,.0071],[90,.0042],[96,.00315],[102,.0029],[105,.0027],[108,.00227]])
    const [onset,upperOnset,boardGain,impulse,,rustle]=paths[i]
    // Final register balance at the short end. The sound pressure of
    // the speaking wire and each duplex section is observed separately.
    const bell=(k,f)=>{
      if(!fit.bell)return 1
      const lobe=k===1?0:exp(-.5*(log2(f/4400)/.34)**2)*(interp(m,fit.bell,8)||0)
      return ratioFromDB((interp(m,fit.bell,k)+lobe)*max(0,min(1,(m-57)/12)))
    }
    d.soundPath(i,ratioFromDB(boardGain),ratioFromDB(rustle))
    const travel=L*(1-at)-(p.jacket?p.jacket.back*(1-sqrt(p.jacket.ratio)):0)
    const trim=close?.quiet?1-ratioFromDB(interp(m,close.quiet)):0
    d.travel(i,travel*sqrt(mu/tension)+.00108+.00245*min(1,max(0,(m-65)/22)),
      impact*ratioFromDB(impulse),interp(m,[[21,1840],[65,1800],[79,940],[108,570]]),trim)
    // Recompute the frequencies of the non-speaking lengths under
    // the course tension. Flexural stiffness scales with 1 / length².
    const [front,rear]=freeLengths[i]
    for(const [end,segments] of [rear,front].entries()){
      if(!segments.length)continue
      for(let j=0;j<4;j++){
        const ratio=L/segments[j===3?1:j]*(j===3?2:1)
        const freq=hz*ratio*sqrt((1+B*ratio**2)/(1+B))
        const decay=(end?13.5:6)+.0024*freq
        const projection=(j===3?-.15:.333)/(1+(freq/7050)**2)
        d.duplex(i,end,j,freq,decay,projection*bell(6+end,freq))
      }
    }
    const gap=(9+4*sin(i*9.7))*1e-6
    d.config(i,count,mass,power,K,.22,gain,(pitch-.48)*.76,hz,max(4,min(48,13*(220/hz)**.66)),gap,fit.sensitivity?interp(m,fit.sensitivity):0)
    // Exponential hereditary kernel of Stulov (1995), one state
    // per contact. These are voicing estimates, not felt measurements.
    const fraction=interp(m,[[75,0],[81,.56],[87,.78],[90,.903],[92,.958],[95,.966],[98,.969],[102,.95],[108,.95]])
    const relaxation=interp(m,[[75,.61],[87,.435],[90,.39],[92,.34],[94,.294],[97,.263],[103,.22],[108,.22]])
    const viscosity=interp(m,[[75,.22],[81,.17],[87,.106],[90,.067],[92,.046],[94,.033],[97,.02],[108,.015]])
    d.hysteresis(i,fraction,relaxation*.001,power,K,viscosity)
    for(const [j,[freq,b]] of shank[i].entries())d.flex(i,j,freq,b,p.spacing)
    const EA=p.rigidity
    const exchange=(1.06+.34*cos(m*1.91)+.22*sin(m*.5))*min(1,hz/189)*interp(m,[[21,.83],[40,.88],[58,.72],[68,.7],[75,1.3],[81,1.7],[89,1.32],[96,1],[108,1]])
    d.wire(i,EA,tension,L,.5*mu*L,sqrt(EA/mu),exchange)
    const spread=(.29+.093*sin(m*9.112)+.055*sin(m*1.23)+.17*min(1,max(0,(hz-141)/193)))*(fit.spread||1)*exp(unison)
    const edge=interp(m,[[21,1],[65,.83],[68,.92],[73,1.16],[77,1.89],[81,1.96],[85,2.30],[90,2.15],[93,2.26],[96,3.42],[100,5.8],[102,8.62],[105,7.9],[108,10.9]])
    const shifts=count===1?[0]:count===2?[-spread,spread]:[-spread*1.16,.073*spread,spread*.97]
    // The centre wire need not divide the unison into equal steps.
    // Preserve its mean tuning and outer interval. On the shortest
    // strings allow a bounded residual rotation at the termination
    // beyond the resolved plate band. Both effects shape the first beat.
    const skew=close?.end?spread*interp(m,close.end):0
    if(count===3&&skew){
      shifts[0]-=skew/3;shifts[1]+=2*skew/3;shifts[2]-=skew/3
    }
    const residual=close?.end?interp(m,close.end,2):0
    // The unison offset is present on the fundamental. Differential
    // stiffness grows in importance at high partial order. Excessive
    // splitting there makes entire bands sweep through a deep notch.
    const split=fit.unison?interp(m,fit.unison):1
    const variation=fit.unison?interp(m,fit.unison,2):1
    // Strike is integrated faster than the output clock. Include
    // inaudible compliant modes in contact, taper before truncation.
    const pickupRange=close?.treble?interp(m,[[51,0],[63,.64],[71,.89],[77,1],[86,.94],[92,0]]):0
    const lift=min(1,max(0,(m-76)/12))
    const limitHz=21500+(54000-21500)*lift
    const wound=woundModes(p,B)
    for (let n=1;n<=112;n++){
      const wire=wound?.[n-1]
      const f=wire?hz*wire.ratio:hz*n*sqrt((1+B*n*n)/(1+B))
      if(f>limitHz&&n>2)break
      sounding?.(n)
      const wave=wire?.q??PI*n,offsetPhase=wire?.phase??0,norm=wire?.norm??1
      const shear=wire?.shear??1
      if(n<=8&&f<min(7600,rate*.41)){
        d.sympathetic(i,n-1,f)
        // The mass normalized force of an open unison acts on a
        // quartet of nearby board modes. Keep the signs, including
        // the alternating slope at the distal end of the string.
        const coupled=f<=residues.at(-1).hz
        if(coupled){
          let group=0,best=-1
          for(let a=0;a<residues.length;a+=4){
            let g=0
            for(let j=0;j<4;j++){
              const r=residues[a+j]
              const split=pi2*(f-r.hz)
              g+=r.weights[i]**2*r.loss/(split*split+r.loss**2)
            }
            if(g>best){best=g;group=a}
          }
          const c=(n%2?1:-1)*sqrt(participation.perKg*2*count*tension*(1+B*n*n)/L)*shear
          const k=residues.slice(group,group+4).map(r=>r.weights[i]*c)
          d.link(i,n-1,group/4,...k)
          if(p.pad&&close?.load){
            // Eliminate the lossy receiving partial in the rotating
            // frame of each board mode. A one-sided coupling k has
            // resonant component k/2. The in-phase term is positive.
            const rate=35+.83*i
            const drag=k.map((a,j)=>{
              const split=pi2*(f-residues[group+j].hz)
              return .25*a*a*rate/(rate*rate+split*split)*close.load
            })
            d.feltLoad(i,n-1,...drag)
          }
        }
        if(p.pad){
          // Release of a small residual static load. Project the two
          // rectangular patches onto the same modes as the damper loss.
          const {behind,offset,size}=p.pad,u=wave*size/(2*L)
          const patch=norm*sin(wave*(at+behind)+offsetPhase)*cos(wave*offset/L)*sin(u)/u
          const released=(.36-.16*pitch)*patch/(.5*mu*L*count*pi2*f)
          const height=.31+.14*sin(3.912*i)+.09*cos(.36*i)
          d.lift(i,n-1,height,released*(coupled?.00010:.00084))
        }
      }
      const profile=exp(-.5*(wave*width/L)**2)
      const shape=norm*sin(wave*at+offsetPhase)*profile*(.5+.5*cos(PI*min(1,max(0,4*(f/limitHz-.75)))))
      const fade=min(1,max(0,(min(rate*.43,15600)-f)/3200))
      const efficiency=(1/(1+(84/f)**4))**.5/(1+(f/3300)**2.9)
      const bodyDB=.78*boardDB(m,f)
      let db=fit.radiation?interp(log2(f),fit.radiation):0
      if(fit.bridge){
        const x=max(0,min(16.999,(log2(f/55)+.25)*2))
        const k=Math.floor(x)
        db+=(k+1-x)*interp(m,fit.bridge,k+1)+(x-k)*interp(m,fit.bridge,k+2)
      }
      const grain=.088*sin(f*.115+2.3*bridge[0])+.095*cos(f*.029-bridge[2]*19)
      const order=1-1/n
      const strength=interp(m,[[21,.03],[36,.12],[48,.21],[56,.30],[63,.22],[68,.43],[72,.84],[78,.97],[85,1],[96,.9],[108,.1]])
      const colour=interp(n,[[1,0],[2,-4],[3,-9.4],[4,-11.2],[6,-12.8],[7,-15],[9,-14.7],[15,-10],[29,-4],[35,0]])
      const bloom=interp(m,[[21,1.7],[36,1.1],[42,.75],[49,-.85],[56,-.68],[64,-1],[69,.25],[73,1.65],[77,.6],[84,.38],[108,.25]])
      const body=interp(m,[[21,.21],[31,.83],[36,1],[47,1.25],[55,1],[63,.65],[71,.14],[79,0],[108,0]])*interp(n,[[1,.7],[2,.13],[3,-1.1],[4,-.5],[5,-3.2],[7,-4.3],[8,-3],[13,-3.4],[22,-4.5],[36,-5]])
      const air=interp(m,[[21,0],[48,0],[54,.24],[62,.7],[68,1],[75,.64],[87,0],[108,0]])*interp(n,[[1,-.8],[2,2.2],[3,1.8],[4,1.3],[5,-3],[7,-4.5],[10,-2],[13,0]])
      const tintDB=interp(m,[[21,0],[33,.87],[48,.43],[63,0],[65,.42],[75,1.32],[83,.84],[89,0],[108,0]])
      const low=1/(1+(hz/275)**4)
      const crown=1/(1+(460/hz)**4)
      const line=-low*12/(1+(2100/f)**5)-crown*(2.2*order+(.8*(n>2)))
      const top=interp(m,[[21,0],[69,0],[80,-.1],[85,-.4],[89,-1.7],[95,-1.5],[100,.74],[104,2.5],[108,8.6]])
      const shoulder=10**((top+bloom+1.15*strength*colour+body*.39+air*.58+tintDB+line)/20)
      const shelf=interp(m,[[21,0],[58,0],[69,.33],[78,.75],[85,1],[94,.64],[108,.16]])
      const modalDB=response(fit.balance,fit.orders,m,n)-shelf*(1-1/n)*min(8,4.2*log2(1+(f/1880)**3))
      const cushion=interp(n,[[1,0],[2,-.42],[3,-1.3],[4,-1.9],[6,-2.7],[9,-6.4],[16,-7.7],[30,-6.2],[50,-4]])*interp(m,[[21,.48],[38,1.18],[52,.99],[59,.36],[70,.78],[83,.3],[108,.0]])
      const bassShape=interp(m,[[21,.28],[31,.56],[36,.85],[38,1],[40,.63],[41,.19],[43,0],[49,.04],[52,0]])
      const timbre=bassShape*interp(n,[[1,-5],[2,3.5],[3,3.9],[4,.3],[5,1.1],[6,1.7],[7,-4],[8,-4],[9,-3],[14,-1.8],[20,-.75]])
      const brilliance=interp(m,[[21,.12],[32,.36],[38,.77],[43,.3],[48,.23],[60,.76],[65,.68],[72,.45],[78,.63],[88,.23],[100,.07],[108,.15]])*interp(n,[[1,0],[2,.15],[3,1.4],[4,1.4],[5,1.9],[7,2.35],[9,2.05],[12,.82],[18,.38],[32,.25]])
      const factor=efficiency*10**((.67*cushion+.98*low+.85*crown*order+timbre+brilliance)/20)*shoulder*10**((db+bodyDB+modalDB)/20+grain*.43)
      // Bounded register/frequency surfaces correct the residual
      // level and speed dependence left by the felt model. The
      // fundamental anchors each spectrum, independent of this tilt.
      const shade=f>8000?max(0,(11600-f)/3600):1
      const tilt=shade*order
      const add=fit.touch?tilt*response(fit.touch.level,fit.touch.band,m,log2(f)):0
      const slopeDB=fit.touch?tilt*response(fit.touch.slope,fit.touch.band,m,log2(f)):0
      // Negative voicing softens the crown most strongly across the
      // middle of the keyboard. Keep upper harmonics of the short
      // strings free to ring. Positive voicing follows the bare felt.
      const glow=interp(m,[[21,.42],[42,1],[56,1],[70,.68],[82,.34],[90,.08],[108,0]])
      const contour=glow*interp(log2(f),[[5,-.2],[7,.35],[7.75,.97],[8.16,1.04],[8.68,-.68],[9.3,-.26],[9.65,-1.84],[10.3,1.75],[10.8,1.72],[11.22,1.4],[11.92,3],[12.6,3.9],[13,1.4],[13.8,0]])
      // Finite felt contact and the directional pressure pickup leave
      // a broad reduction at medium speeds on the long strings. This
      // empirical correction falls away before the bell register.
      const depth=interp(m,[[21,4.9],[31,7.3],[42,11.4],[48,11.6],[55,8.6],[62,6.5],[69,4.5],[78,0]])
      const centre=interp(m,[[21,3160],[30,3370],[43,3830],[54,4120],[74,4350]])
      const crownDB=-depth*order*exp(-.5*(log2(f/centre)/.538)**2)
      d.colour(i,n-1,(slopeDB+correction('tilt',n))*Math.LN10/20,contour*Math.LN10/20,
        (crownDB+correction('bow',n))*Math.LN10/20,ratioFromDB(forte('pressure',n))-1,
        forte('attack',n),forte('loss',n))
      const gloss=interp(m,[[21,0],[74,0],[78,.7],[81,-.9],[84,-3],[86,-5],[91,-6.2],[94,-5],[100,-6],[104,-8],[108,-10]])
      // Two broad lobes beyond the resolved directivity band. Keep the
      // fundamental fixed at the short end of the compass.
      const above=interp(f,[[1800,0],[3500,.75*paths[i][10]],[4750,paths[i][10]],[7200,paths[i][11]],[9800,paths[i][11]],[13200,0]])
      const out=10**((n>1?gloss+above:0)/20)*(n%2?1:-1)*tension*n*PI/L*(1+B*n*n)/(pi2*f)*fade*factor*ratioFromDB(add+correction('gain',n))*bell(min(n,5),f)*shear
      const flex=min(1,max(0,(hz-73)/173))
      const roll=1+(.25+.75*flex)*order*(.9+min(2.5,f/850))
      const relative=exp(response(fit.damping,fit.orders,m,n))
      const decay=relative*(.18+.00048*f+2.08e-7*f*f+.00008*hz)*(1+.13*sin(f*.077))/roll
      const carry=interp(m,[[21,1],[71,.96],[78,.87],[84,.81],[94,.88],[102,.71],[108,.96]])*interp(m,[[21,1],[36,1.05],[48,1.08],[57,1.04],[64,1.03],[67,1.04],[72,1.10],[79,1.23],[84,1.13],[90,1.03],[108,1]])*(1-.23*order)
      let privateLoss=decay*loss*(count===1?.57:.42)*carry
      const admittance=exp(.65*Math.tanh(.63*Math.log(bridgeAdmittance(m,f))))
      const baseLoss=decay*loss*admittance*(count===1?.43:1.19)*carry
      const end=termination(i,f,hz,count*sqrt(tension*mu))
      // Narrow unresolved resonances are uncertain. Blend conductance
      // with its smoothed prior and limit detuning near the lowest modes.
      const detail=min(1,max(0,(1650-f)/540))
      let common=baseLoss+.52*detail*(min(11,end.loss)-baseLoss)
      // Beyond the plate's reliable band use a smooth continuation.
      // A very short note gives a poor estimate of the two losses.
      const high=min(1,max(0,(m-75)/18))**2
      const joint=common+privateLoss
      const target=(1.38+.00397*hz)*(1+.62*(n-1))
      const bend=exp(.9*high*Math.log(target/joint))
      const share=.42*(1-high)+.174*high
      privateLoss=((1-high)*privateLoss+high*share*joint)*bend
      common=joint*bend-privateLoss
      const stretch=1/(1+((m-47)/7)**4)
      const fill=interp(n,[[1,.38],[2,.41],[3,.24],[4,.07],[6,0]])*stretch
      common+=fill+interp(m,[[21,0],[69,.1],[73,.47],[78,1.27],[83,1.66],[88,1.21],[96,.12],[108,0]])/n
      privateLoss+=.16*fill
      // The low partials carry both decay rates. Local irregularities
      // at individual bridge positions are regulated with a bounded
      // adjustment to each rate and to the width of the unison.
      const taper=1/(1+(n/8)**2)
      const lossShift=correction('loss',n)
      privateLoss*=exp(taper*intrinsic+lossShift)
      common*=exp(taper*shared+lossShift)
      // Additional independent loss of upper partials of the short wires.
      // The first and second partial continue to carry the long beat.
      const upperLoss=(close?.pickup?.loss??0)*interp(m,[[69,0],[72,.4],[78,.29],[81,.91],[84,1.32],[87,0]])
      privateLoss+=upperLoss*interp(n,[[1,0],[2,0],[3,.6],[4,1],[5,1],[7,.35],[9,0]])
      const limit=min(12,pi2*f*.004)
      const reactive=detail*limit*Math.tanh(end.phase/limit)+(1-detail)*limit*residual/n
      const tint=(.74+.68*flex)*max(0,1-1/n)*(1-1/(1+(f/575)**2))
      const phase=pi2*(.33+.17*sin(m*.539+n*.27))*min(4,f/380)
      const slope=wave*norm/(L*pi2*f*count)
      const [directQ,directP,mid=1]=stereo(m,f,bridge,close?.image,rate,close?.pickup?.width,close?.treble)
      if(mid!==1)d.apertureLoss(i,n-1,mid)
      const angle=pressure(m,f)+min(1,f/940)*.87*sin(n*4.63+m*2.432)
      const textures=close?.treble?.rise
      const extent=textures?interp(m,[[49,0],[60,.25],[68,.63],[74,.99],[79,1],[86,.93],[93,.72],[100,.21],[108,0]]):0
      const jump=extent?extent*interp(n,[[1,textures[0]],[2,textures[1]],[3,textures[2]],[4,textures[2]],[6,.5*textures[2]],[7,0]]):0
      const rise=(1-jump)*interp(m,[[21,.00141],[34,.00178],[43,.00212],[49,.00352],[55,.00261],[61,.0026],[69,.00332],[73,.00302],[78,.00264],[83,.00269],[92,.00252],[99,.00316],[108,.00308]])*(1+.12*sin(n*1.481+.74*m))*ratioFromDB(onset+(upperOnset-onset)*order)
      if(n<=8&&f<=residues.at(-1).hz){
        // Re-radiation from sympathetic strings. The resolved plate
        // contributes its own field. Observe the residual radiation
        // with the same sign and phase as a struck string.
        const ratio=.185*sqrt(participation.perKg*2*count/(mu*L))/.45
        const a=out*ratio
        d.ringGain(i,n-1,a*cos(angle),a*sin(angle))
      }
      let patch=0
      if(p.pad){
        // Exact integral of sin² over two rectangular patches. The
        // centre/length data are the same as the rendered felt.
        const {behind,offset,size}=p.pad,u=wave*size/L
        const energy=.5*norm*norm*(1-cos(2*(wave*(at+behind)+offsetPhase))*cos(2*wave*offset/L)*sin(u)/u)
        patch=.43+1.22*energy
        // Finite contact pressure on each patch integrates sine over
        // its footprint. Taper high modes before discrete contact.
        const average=norm*sin(u*.5)/(u*.5)*min(1,max(0,(.37-f/rate)/.11))
        d.padShape(i,n-1,average*sin(wave*(at+behind-offset/L)+offsetPhase),average*sin(wave*(at+behind+offset/L)+offsetPhase))
      }
      for(let j=0;j<count;j++){
        // Small gauge and end-condition differences detune the upper
        // partials independently of the fundamental of a unison.
        const fraction=B*(n*n-1)/(1+B*n*n)
        const gauge=.0085*variation*fraction*sin(m*2.9+j*4.03)
        const freq=f*2**(edge*split*shifts[j]/1200)*(1+gauge)
        d.mode(i,j,n-1,freq,shape,.5*mu*L,out,privateLoss,common,slope,tint,phase,directQ,directP,angle,rise,patch,reactive)
      }
      // Directional observation of two separately solved coordinates.
      // The common horizontal motion and the difference between outer
      // wires have distinct phases. These small, fixed pressure weights
      // estimate the effect of local variations in bridge restraint.
      // Keep the seventh partial and above on their existing projection.
      const rad=pickupRange*interp(n,[[1,.94],[2,1],[3,1],[4,.82],[6,.29],[7,0]])
      if(rad&&count===3){
        const a=.9*sin(m*1.126+n*1.578)+.4*cos(.025*f+2.361*n)
        const b=.9*sin(f*.037+1.387*n)+.4*cos(m*2.585+4.683*n)
        const c=(.93+.21*b)*(n===1?1:n===2?.65:.41)
        const r=.82*rad,t=.79*rad
        // A separate projection for the two ears gives the free
        // polarizations and the outer wires different directions.
        const [axis,rim,rotation,lean]=close.treble.direction[min(n,3)-1]
        const scale=rad*interp(n,[[1,1],[2,.89],[3,.73],[5,.51],[6,.41]])
        const phi=.73*a+.14*b+rotation
        const beta=.51*b+.17*a+lean
        d.wirePressure(i,n-1,r*(-.312*c+.09*a),r*(.209*c+.066*b),
          t*((n<3?1:-1)*(.228+.077*a)),t*(.087+.069*b),scale*axis*cos(phi),
          scale*axis*sin(phi),scale*rim*cos(beta),scale*rim*sin(beta))
      }
      if(extent&&n<=4&&f<6410){
        platePickup(d,i,m,n,f,close.treble)
        // The short courses above the slow tail still need the first
        // pickup group to follow increments of the speaking wire.
        if(m>=84)d.pickup(i,n-1,0,0,0,7,0,0,0,3)
      }
      if(close?.pickup&&n<=12&&m<84){
        const {fast,slow}=close.pickup
        const k=n-1,fade=min(1,(84-m)/11)
        const amount=(.64+.36*min(1,max(0,(i-9)/14)))*fade
        const amp=amount*(k?.189:.125)/(1+(f/2450)**2)*interp(m,fast)
        const ray=.081*f+2.91*i+1.45*k
        const drift=((i+k)&1?1:-1)*(3.65+1.8*sin(.127*f+2.1*i)+.0012*f)
        const [re,im,split,decay]=slow?.[i]?.[k]??[0,0,0,3]
        d.pickup(i,k,amp*cos(ray),amp*sin(ray),drift,3.52+.0027*f,re,im,split,decay)
        if(close.pickup.first){
          const [pressure,prompt,bell,tail,top]=close.pickup.first
          const focus=interp(m,[[21,.04],[33,.18],[40,.55],[46,.62],[52,.7],[57,.65],[62,.8],[68,1],[75,1],[79,.91],[82,.46],[84,0]])
          const broad=interp(f,[[110,.06],[300,.12],[660,.19],[980,.25],[1800,.45],[2700,.81],[3700,1.04],[5200,1.43],[7500,1.8],[9600,.94],[12100,.47],[15600,.06]])
          const near=interp(m,[[21,0],[60,0],[67,.21],[68,.39],[69,.94],[70,1],[71,.33],[72,.3],[74,.5],[75,.75],[77,.39],[78,.08],[79,.83],[81,.68],[84,0]])
          const second=near*interp(n,[[1,0],[2,1],[3,.65],[4,.21],[5,.26],[6,.47],[7,.52],[8,.35],[10,.08],[12,0]])
          const gain=(.14+.86*(1-1/n**2))*focus*broad
          const first=pressure*(.122*focus+.049*broad*focus)+prompt*.14*gain
          const leverage=bell*.74*gain+prompt*.175*focus+top*.84*second
          d.front(i,k,first,leverage,tail*interp(f,[[120,.074],[630,.042],[1100,.047],[1600,.046],[3100,.063],[6200,.073],[11500,.048]]))
        }
      }
    }
  }
  // 176 normal modes of the ribbed, tapered plate. Each bridge
  // contact drives each mode with its own signed participation factor.
  for(const [i,{hz,loss,gains,weights}] of residues.entries()){
    const g=loss*interp(hz,[[50,1.2],[110,1.7],[250,.71],[380,.53],[550,.57],[790,.92],[1120,.72],[1470,.6],[1830,.27],[2100,.13]])
    d.resonance(i,hz,loss,...gains.map(x=>g*x))
    for(let j=0;j<88;j++)d.coupling(j,i,weights[j])
  }
  // Another 848 plate modes are grouped into 80 complex pressure
  // poles. Keep independent projections for each key and microphone.
  for(const [k,f] of upper.frequency.entries()){
    const loss=pi2*f*.01
    d.airbornePole(k,f,loss)
    const response=.158*(2100/f)**2.15
    const scale=upper.peak[k]/32760*loss*response
    const row=upper.gain[k]
    for(let i=0;i<88;i++){
      const a=scale*interp(i+21,[[21,.48],[54,.45],[72,.78],[90,1],[100,1.12],[108,1.22]])*ratioFromDB(paths[i][4]+(fit.close?.packet?interp(i+21,fit.close.packet):0))
      d.pressureTap(i,k,a*row[4*i],a*row[4*i+1],a*row[4*i+2],a*row[4*i+3])
    }
  }
  // Low-frequency structural paths suggested by Askenfelt's dummy
  // mass experiment. The upper bands approximate broad resonances
  // shared between treble attacks in the acoustic reference. A row is
  // frequency, decay in 1/s, keybed and hammer participation, and
  // the signed difference in radiation to the two microphones.
  // A close pair resolves the low wooden resonances underneath the
  // shortest wires. The rest cushion and pedal remain independent.
  const wood=(i,f)=>fit.close?.wood?ratioFromDB(
    response(fit.close.wood,[75,150,350,680,1200],i+21,f)):1
  // A lower loss at the foot of the key frame lets the low resonances
  // develop behind an attack. Leave the return cushion and pedals alone.
  const frameLoss=(f,k)=>fit.close?.frame?interp(f,fit.close.frame,k):1
  const structure=[
    [95,24,.00123,0,.04],[176,25,.00367,.00023,.12],
    [249,37,.00145,.00027,-.21],[331,27,.00228,.00095,.32],
    [373,32,.00218,.00104,-.22],[443,38,.00115,.00031,.45],
    [914,46,.00023,.00098,-.92],[971,43,.00078,.00402,.63],
    [1256,63,.00042,.00316,-.88],[1342,65,.0004,.00347,.82],
    [1542,79,.00032,.00224,-.37],[1624,85,.00025,.00181,.84],
    // Short, overlapping structural modes broaden the hammer transient.
    [629,48,.00021,.00081,.62],[746,38,.00026,.00111,-1.27],
    [815,54,.00020,.00128,.38],[873,55,.00026,.00121,-.82],
    [932,52,.00021,.00153,.62],[1019,39,.00027,.00152,-1.61],
    [1113,33,.00032,.00182,.52],[1289,42,.00028,.00141,1.51],
    [1387,40,.00021,.00133,.88],[1492,33,.00024,.00164,-1.2],
    [1557,43,.00024,.00131,.78],[1672,40,.00022,.00124,-.42],
    [1761,53,.00015,.00091,1.02],[1859,40,.00019,.00097,-1.48],
    [1943,37,.00024,.00111,-.66],[1987,38,.00024,.00096,1.17],
    [2191,48,.00014,.00083,.59],[2548,54,.00007,.00056,-.96],
    [2841,68,.00006,.00044,.84],[3162,71,.00005,.00025,-1.32]
  ]
  for(const [k,[f,b,bottom,recoil,side]] of structure.entries()){
    d.structuralMode(k,f,.75*b*frameLoss(f,1),1+side,1-side)
    for(let i=0;i<88;i++){
      const r=i/87
      const shape=cos(PI*(r*(1.55+.0067*f)+.86*k))
      const location=interp(i+21,[[21,.48],[55,.5],[68,.62],[78,.72],[90,1.14],[99,1.24],[108,1.16]])
      const shoulder=min(1,max(0,(i+21-80)/17))
      const g=1.19*shape*location*(1+shoulder*(f<900?.21:.69))
      const extra=interp(i+21,[[21,.36],[53,.19],[64,.23],[74,.54],[81,.77],[87,.89],[95,.77],[102,1.22],[108,1.42]])
      const scale=(k<12?1:extra)*interp(f,[[90,.98],[171,1.32],[330,1.03],[510,.8],[700,1.18],[860,1.62],[1130,1.48],[1560,1.20],[1930,1.61],[3200,2.4]])
      const gain=interp(f,[[240,paths[i][6]],[755,paths[i][7]],[1450,paths[i][8]],[2560,paths[i][9]]])
      const pickup=scale*wood(i,f)
      d.structuralLoad(i,k,bottom*g*pickup,recoil*g*pickup*ratioFromDB(gain))
    }
  }
  // Key return and pedal at the two end stops. The low modes and
  // damping are approximations drawn from pooled release measurements.
  const supports=[
    [65,18,.00012,.00222],[103,22,.00037,.00134],[147,23,.00072,-.00065],
    [161,27,.00106,.00074],[175,24,.00137,-.00038],[191,29,.0022,.00045],
    [220,26,.00209,-.00031],[253,32,.00110,.00018]
  ]
  for(const [k,[f,b,key,pedal]] of supports.entries()){
    const side=.16*sin(3.52*k)
    d.structuralMode(k+structure.length,f,b,1+side,1-side)
    d.releaseMode(k,pedal)
    for(let i=0;i<88;i++)
      d.releaseLoad(i,k,1.41*key*cos(PI*((2.1+k*.52)*i/87+.58*k)))
  }
  // The case responds to the returning hammer with a group of low,
  // lightly damped modes. Frequencies approximate shared low peaks in
  // the two reference microphone pairs underneath the treble tones.
  const checks=[
    [78,12,1.39],[111,17,.94],[144,16,.85],[178,19,.91],
    [218,18,.98],[246,20,1.22],[312,16,2.18],[371,18,1.89]
  ]
  for(const [k,[f,b,g]] of checks.entries()){
    const side=.25*cos(2.6*k)
    d.structuralMode(k+structure.length+supports.length,f,b*frameLoss(f,2),1+side,1-side)
    for(let i=0;i<88;i++){
      const x=i/87
      const position=sin(PI*((1.1+.4*k)*x+.42*k))
      const exposure=interp(i+21,[[21,.19],[55,.25],[77,.34],[90,.55],[98,.84],[108,1.32]])
      d.checkLoad(i,k,g*position*exposure*wood(i,f))
    }
  }
  return d
}
export function makeDSP(module,scale,rate,fit={},color=0,refine=1){
  const d=new WebAssembly.Instance(module,{env:Math}).exports
  prepare(d,scale,rate,fit,color,refine)
  const L=new Float32Array(d.memory.buffer,d.output(0),1024),R=new Float32Array(d.memory.buffer,d.output(1),1024)
  return {d,L,R}
}
