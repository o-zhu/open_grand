// Transverse modes, seen from above with the player's end to the left.
import {field,modeGrid} from './field.mjs'
import {pitch} from '../pitch.mjs'
import {modes} from './board.mjs'
import {painter} from './paint.mjs'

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
  const width=max(1,round(w*ratio)),height=max(1,round(h*ratio))
  if(canvas.width!==width)canvas.width=width
  if(canvas.height!==height)canvas.height=height
  const ctx=canvas.getContext('2d')
  ctx.setTransform(1,0,0,1,0,0)
  ctx.clearRect(0,0,width,height)
  ctx.scale(ratio,ratio)
  ctx.lineJoin=ctx.lineCap='round'
  return ctx
}

// Upsample the displacement before mapping to signed colours. Draw the
// nodal contours at actual interpolated zeros, excluding flat outer cells.
function paint(ctx, index, top, left, width, height, cache) {
  const samples=modeGrid(index)
  const W=round(width*1.35),H=round(height*1.35)
  if(cache.image?.width!==W||cache.image?.height!==H){
    const image=document.createElement('canvas')
    image.width=W;image.height=H
    const layer=image.getContext('2d')
    Object.assign(cache,{image,layer,bitmap:null,fill:null,ready:null})
  }
  const {image,layer}=cache
  const bitmap=cache.bitmap??=layer.createImageData(W,H)
  if(cache.ready!==index){
    cache.fill??=painter(W,H,nx,nz)
    cache.fill(samples,bitmap.data)
  }
  cache.ready=null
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
  const base=document.createElement('canvas'),cache={},lit=new Uint8Array(88)
  let lastKey,font,peak
  let W,H,w,h,ratio,canvas,bars,scale,locations=[],index,transform

  function redraw(mode) {
    index=mode
    lastKey=null
    if (!(W>24 && H>24)) return
    peak=max(...modes[index].weights.map(abs))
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
    paint(ctx,index,y,x,(nx-1)*dx*scale,(nz-1)*dz*scale,cache)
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
    const d=min(2,devicePixelRatio||1)
    const width=map.clientWidth,height=map.clientHeight
    const cw=chart.clientWidth,ch=chart.clientHeight
    font='500 13px '+(getComputedStyle(map).fontFamily||'sans-serif')
    if(w!==cw||h!==ch||ratio!==d){
      w=cw;h=ch;bars=size(chart,w,h,d);lastKey=null
    }
    if(W===width&&H===height&&ratio===d)return
    W=width;H=height;ratio=d
    canvas=size(map,W,H,ratio)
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
    let chartChanged=lastKey!==chosen
    for (let i=0;i<88;i++) {
      const amount=energy[i],on=+(amount>.015)
      if(lit[i]!==on){lit[i]=on;chartChanged=true}
      if(!on)continue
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
    ctx.font=font
    ctx.textAlign='center'
    ctx.fillStyle='#191815'
    ctx.beginPath()
    ctx.roundRect(tx-21,ty-12,42,24,4)
    ctx.fill()
    ctx.strokeStyle='#f5d49c99'; ctx.stroke()
    ctx.fillStyle=ivory
    ctx.fillText(pitch(selected),tx,ty+4.5)

    if(!chartChanged)return
    lastKey=chosen
    const {weights}=modes[index], step=w/88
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
  // Only automatic changes need background painting. Keep the interactive
  // selector synchronous, and present the map and label in the same turn.
  let worker,pending,serial=0,timeout
  function useWorker(enable){
    clearTimeout(timeout)
    pending=null
    worker?.terminate()
    worker=null
    if(!enable||typeof Worker==='undefined')return
    try{
      const w=worker=new Worker('./paint.js',{type:'module'})
      w.onmessage=({data})=>{
        if(worker!==w||pending?.id!==data.id)return
        const {mode,finish,width,height}=pending
        if(width===cache.image.width&&height===cache.image.height){
          try{cache.bitmap=new ImageData(data.pixels,width,height)}
          catch{return fallback()}
          cache.fill=null
          cache.ready=mode
        }
        clearTimeout(timeout)
        pending=null
        finish()
      }
      w.onerror=w.onmessageerror=e=>{e.preventDefault();if(w===worker)fallback()}
    }catch{useWorker(false)}
  }
  function fallback(){
    const job=pending
    useWorker(false)
    job?.finish()
  }
  function prepare(mode,finish){
    if(!worker||!cache.image)return finish()
    const {width,height}=cache.image,id=++serial
    clearTimeout(timeout)
    pending={id,mode,width,height,finish}
    timeout=setTimeout(fallback,120)
    try{
      const pixels=cache.bitmap?.data
      cache.bitmap=null
      const samples=modeGrid(mode).slice()
      worker.postMessage({id,width,height,nx,nz,samples,pixels},pixels?[samples.buffer,pixels.buffer]:[samples.buffer])
    }catch{fallback()}
  }
  return {resize,draw,pick,useWorker,prepare}
}
