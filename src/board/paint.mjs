const {min,max,abs,round}=Math

// Cubic interpolation of |f|^.58, uniform in sqrt(|f|) so the table
// resolves the dark bands around a node. Keep the analytic expression
// close to zero where the slope grows without bound.
const steps=2048,curve=new Float64Array(steps*4)
for(let i=1;i<steps;i++){
  const a=(i/steps)**1.16,b=((i+1)/steps)**1.16
  const u=1.16*a/i,v=1.16*b/(i+1)
  curve[4*i]=a;curve[4*i+1]=u
  curve[4*i+2]=3*(b-a)-2*u-v
  curve[4*i+3]=u+v-2*(b-a)
}
function light(value){
  if(value===0)return 0
  if(value<.001||value>=1)return value**.58
  const x=Math.sqrt(value)*steps,i=Math.floor(x),j=i*4,t=x-i
  return curve[j]+t*(curve[j+1]+t*(curve[j+2]+t*curve[j+3]))
}

// The wood is fixed in board coordinates. Its phase (x + .47*y)*1.7
// repeats along integer diagonals. All 40 modes use the same short
// strip and interpolation columns until the next resize.
export function painter(W,H,nx,nz){
  const grain=new Float64Array(100*W+47*H)
  for(let i=0;i<grain.length;i++){
    const u=i*.017
    grain[i]=1.4*Math.sin(u+.18*Math.sin(u*.11))+1.3*Math.sin(u*.24)
  }
  const cols=new Uint16Array(W),blend=new Float64Array(W)
  for(let i=0;i<W;i++){
    const x=(i+.5)/W*(nx-1)
    cols[i]=Math.floor(x);blend[i]=x-cols[i]
  }
  return function fill(samples,pixels){
    for(let j=0;j<H;j++) {
      const z=(1-(j+.5)/H)*(nz-1), row=Math.floor(z), t=z-row
      for(let i=0;i<W;i++) {
        const s=blend[i],p=nx*row+cols[i],k=4*(j*W+i)
        const a=samples[p], b=samples[p+1], c=samples[p+nx], d=samples[p+nx+1]
        const f=((1-t)*((1-s)*a+s*b)+t*((1-s)*c+s*d))/127
        const l=light(abs(f)), pos=f>0
        const tint=grain[100*i+47*j] + max(0,1-abs(abs(f)*8-round(abs(f)*8))*24)*17*min(1,l*14)
        pixels[k]=30+(pos?208:73)*l+tint
        pixels[k+1]=33+(pos?145:150)*l+tint
        pixels[k+2]=33+(pos?56:166)*l+tint
        pixels[k+3]=255
      }
    }
  }
}
