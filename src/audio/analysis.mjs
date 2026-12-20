import {scale,blows} from './scale.mjs'
import {makeDSP,voicing} from './voicing.mjs'
import {woundModes} from './winding.mjs'
import {setContactModel} from '../action/action.mjs'
import fit from './model.json' with {type:'json'}

// An independent copy of the same hammer and string integrator. It may be
// interrogated without changing a single running string in the performance.
export function laboratory(module,params=fit,prepared){
  const rate=48000
  const probe=prepared??makeDSP(module,scale,rate,params).d
  const cache=new Map()
  let concert=false
  function measure(midi,velocity,soft=false,trace=false){
    const v=Math.round(velocity)
    if(!(v>0&&v<=127&&midi>=21&&midi<=108))return null
    const key=midi*256+v+(soft?128:0)
    if(!trace&&cache.has(key))return cache.get(key)
    return solve(midi,blows[v],soft,trace,key)
  }
  function solve(midi,speed,soft=false,trace=false,key=null){
    if(!(speed>0&&Number.isFinite(speed)&&midi>=21&&midi<=108))return null
    const i=midi-21
    probe.pedal(67,+soft)
    probe.traceOn(+trace)
    probe.probe(i,speed)
    const data={contact:probe.diagnostic(i,0),rebound:probe.diagnostic(i,1),force:probe.diagnostic(i,2),
      joules:probe.diagnostic(i,3),dissipation:probe.diagnostic(i,4),impacts:probe.diagnostic(i,5)}
    if(key!=null)cache.set(key,data)
    if(!trace)return data
    const size=Math.round(data.contact*rate)
    const samples=new Float32Array(probe.memory.buffer,probe.traceData(),4*size).slice()
    const lean=new Float32Array(probe.memory.buffer,probe.traceAngles(),size*2).slice()
    const ledger=new Float32Array(probe.memory.buffer,probe.traceWork(),size*7).slice()
    let peak=0
    for(let i=0;i<size;i++)if(samples[4*i]>samples[4*peak])peak=i
    const {at,L,width,count,B}=voicing(scale[i],params)
    const wound=woundModes(scale[i],B)
    const modes=probe.traceModes(i)
    const modal=new Float32Array(probe.memory.buffer,probe.traceShape(),size*336).slice()
    const basis=new Float32Array(modes*203)
    // The felt observes a pressure-weighted patch. Display this same
    // spatial average translated along each wire, in millimetres.
    for(let x=0;x<203;x++){
      const f=at+(x-79)*.001/L
      if(f<0||f>1)continue
      for(let n=0;n<modes;n++){
        const mode=wound?.[n],k=mode?.q??Math.PI*(n+1)
        basis[x*modes+n]=1000*(mode?.norm??1)*Math.sin(k*f+(mode?.phase??0))*Math.exp(-.5*(k*width/L)**2)
      }
    }
    const stop=concert
    const wires=Array.from({length:count},()=>new Float32Array(203))
    const shapeAt=frame=>{
      if(!size||!Number.isFinite(frame))return null
      const k=Math.max(0,Math.min(Math.floor(frame),size-1))
      for(let j=0;j<count;j++){
        const start=k*336+j*112
        for(let x=0;x<203;x++){
          let sum=0
          for(let n=0;n<modes;n++)sum+=modal[start+n]*basis[x*modes+n]
          wires[j][x]=sum
        }
      }
      return {soft:!!soft,concert:stop,roll:lean[2*k],flexMm:1000*lean[2*k+1],hammerMm:samples[k*4+3]*1000,feltMm:samples[k*4+1],wires}
    }
    return {...data,rate,samples,ledger,lean,size,peak,bypass:!!probe.diagnostic(i,29),shapeAt}
  }
  measure.bySpeed=solve
  const contact=(m,v)=>measure(m,v)
  // collision() in core.c stops by 19 ms plus two 48 kHz samples.
  // diagnostic(1) clamps the rebound speed to zero from below.
  const activate=()=>setContactModel(contact,.020)
  measure.shiftStop=alt=>{
    if(concert===!!alt)return
    concert=!!alt
    probe.shiftStop(+concert)
    cache.clear()
    activate()
  }
  let current=0
  measure.voicing=value=>{
    if(current===value)return
    current=value
    probe.voicing(value)
    cache.clear()
    activate()
  }
  activate()
  return measure
}
