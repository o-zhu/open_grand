// Three sections of a pinned, tensioned Euler–Bernoulli string.
// x is a fraction of speaking length. b=EI/(T L²) in the jacket,
// r is bare / wound linear mass, chi is bare / wound bending stiffness.
// Keep both exponentials at each transition. The boundary layers from
// opposite ends of the long central section overlap by less than 1e-70.
const {sqrt,sin,cos,sinh,tanh,hypot,atan2,round,PI}=Math
const cache=new WeakMap()

function match(len,q,g,b,r,chi,lambda){
  const k2=2*r*lambda/(1+sqrt(1+4*b*chi*r*lambda))
  const k=sqrt(k2),h=sqrt(k2+1/(b*chi))
  const s=sin(k*len),c=cos(k*len),t=1/tanh(h*len),p=h*t
  // Outer solution sin(k x)+H sinh(h x)/sinh(h len) vanishes
  // together with its moment at the pin. Continue displacement,
  // slope, moment and shear through the change of section.
  const z=chi*k2-q*q
  const D=z*(k*c-p*s)/((q*q+g*g)*(g+p))
  const H=(z*s+(q*q+g*g)*D)/(chi*h*h+q*q)
  const A=s+H-D,B=(k*c+H*p+g*D)/q
  const R=hypot(A,B)
  let phi=atan2(A,B)
  phi+=2*PI*round((k*len-phi)/(2*PI))
  // Endpoint contribution to the integral of mu(x)*y(x)². The
  // middle travelling wave has unit amplitude. Its average 1/2
  // contribution over the central span is added once by the caller.
  const outer=len/2-s*c/(2*k)+H*H*(t-h*len*(t*t-1))/(2*h)+2*H*(p*s-k*c)/(k2+h*h)
  const inner=A*B/(2*q)+D*D/(2*g)+2*D*(g*A+q*B)/(g*g+q*q)
  const mass=(r*outer+inner)/(R*R)
  const force=((1+b*chi*k2)*k-b*chi*k2*H*h/sinh(h*len))/R
  return {phi,mass,force}
}

export function section(n,b,r,chi,a,d){
  const length=1-a-d,target=n*PI
  let q=target
  for(let j=0;j<15;j++){
    const g=sqrt(q*q+1/b),lambda=q*q*(1+b*q*q)
    const left=match(a,q,g,b,r,chi,lambda)
    const right=match(d,q,g,b,r,chi,lambda)
    const gap=target-(q*length+left.phi+right.phi)
    if(Math.abs(gap)<1e-11){
      const norm=1/sqrt(length+2*(left.mass+right.mass))
      return {q,phase:left.phi-q*a,norm,force:norm*right.force,omega:sqrt(lambda)}
    }
    q+=gap
  }
  throw Error('Wound string mode did not converge')
}

// B is measured on the lower partials, which already include the effect
// of the short plain ends. Match that curvature once, at the 16th partial.
// For a single course use the mean termination and effective rigidity.
export function woundModes(p,B){
  if(!p.jacket)return null
  const old=cache.get(p)
  if(old?.B===B)return old.values
  const {front,back,ratio:r,stiffness:chi}=p.jacket
  const a=front/p.length,d=back/p.length
  const target=(1+256*B)/(1+B)
  const mode=(n,b)=>section(n,b,r,chi,a,d)
  let b=B/(PI*PI)
  for(let j=0;j<6;j++){
    const residual=(mode(16,b).omega/(16*mode(1,b).omega))**2-target
    if(Math.abs(residual)<1e-12)break
    b-=residual/(255*PI*PI)
  }
  const fundamental=mode(1,b).omega
  const values=Array.from({length:112},(_,i)=>{
    const n=i+1
    const {q,phase,norm,force,omega}=mode(n,b)
    const shear=force/(PI*n*(1+B*n*n))
    return {q,phase,norm,shear,ratio:omega/fundamental}
  })
  cache.set(p,{B,values})
  return values
}
