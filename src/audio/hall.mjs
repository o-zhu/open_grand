// A scoring space inspired by AIR's 300 m² hexagonal recording floor.
// The regular plan, canopy and gallery heights, material losses and all
// coordinates are design choices, not a survey or a measured room impulse.
const {sqrt,hypot,cos,sin,PI,max,min}=Math
export const hallPlan={
  area:300,canopy:8.25,galleries:[4.1,7.25,10.85],speed:343,
  // Four effective radiators on the loaded plate. Coordinates in the
  // instrument frame (toward tail, upward, across to the treble).
  radiators:[[2.1819,.85,-.2766],[1.5753,.84,-.21],[.9513,.84,.085],[.78,.84,.3402]],
  pair:[[-.3455,3.2373,2.3988],[1.8522,3.183,2.9737]]
}
const distance=(a,b)=>hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
function image(p,n,d){
  const u=2*(d-n[0]*p[0]-n[1]*p[1]-n[2]*p[2])
  return p.map((x,i)=>x+u*n[i])
}
function place(p){
  const a=p[0]-1.3,b=p[2]
  return [.36-.976*a+.218*b,p[1],-3.54+.218*a+.976*b]
}
// Image sources for the specular part. Approximate each balcony's
// scattering by the shortest section near the corresponding wall.
export function galleryPaths(plan=hallPlan){
  const d=sqrt(plan.area/(2*sqrt(3))),up=[0,1,0]
  const paths=[]
  for(const [source,p] of plan.radiators.entries()){
    const point=place(p)
    for(const [ear,receiver] of plan.pair.entries()){
      const ray=(kind,position,reflection,first=0)=>{
        const length=distance(position,receiver)+first
        // A wide stereo pair is heard alongside the local field.
        // The local virtual microphones are approximately 1.2 m away.
        const time=(length-1.2)/plan.speed
        const forward=(receiver[2]-position[2])/distance(position,receiver)
        const gain=reflection*(.81+.19*forward)*4.8/length
        paths.push({kind,source,ear,time,gain})
      }
      // The local pair already supplies the attack. Keep the more
      // distant direct and floor images behind it in the mix.
      ray('tree',point,.31)
      ray('floor',image(point,up,0),-.18)
      ray('canopy',image(point,up,plan.canopy),.67)
      for(let j=0;j<6;j++){
        const a=j*PI/3+.18,normal=[cos(a),0,sin(a)]
        const wall=image(point,normal,d)
        ray('wall',wall,.51)
        ray('floor and wall',image(wall,up,0),-.21)
        for(const [k,height] of plan.galleries.entries()){
          const along=.58*sin(71*j+13*k)+.84*(k-1)
          const inset=d-.85-.51*k
          const edge=[inset*normal[0]-along*normal[2],height,inset*normal[2]+along*normal[0]]
          const reflection=(.33-.04*k)*(cos(95.01*j+17.07*k)>.12?-1:1)
          ray('gallery',edge,reflection,distance(point,edge))
        }
      }
    }
  }
  return paths
}
// Power-normalized interpolation avoids losing the intermediate keys
// when nearby sources decorrelate on different paths.
export function spatialWeights(bridge){
  const {radiators:p}=hallPlan
  const a=bridge[0]-.45*bridge[2],w=[0,0,0,0]
  const at=j=>p[j][0]-.45*p[j][2]
  let k=0
  while(k<2&&a<at(k+1))k++
  const t=min(1,max(0,(at(k)-a)/(at(k)-at(k+1))))
  w[k]=cos(.5*PI*t)
  w[k+1]=sin(.5*PI*t)
  return w
}
const arrivals=galleryPaths()
// The concert pair looks across the lid from farther away. These
// broad mid/side bands colour the direct arrival only. The four
// reflected responses are stored inside the shared WebAssembly module.
const offAxis=[
  [142,0.83,1.4458,0.8238],
  [267,1.17,-2.0619,-1.2129],
  [487,0.89,1.6071,0.9638],
  [706,1.35,-0.7438,-1.0959],
  [1012,1.69,-1.1804,-1.5551],
  [1590,1.33,0.9776,0.6878],
  [3100,1.04,0.5582,0.6672]
]
export function hall(d,scale){
  d.position(1.027,0.754)
  for(const [i,[f,q,mid,side]] of offAxis.entries()){
    d.offAxis(i,f,q,10**(mid/40),10**(side/40))
  }
  for(const p of scale)d.location(p.midi-21,...spatialWeights(p.bridge))
  for(const path of arrivals)d.arrival(path.source,path.ear,path.time,path.gain)
}
