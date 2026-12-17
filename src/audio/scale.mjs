import {course,damperPatches,windingFront,windingBack} from '../instrument/piano/scale.mjs'
import {strike} from '../action/action.mjs'
export function stringScale(midi){
  const {x,y,z,end,radius:r,wound:w,count,spacing,at}=course(midi-21)
  const length=Math.hypot(x-end[0],y-end[1],z-end[2])
  const mu=Math.PI*(7850*r*r+(w ? .78*8960*(w*w-r*r):0))
  const ratio=Math.PI*7850*r*r/mu
  const jacket=w?{front:windingFront,back:windingBack,ratio,stiffness:1/(1+.7*(1-ratio))}:null
  const hz=440*2**((midi-69)/12)
  const bending=Math.PI**3*2e11*r**4/(4*length*length)
  const tension=mu*(2*length*hz)**2-bending
  return {midi,spacing,at,pad:damperPatches(midi-21),rigidity:2e11*Math.PI*r*r,count,length,mu,tension,B:bending/tension,hz,bridge:end,jacket}
}
export const scale=Array.from({length:88},(_,i)=>stringScale(i+21))
export const blows=Array.from({length:128},(_,i)=>strike(60,i).speed)
