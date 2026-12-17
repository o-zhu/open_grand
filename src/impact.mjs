import {contact,courseInfo} from './audio/player.mjs'
const $=key=>document.getElementById(key)
const show=(key,value)=>{$(key).textContent=value}
const ms=t=>(1000*t).toFixed(2)+' ms'
// A trace is measured on an isolated course and never enters the audio path.
export function impactInspector(seek,audition,restore){
  let trace,frame=0,version=0,series,unit,precision,maximum=0
  const channels={
    force:['samples',4,0,1,'N',1],
    wire1:['ledger',7,0,1,'N',2],
    wire2:['ledger',7,1,1,'N',2],
    wire3:['ledger',7,2,1,'N',2],
    strings:['ledger',7,3,1e3,'mJ',2],
    hammer:['ledger',7,4,1e3,'mJ',2],
    shaft:['ledger',7,5,1e6,'µJ',1],
    work:['ledger',7,6,1e3,'mJ',2],
    bend:['lean',2,1,1e6,'µm',1],
    twist:['lean',2,0,1e3,'mrad',2]
  }
  function plot(){
    const s=$('signal'),key=s.value,label=s.selectedOptions[0].text
    const [field,stride,index,scale,units,places]=channels[key]
    const {size}=trace
    series=Array.from({length:size},(_,i)=>trace[field][i*stride+index]*scale)
    unit=units;precision=places
    if(unit==='N'&&trace.force<.1){
      unit='mN';precision=3
      series=series.map(x=>1000*x)
    }else if(unit==='mJ'&&trace.joules<.001){
      unit='µJ';precision=3
      series=series.map(x=>1000*x)
    }
    maximum=0
    for(let i=1;i<size;i++)if(Math.abs(series[i])>Math.abs(series[maximum]))maximum=i
    const range=Math.max(1e-10,Math.abs(series[maximum]))
    const bipolar=series.some(v=>v<-.001*range)
    const mid=bipolar?32:60,mag=bipolar?28:56
    const points=series.map((v,i)=>
      (i*600/Math.max(1,size-1)).toFixed(2)+','+(mid-mag*v/range).toFixed(2))
    const line='M'+points.join(' L')
    $('restAxis').setAttribute('d',bipolar?'M0 32 H600':'')
    $('forceOutline').setAttribute('d',line)
    $('forceArea').setAttribute('d',line+' L600,'+mid+' H0 Z')
    $('forceScrub').setAttribute('aria-label',label+' over time')
    show('forceMax',key==='force'?'Peak force':'Peak')
    $('forceMax').disabled=range<=1e-10
  }
  $('signal').onchange=()=>{
    if(!trace)return
    halt();plot();update(+$('forceScrub').value)
  }
  function halt(){
    version++
    cancelAnimationFrame(frame)
    frame=0
    show('forcePlay','Replay')
  }
  $('forcePlay').onclick=async()=>{
    if(!trace)return
    if(frame){halt();return}
    const ticket=++version
    await audition()
    if(ticket!==version||!trace)return
    const start=performance.now()
    show('forcePlay','Pause')
    let previous=-1
    const advance=t=>{
      if(!trace||ticket!==version)return
      const k=Math.max(0,Math.min(trace.size-1,Math.floor((t-start)/1800*trace.size)))
      if(k!==previous)update(k)
      previous=k
      if(k<trace.size-1)frame=requestAnimationFrame(advance)
      else halt()
    }
    frame=requestAnimationFrame(advance)
  }
  function clear(){
    const open=!!trace
    halt()
    trace=null
    $('impactPanel').hidden=true
    $('impact').setAttribute('aria-pressed','false')
    if(open)restore()
  }
  function update(k){
    if(!trace)return
    const {size,rate,samples}=trace
    const t=(k+.5)/rate
    const value=series[k].toFixed(precision)+' '+unit
    const description=ms(t)+' · '+value
    show('force',value)
    show('instant',ms(t))
    const key=$('signal').value
    const skipped=key==='wire1'&&trace.bypass
    show('felt',skipped?'Cleared by the shift':key==='force'?
      samples[4*k+1].toFixed(3)+' mm felt compression':trace.force<.1?(samples[4*k]*1000).toFixed(3)+' mN total force':samples[4*k].toFixed(1)+' N total force')
    $('forceCursor').style.left=(100*k/(size-1))+'%'
    $('forceScrub').value=k
    $('forceScrub').setAttribute('aria-valuetext',description)
    seek(t,trace.shapeAt(k))
  }
  function inspect(m,v,soft,measured){
    halt()
    const next=measured??contact(m,v,soft,true)
    if(!next||next.size<2)return clear()
    trace=next
    const {size,peak,joules,rebound,impacts,contact:duration}=trace
    const p=courseInfo(m)
    const select=$('signal')
    for(const option of select.options)if(option.value.startsWith('wire')){
      option.disabled=+option.value.slice(-1)>p.count
      if(option.disabled&&option.selected)select.value='force'
    }
    plot()
    $('forceScrub').max=size-1
    show('span',ms(duration))
    show('energy',joules<.001?(joules*1e6).toFixed(3)+' µJ':(joules*1000).toFixed(1)+' mJ')
    show('rebound',rebound.toFixed(2)+' m/s rebound')
    show('contacts',impacts+' contact'+(impacts===1?'':'s'))
    show('wire',p.count+' '+(p.count===1?'string':'strings')+' · '+(p.L*1000).toFixed(0)+' mm · '+p.hz.toFixed(1)+' Hz')
    $('impact').setAttribute('aria-pressed','true')
    $('impactPanel').hidden=false
    update(peak)
  }
  $('forceScrub').oninput=e=>{halt();update(+e.target.value)}
  $('forceMax').onclick=()=>{halt();if(trace)update(maximum)}
  $('forceClose').onclick=clear
  return {inspect,clear,get active(){return !!trace}}
}
