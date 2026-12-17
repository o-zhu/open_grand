// Analysis only. The two channels form one complex signal. Opposite
// frequency bins then give the sum of the left and right powers without
// cancelling signals recorded in opposite polarity.
const tau=2*Math.PI
function transform(n){
  const c=new Float64Array(n/2),s=new Float64Array(n/2)
  const x=new Float64Array(n),y=new Float64Array(n)
  const swap=new Uint16Array(n),weight=new Float64Array(n)
  for(let i=0;i<n;i++){
    swap[i]=(swap[i>>1]>>1)|((i&1)*(n>>1))
    weight[i]=(1-Math.cos(tau*i/n))/n
    if(i<n/2){c[i]=Math.cos(tau*i/n);s[i]=-Math.sin(tau*i/n)}
  }
  return (left,right,at)=>{
    for(let j=0;j<n;j++){
      const k=at+j-(n>>1),l=swap[j]
      x[l]=weight[j]*(left[k]??0)
      y[l]=weight[j]*(right[k]??0)
    }
    for(let span=2;span<=n;span*=2){
      const stride=n/span,half=span>>1
      for(let a=0;a<n;a+=span){
        for(let j=0;j<half;j++){
          const p=a+j,q=p+half,k=j*stride
          const re=c[k]*x[q]-s[k]*y[q],im=c[k]*y[q]+s[k]*x[q]
          x[q]=x[p]-re;y[q]=y[p]-im
          x[p]+=re;y[p]+=im
        }
      }
    }
    return k=>x[k]**2+y[k]**2+x[n-k]**2+y[n-k]**2
  }
}
export function spectrogram(left,right,rate,width=440,height=240){
  const power=new Float32Array(width*height)
  const from=27.5,octaves=9
  // Long windows separate the bass partials. Shorter windows show
  // the first few milliseconds in the upper strings.
  const windows=[[8192,0,288],[4096,288,1320],[2048,1320,4380],[1024,4380,Infinity]]
  let peak=0
  for(const [n,lo,hi] of windows){
    const fft=transform(n),bands=[]
    for(let row=0;row<height;row++){
      const hz=from*2**(octaves*(1-(row+.5)/height))
      if(hz<lo||hz>=hi)continue
      const f=hz*n/rate,scale=2**(.5*octaves/height)
      const a=Math.max(1,Math.min(Math.round(f),Math.ceil(f/scale)))
      const b=Math.min(n/2,Math.max(Math.round(f),Math.floor(f*scale)))
      bands.push([row*width,a,b])
    }
    for(let i=0;i<width;i++){
      const bin=fft(left,right,Math.round(left.length*(i+.5)/width))
      for(const [offset,a,b] of bands){
        let p=0
        for(let k=a;k<=b;k++)p=Math.max(p,bin(k))
        power[offset+i]=p
        peak=Math.max(peak,p)
      }
    }
  }
  const db=new Uint8ClampedArray(power.length)
  if(peak>0)for(let i=0;i<power.length;i++)db[i]=255*(1+10/66*Math.log10(power[i]/peak))
  return {db,width,height,from,octaves}
}
