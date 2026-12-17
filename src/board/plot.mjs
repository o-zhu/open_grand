// Transverse modes, seen from above with the player's end to the left.
import {field,modeGrid} from './field.mjs'
import {pitch} from '../pitch.mjs'
import {modes} from './board.mjs'

const {nx,nz,x0,z0,dx,dz,outline,points,ribs,bridges}=field
const ivory='#fff5df', brass='#edcc92', cool='#83c5cf'
const TAU=Math.PI*2
const {max,min,abs,round}=Math
export {pitch}

function line(ctx, pts, color, width, close=false) {
  ctx.beginPath()
  for (const [x,y] of pts) ctx.lineTo(x,y)
  if (close) ctx.closePath()
  if (color) {
    ctx.strokeStyle=color
    ctx.lineWidth=width
    ctx.stroke()
  }
}
function dot(ctx, x,y,r, fill, stroke, width) {
  ctx.beginPath()
  ctx.arc(x,y,r,0,TAU)
  if (fill) {ctx.fillStyle=fill; ctx.fill()}
  if (stroke) {ctx.strokeStyle=stroke; ctx.lineWidth=width; ctx.stroke()}
}
function size(canvas,w,h,ratio) {
  canvas.width=max(1,round(w*ratio))
  canvas.height=max(1,round(h*ratio))
  const ctx=canvas.getContext('2d')
  ctx.scale(ratio,ratio)
  ctx.lineJoin=ctx.lineCap='round'
  return ctx
}

// Upsample the displacement before mapping to signed colours. Draw the
// nodal contours at actual interpolated zeros, excluding flat outer cells.
function paint(ctx, index, top, left, width, height) {
  const samples=modeGrid(index)
  const image=document.createElement('canvas')
  const W=image.width=round(width*1.35), H=image.height=round(height*1.35)
  const layer=image.getContext('2d'), bitmap=layer.createImageData(W,H)
  const pixels=bitmap.data
  for(let j=0;j<H;j++) {
    const z=(1-(j+.5)/H)*(nz-1), row=Math.floor(z), t=z-row
    for(let i=0;i<W;i++) {
      const x=(i+.5)/W*(nx-1), col=Math.floor(x), s=x-col
      const p=nx*row+col, k=4*(j*W+i)
      const a=samples[p], b=samples[p+1], c=samples[p+nx], d=samples[p+nx+1]
      const f=((1-t)*((1-s)*a+s*b)+t*((1-s)*c+s*d))/127
      const u=(i+.47*j)*1.7
      const grain=1.4*Math.sin(u+.18*Math.sin(u*.11)) + 1.3*Math.sin(u*.24)
      const l=Math.pow(abs(f),.58), pos=f>0
      const tint=grain + max(0,1-abs(abs(f)*8-round(abs(f)*8))*24)*17*min(1,l*14)
      pixels[k]=30+(pos?208:73)*l+tint
      pixels[k+1]=33+(pos?145:150)*l+tint
      pixels[k+2]=33+(pos?56:166)*l+tint
      pixels[k+3]=255
    }
  }
  layer.putImageData(bitmap,0,0)
  ctx.drawImage(image,left,top,width,height)
  const w=width/(nx-1),h=height/(nz-1)
  ctx.beginPath()
  for(let z=0;z<nz-1;z++)for(let x=0;x<nx-1;x++) {
    const k=z*nx+x
    const a=samples[k], b=samples[k+1], c=samples[k+nx+1], d=samples[k+nx]
    // Reject cells that only intersect the zero extension outside the wood.
    if (max(a,b,c,d)<=0 || min(a,b,c,d)>=0) continue
    const hits=[]
    const cut=(u,v,i,j,di,dj)=>{
      if((u<0)===(v<0))return
      const t=-u/(v-u)
      hits.push([left+(x+i+t*di)*w,top+height-(z+j+t*dj)*h])
    }
    cut(a,b,0,0,1,0); cut(b,c,1,0,0,1); cut(c,d,1,1,-1,0); cut(d,a,0,1,0,-1)
    for(let i=1;i<hits.length;i+=2) {
      ctx.moveTo(...hits[i-1]); ctx.lineTo(...hits[i])
    }
  }
  ctx.strokeStyle='rgba(252,241,217,.68)'
  ctx.lineWidth=1.1
  ctx.stroke()
}

export function makePlot(map, chart) {
  const base=document.createElement('canvas')
  let W,H,w,h,ratio,canvas,bars,scale,locations=[],index,transform

  function redraw(mode) {
    index=mode
    if (!(W>1 && H>1)) return
    const ctx=size(base,W,H,ratio)
    const path=outline.map(transform)
    // Layer a slim timber edge against a soft contact shadow.
    ctx.save()
    ctx.shadowColor='#000a'; ctx.shadowBlur=22; ctx.shadowOffsetY=7
    line(ctx,path,'#6f5033',7,true); ctx.fillStyle='#493623'; ctx.fill()
    ctx.restore()
    line(ctx,path,'#c49d64',3.8,true)
    line(ctx,path,'#30241b',2.3,true)
    ctx.save()
    ctx.clip()
    const [x,y]=transform([x0,z0+(nz-1)*dz])
    paint(ctx,index,y,x,(nx-1)*dx*scale,(nz-1)*dz*scale)
    for (const rib of ribs) {
      line(ctx,rib.map(transform),'#11141128',scale*.026)
      line(ctx,rib.map(transform),'#fff0c633',.8)
    }
    for (const bridge of bridges) {
      const path=bridge.map(transform)
      line(ctx,path,'#17120fdd',max(4,scale*.032))
      line(ctx,path,'#d7bb88',max(2.2,scale*.021))
      line(ctx,path,'#473324',max(1.4,scale*.015))
    }
    ctx.restore()
    line(ctx,path,'#e9c68c',1.1,true)
    for(const {x,z,r} of field.holes){
      const [cx,cy]=transform([x,z])
      dot(ctx,cx,cy,scale*r,'#201814','#b48b56',.65)
    }
    for(const [x,y] of locations) dot(ctx,x,y,min(2.3,max(1.1,scale*.0055)),ivory,'#302319',.65)
  }

  function resize() {
    W=map.clientWidth; H=map.clientHeight; w=chart.clientWidth; h=chart.clientHeight
    ratio=min(2,devicePixelRatio||1)
    canvas=size(map,W,H,ratio)
    bars=size(chart,w,h,ratio)
    scale=min((W-22)/2.15,(H-22)/1.55)
    transform=([x,z])=>[W/2+(x-1.65)*scale,H/2-z*scale]
    locations=points.map(transform)
    if (index!=null) redraw(index)
  }

  function draw(mode, selected, energy) {
    if (!(W>24 && H>24)) return
    if(mode!==index)redraw(mode)
    const ctx=canvas
    ctx.clearRect(0,0,W,H)
    ctx.drawImage(base,0,0,W,H)
    const chosen=selected-21
    for (const [i,amount] of energy.entries()) if (amount>.015) {
      const [x,y]=locations[i]
      ctx.save()
      ctx.globalAlpha=min(1,.36+amount)
      dot(ctx,x,y,6+amount*16,'#fff3bc23','#fff8d9a8',1.3)
      ctx.shadowColor='#fffbcf'; ctx.shadowBlur=10
      dot(ctx,x,y,3+amount*3,'#fffbe2','#fff9da',1)
      ctx.restore()
    }
    const [x,y]=locations[chosen]
    dot(ctx,x,y,7,'#19191638','#1b1511',3.8)
    dot(ctx,x,y,7,null,ivory,1.8)
    dot(ctx,x,y,3.5,ivory)
    const tx=x+(x>W-80?-38:38), ty=y+(y<52?28:-28)
    line(ctx,[[x,y],[tx,ty]],'#1e1a16ad',2.8)
    line(ctx,[[x,y],[tx,ty]],ivory,.9)
    ctx.font='500 13px '+(getComputedStyle(map).fontFamily||'sans-serif')
    ctx.textAlign='center'
    ctx.fillStyle='#191815'
    ctx.beginPath()
    ctx.roundRect(tx-21,ty-12,42,24,4)
    ctx.fill()
    ctx.strokeStyle='#f5d49c99'; ctx.stroke()
    ctx.fillStyle=ivory
    ctx.fillText(pitch(selected),tx,ty+4.5)

    const {weights}=modes[index], step=w/88
    const peak=max(...weights.map(abs))
    bars.clearRect(0,0,w,h)
    line(bars,[[0,h/2],[w,h/2]],'#ffffff4d',1)
    for(let i=0;i<88;i++) {
      const x=(i+.5)*step, v=weights[i]/peak
      if (energy[i]>.015 || i===chosen) {
        bars.fillStyle=energy[i]>.015?'#fff1d537':'#fff1d51b'
        bars.fillRect(x-step/2,0,step,h)
      }
      line(bars,[[x,h/2],[x,h/2-v*(h/2-4)]],
        i===chosen || energy[i]>.015?ivory:v>0?brass:cool,max(1.2,step*.55))
      if(i===chosen) dot(bars,x,h/2-v*(h/2-4),3.6,ivory,'#241e1a',.8)
    }
  }
  function pick(event) {
    const host=event.currentTarget, rect=host.getBoundingClientRect()
    const x=event.clientX-rect.left,y=event.clientY-rect.top
    if (host===chart) return max(21,min(108,21+Math.floor(x*88/rect.width)))
    let d=event.pointerType==='touch'?36:26, key
    locations.forEach(([u,v],i)=>{
      const r=Math.hypot(u-x,v-y)
      if (r<d){d=r; key=i+21}
    })
    return key
  }
  return {resize,draw,pick}
}
