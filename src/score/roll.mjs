// A time-proportional piano roll for performances without written rhythms.
const paper = '#f3ebdb'
export function mountRoll(el,score,onSeek) {
  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'width:100%;height:100%;display:block;cursor:crosshair;background:'+paper
  canvas.setAttribute('aria-label','Piano roll. Click to seek.')
  el.replaceChildren(canvas)
  const ctx = canvas.getContext('2d')
  const {notes,duration} = score
  let start=0, span=0, last=0
  const low = notes.reduce((n,e)=>Math.min(n,e.midi),54)-2
  const high = notes.reduce((n,e)=>Math.max(n,e.midi),66)+2
  function update(time) {
    last = time
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    span = Math.min(duration,Math.max(7,w/57))
    start = Math.max(0,Math.min(duration-span,time-span*.32))
    const y = m=>14+(high-m)*(h-43)/(high-low)
    const x = t=>36+(w-48)*(t-start)/span
    ctx.fillStyle = paper
    ctx.fillRect(0,0,w,h)
    ctx.font = 'italic 12px Georgia'
    for (let m=24;m<=108;m+=12) if (m>=low && m<=high) {
      ctx.fillStyle = '#958873'
      ctx.fillText('C'+(m/12-1),9,y(m)+4)
      ctx.fillStyle = '#59482e25'
      ctx.fillRect(31,y(m),w-38,1)
    }
    const step=span>14?2:1
    for (let t = Math.ceil(start/step)*step;t <= start+span;t+=step) {
      ctx.fillStyle = '#59482e19'
      ctx.fillRect(x(t),8,1,h-29)
      ctx.fillStyle = '#88775f'
      ctx.fillText(Math.floor(t/60)+':'+String(t%60).padStart(2,'0'),x(t)-10,h-7)
    }
    ctx.save()
    ctx.beginPath()
    ctx.rect(31,0,w-37,h)
    ctx.clip()
    for (const n of notes) {
      if (n.time>start+span) break
      const stop = n.time+n.duration
      if (stop<start) continue
      const active = n.time<=time && time<stop
      ctx.fillStyle = active?'#a03935':(n.midi<60?'#574021':'#16222c')
      ctx.globalAlpha = active?1:.45+.5*n.velocity/127
      const size = Math.max(2.2,Math.min(8,(h-43)/(high-low)*.88))
      ctx.beginPath()
      ctx.roundRect(x(n.time),y(n.midi)-size/2,Math.max(2,x(stop)-x(n.time)-1),size,2)
      ctx.fill()
    }
    ctx.restore()
    ctx.fillStyle = '#a03935'
    ctx.fillRect(x(time),8,1.5,h-29)
  }
  const observer = new ResizeObserver(()=>{
    const d = Math.min(2,window.devicePixelRatio)
    canvas.width = canvas.clientWidth*d
    canvas.height = canvas.clientHeight*d
    ctx.scale(d,d)
    update(last)
  })
  observer.observe(canvas)
  canvas.onclick = e=>onSeek(Math.min(duration,Math.max(0,start+(e.offsetX-36)/(canvas.clientWidth-48)*span)))
  return {update,dispose() { observer.disconnect(); canvas.remove() }}
}
