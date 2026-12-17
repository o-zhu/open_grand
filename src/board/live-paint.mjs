import {field} from './field.mjs'
import {pitch} from '../pitch.mjs'

const {nx,nz,x0,z0,dx,dz}=field
const {min,max,abs,round}=Math
const dark=[24,30,32]
const heat=[dark,[24,59,79],[28,109,132],[66,173,171],[220,166,86],[255,210,115],[255,247,211]]
const wave=[[87,210,236],[42,119,146],dark,[196,129,58],[255,224,153]]

// Make the palette once, with faint isolines that follow the simulated field.
// These are amplitude contours, never a time-driven texture.
function palette(stops,signed){
  const colors=new Uint32Array(4097)
  for(let i=0;i<=4096;i++){
    const u=signed?i/2048-1:i/4096
    const mag=abs(u)**(signed?.68:.78)
    const s=(signed?.5+Math.sign(u)*mag*.5:mag)*(stops.length-1)
    const j=min(stops.length-2,Math.floor(s))
    const bands=mag*7
    const edge=max(0,1-abs(bands-round(bands))*11)*min(1,mag*6)*18
    const rgb=stops[j].map((v,k)=>min(255,round(v+(stops[j+1][k]-v)*(s-j)+edge)))
    colors[i]=rgb[0]+256*rgb[1]+65536*rgb[2]+0xff000000
  }
  return colors
}
const sequential=palette(heat,false),diverging=palette(wave,true)

function spline(a,b,c,d,t){
  return b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)))
}
// Catmull-Rom interpolation of the physical values before colour mapping.
// Sample on a fine rectangular grid and clip to the actual outline.
export function magnify(input,strip,out,k){
  const w=(nx-1)*k+1
  for(let j=0;j<nz;j++){
    let index=j*w
    for(let i=0;i<nx-1;i++){
      const p=j*nx+i,a=input[p-(i>0)],b=input[p],c=input[p+1],d=input[p+(i<nx-2?2:1)]
      for(let h=0;h<k;h++)strip[index++]=spline(a,b,c,d,h/k)
    }
    strip[index]=input[(j+1)*nx-1]
  }
  for(let j=0;j<nz-1;j++){
    const before=max(j-1,0)*w,after=min(j+2,nz-1)*w
    for(let h=0;h<k;h++){
      const t=h/k,row=(j*k+h)*w
      for(let x=0;x<w;x++)out[row+x]=spline(strip[before+x],strip[j*w+x],strip[(j+1)*w+x],strip[after+x],t)
    }
  }
  out.set(strip.subarray((nz-1)*w),(nz-1)*k*w)
}

function path(pts,transform,close=false){
  const p=new Path2D()
  for(const pair of pts)p.lineTo(...transform(pair))
  if(close)p.closePath()
  return p
}
function line(c,p,color,w){
  c.strokeStyle=color;c.lineWidth=w;c.stroke(p)
}
function dot(c,x,y,r,color,edge,width){
  c.beginPath();c.arc(x,y,r,0,Math.PI*2)
  c.fillStyle=color;c.fill()
  if(edge){c.strokeStyle=edge;c.lineWidth=width;c.stroke()}
}
const make=()=>document.createElement('canvas')
export function livePaint(canvas,k=3){
  const base=make(),detail=make(),raster=make(),ink=canvas.getContext('2d')
  const fill=raster.getContext('2d')
  const w=raster.width=(nx-1)*k+1,h=raster.height=(nz-1)*k+1
  const bitmap=fill.createImageData(w,h),pixels=new Uint32Array(bitmap.data.buffer)
  const strip=new Float32Array(w*nz),values=new Float32Array(w*h)
  let width,height,scale,ratio,points=[],boundary,vertical,origin
  function resize(){
    width=canvas.clientWidth;height=canvas.clientHeight
    ratio=min(2.5,devicePixelRatio||1)
    if(width<8||height<8)return
    vertical=height>width
    scale=min((vertical?height-18:width-18)/2.13,(vertical?width-18:height-18)/1.43)
    const at=([x,z])=>vertical?[width/2+z*scale,height/2-(x-1.62)*scale]:
      [width/2+(x-1.62)*scale,height/2-z*scale]
    origin=at([x0,z0]);boundary=path(field.outline,at,true)
    points=field.points.map(at)
    for(const host of [base,detail,canvas]){
      host.width=round(width*ratio);host.height=round(height*ratio)
      const c=host.getContext('2d')
      c.scale(ratio,ratio)
      c.lineCap=c.lineJoin='round'
    }
    const b=base.getContext('2d')
    b.shadowBlur=12*ratio;b.shadowOffsetY=5*ratio;b.shadowColor='#090605b3'
    b.fillStyle='#141617';b.fill(boundary);b.shadowColor='transparent'
    line(b,boundary,'#2b211b',6);line(b,boundary,'#966c43',3.5)
    const c=detail.getContext('2d')
    c.save();c.clip(boundary)
    // Subtle spruce grain follows the board, with ribs below the bridges.
    for(let i=-80;i<=380;i++){
      const z=-1.72+.009*i
      line(c,path([[.36,z],[2.72,z+1.04]],at),'#feeace0b',.56)
    }
    for(const rib of field.ribs){
      const r=path(rib,at)
      line(c,r,'#0610152b',max(2,scale*.026))
      line(c,r,'#ffefd333',.65)
    }
    for(const bridge of field.bridges){
      const p=path(bridge,at),weight=max(3.3,scale*.039)
      line(c,p,'#100e0bea',weight+1.1)
      line(c,p,'#dfbc83',weight*.74)
      line(c,p,'#3e2a1d',weight*.48)
    }
    for(const [x,y] of points)dot(c,x,y,max(.6,scale*.0051),'#fdf3d9','#332520',.33)
    c.restore()
    line(c,boundary,'#221b15',1.95)
    line(c,boundary,'#e5c48d',.9)
    for(const {x,z,r} of field.holes)dot(c,...at([x,z]),scale*r,'#1e1917','#b5905b',.56)
  }
  function draw(field,gain,signed,notes,hover){
    if(!boundary||width<8||height<8)return
    ink.clearRect(0,0,width,height)
    ink.drawImage(base,0,0,width,height)
    magnify(field,strip,values,k)
    const colors=signed?diverging:sequential
    const offset=signed?2048:0,mul=(4096-offset)*gain
    for(let i=0;i<pixels.length;i++)pixels[i]=colors[max(0,min(4096,round(offset+values[i]*mul)))]
    fill.putImageData(bitmap,0,0)
    ink.save()
    ink.clip(boundary)
    ink.translate(...origin)
    if(vertical)ink.rotate(-Math.PI/2)
    else ink.scale(1,-1)
    // Pixel centres coincide with grid nodes, including the edge samples.
    const sx=dx*scale/k,sy=dz*scale/k
    ink.drawImage(raster,-sx*.5,-sy*.5,w*sx,h*sy)
    ink.restore()
    ink.drawImage(detail,0,0,width,height)
    ink.save()
    for(const [m,weight] of notes){
      const [x,y]=points[m-21]
      const r=min(6,max(2.4,.019*scale))+weight*2
      ink.globalAlpha=min(1,Math.sqrt(weight)*2.6)
      dot(ink,x,y,r+3.3,'#fff7cc29')
      dot(ink,x,y,r,'#130e0aab','#fff4d1',1)
      dot(ink,x,y,r*.55,'#fff7d7')
    }
    ink.restore()
    if(hover){
      const [x,y]=points[hover-21]
      const right=x<width/2,below=y<height/2
      const l=max(1,min(width-45,x+(right?15:-59)))
      const t=max(1,min(height-25,y+(below?15:-39)))
      const tag=new Path2D(),leader=new Path2D()
      tag.roundRect(l,t,44,24,5)
      leader.moveTo(x,y);leader.lineTo(l+(right?4:40),t+(below?4:20))
      line(ink,leader,'#21160b',3)
      line(ink,leader,'#fff1cf',1.2)
      ink.fillStyle='#191513f5';ink.fill(tag);line(ink,tag,'#f3d6a6bf',1)
      ink.fillStyle='#fff4e1';ink.textAlign='center';ink.font='13px Outfit, system-ui'
      ink.fillText(pitch(hover),l+22,t+16.5)
      dot(ink,x,y,6,'#1a1a19','#fff1cf',1.3)
      dot(ink,x,y,2.7,'#fff6d8')
    }
  }
  function pick(e){
    const rect=canvas.getBoundingClientRect()
    let closest=e.pointerType==='touch'?19:12,midi
    for(let i=0;i<points.length;i++){
      const d=Math.hypot(points[i][0]+rect.left-e.clientX,points[i][1]+rect.top-e.clientY)
      if(d<closest){closest=d;midi=21+i}
    }
    return midi
  }
  return {resize,draw,pick}
}
