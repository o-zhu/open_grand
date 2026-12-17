import residues from './residues.json' with {type:'json'}
import participation from './participation.json' with {type:'json'}
const tau=2*Math.PI
// The physical plate is mass-normalized. At a driving point the input
// and observation use the same shape, so the factor is its square.
// Return the complex transverse mobility in metres per newton second.
export function mobility(i,f){
  const w=tau*f
  let real=0,imag=0
  for(const mode of residues){
    const a=(tau*mode.hz)**2-w*w,b=2*w*mode.loss
    const weight=mode.weights[i]
    const k=w*participation.perKg*weight*weight/(a*a+b*b)
    real+=k*b
    imag+=k*a
  }
  return {real,imag}
}
// Reflection of the common string coordinate into the plate. Remove
// the sign for a rigid end. A complete round trip takes about 1 / hz.
export function termination(i,f,hz,Z){
  if(f>1750)return {loss:0,phase:0}
  const {real,imag}=mobility(i,f),a=Z*real,b=Z*imag
  const power=((1-a)**2+b*b)/((1+a)**2+b*b)
  const phase=hz*Math.atan2(-2*b,1-a*a-b*b)
  return {loss:-.5*hz*Math.log(Math.max(.001,power)),phase}
}
