import {noteName} from './examples.mjs'

const colors=['160f10','251819','412326','724038','a96543','e2a35d','ffda8f','fff7dd']
  .map(c=>[0,2,4].map(i=>parseInt(c.slice(i,i+2),16)))
const palette=Array.from({length:256},(_,i)=>{
  const v=i/255*(colors.length-1),k=Math.min(colors.length-2,Math.floor(v)),u=v-k
  return colors[k].map((c,j)=>Math.round((1-u)*c+u*colors[k+1][j]))
})
const text='#f8e7cb'
export function spectrum(c,w,h,image){
  if(!image)return
  const {db,width,height,from,octaves}=image
  const off=document.createElement('canvas')
  off.width=width;off.height=height
  const pen=off.getContext('2d')
  const out=pen.createImageData(width,height)
  for(let i=0;i<db.length;i++){
    const rgb=palette[db[i]]
    const j=4*i
    out.data[j]=rgb[0];out.data[j+1]=rgb[1];out.data[j+2]=rgb[2];out.data[j+3]=255
  }
  pen.putImageData(out,0,0)
  c.drawImage(off,0,0,w,h)
  c.font='11px Outfit, sans-serif'
  c.textAlign='right'
  for(const f of [55,220,880,3520]){
    const y=Math.round(h*(1-Math.log2(f/from)/octaves))+.5
    c.strokeStyle='#ffeecc33'
    c.beginPath();c.moveTo(0,y);c.lineTo(w-56,y);c.stroke()
    c.fillStyle='#110d0dcc'
    c.fillRect(w-54,y-8,54,16)
    c.fillStyle=text
    c.fillText(f+' Hz',w-3,y+3.5)
  }
}

export function hammers(c,w,h,strokes){
  const rows=strokes.slice().reverse()
  const max=Math.max(...rows.map(n=>n.lead))
  const start=44,end=w-78,span=end-start,top=23
  const map=v=>end-span*v/max
  const room=h-top,dy=Math.min(36,room/rows.length)
  const line=(a,b,y,color,width)=>{
    c.beginPath();c.lineWidth=width;c.strokeStyle=color
    c.moveTo(a,y);c.lineTo(b,y);c.stroke()
  }
  c.textBaseline='middle'
  c.fillStyle='#cfbda8'
  c.font='12px Outfit, sans-serif'
  c.fillText('Key starts',start,9)
  c.textAlign='center'
  c.fillText('Impact',end,9)
  c.strokeStyle='#f1d8a468';c.lineWidth=1
  c.beginPath();c.moveTo(end,top-3);c.lineTo(end,h);c.stroke()
  c.font='13px Outfit, sans-serif'
  rows.forEach(({midi,lead,flight},i)=>{
    const y=top+room/2+(i+.5-rows.length*.5)*dy
    c.textAlign='left';c.fillStyle=text;c.fillText(noteName(midi,rows.length>1),0,y)
    const a=map(lead),b=map(flight)
    line(a,b,y,'#bd8657',3)
    line(b,end,y,'#f7dc91',4)
    c.fillStyle='#c79664'
    c.beginPath();c.arc(a,y,3.7,0,Math.PI*2);c.fill()
    c.fillStyle='#fce5b8'
    c.beginPath();c.arc(end,y,4,0,Math.PI*2);c.fill()
    c.textAlign='right'
    c.fillText((lead*1000).toFixed(1)+' ms',w,y)
  })
}
