import {duration,sampleRate,names,chords,studies,noteName,profiles} from './audio/examples.mjs'
import {spectrum,hammers} from './audio/plots.mjs'
import data from '../docs/calibration.json' with {type:'json'}
const $=id=>document.getElementById(id)
const descriptions=[
  'The speaking wires bend and stretch. This is their radiated tone, including the effect of the bridge and the slower side-to-side motion.',
  'The hammer impulse and the string reaction excite the wooden board. Hear the 176 lower modes and the high-frequency onset with the other open strings disconnected. The smoother part of the response stays in String tone.',
  'A brief felt rustle is followed by the key reaching its bed. Listen for the return of the mechanism just after one second.',
  'Listen for the other strings ringing in sympathy. This includes the change they make to the vibration of the board.',
  'Short lengths of wire beyond the bridge and the pressure bar can ring even when the speaking string is damped. Try A5 or C6.'
]
const complete='Listen for the brief weight of the hammer and the changing color of the note as the strings ring together.'
const query=new URLSearchParams(location.search)
const versions=['raw','fit','warm']
let version=versions.indexOf(query.get('voice'))
if(version<0)version=2
let depth=query.get('pedal')==='half'?.5:query.get('pedal')==='off'?0:1
let track=-1,ctx,stem,playing,last,request=0,loaded='',plot='wave'
const sets={'Listening studies':Object.entries(studies).map(([k,c])=>[k,c.name]),'Score chords':Object.entries(chords).map(([k,c])=>[k,c.name]),Notes:Array.from({length:88},(_,i)=>[i+21,noteName(i+21)])}
for(const [label,items] of Object.entries(sets)){
  const group=document.createElement('optgroup')
  group.label=label
  for(const [value,name] of items)group.append(new Option(name,value))
  $('which').append(group)
}
$('which').value=query.get('example')??'bells'
if(!$('which').value)$('which').value='bells'
const work=new Worker('./audition.js',{type:'module'})
const plots=[...document.querySelectorAll('[data-plot]')]
const choices=[...document.querySelectorAll('[data-track]')]
const pedals=[...document.querySelectorAll('[data-depth]')]
if(plots.some(b=>b.dataset.plot===query.get('show')))plot=query.get('show')
function stop(){
  if(playing){
    const {source,level}=playing
    const t=ctx.currentTime
    level.gain.cancelScheduledValues(t)
    level.gain.setTargetAtTime(0,t,.004)
    source.stop(t+.028)
  }
  playing=null
  $('sweep').style.display='none'
  $('strike').classList.remove('on')
  $('strike').setAttribute('aria-label','Play selected sound')
}
function sweep(id){
  if(!playing||playing!==id)return
  $('sweep').style.width=Math.min(1,Math.max(0,(ctx.currentTime-id.start)/duration))*100+'%'
  requestAnimationFrame(()=>sweep(id))
}
function display(){
  const canvas=$('wave'),box=canvas.getBoundingClientRect()
  if(!last||!box.width)return
  const W=canvas.width=Math.round(box.width*Math.min(2,devicePixelRatio)),H=canvas.height=Math.round(box.height*Math.min(2,devicePixelRatio))
  const c=canvas.getContext('2d')
  if(plot!=='wave'){
    c.scale(W/box.width,H/box.height)
    if(plot==='spectrum')spectrum(c,box.width,box.height,last.image)
    else hammers(c,box.width,box.height,last.strokes)
    return
  }
  c.strokeStyle='#cabe9e38'
  c.beginPath()
  for(let i=0;i<=7;i++){const x=Math.round(W*i/7)+.5;c.moveTo(x,0);c.lineTo(x,H)}
  for(let i=1;i<=3;i++){const y=Math.round(H*i/4)+.5;c.moveTo(0,y);c.lineTo(W,y)}
  c.stroke()
  const {left,right,peak}=last,n=left.length
  const g=c.createLinearGradient(0,0,W,0)
  g.addColorStop(0,'#ffdda2');g.addColorStop(.48,'#ebbb78');g.addColorStop(1,'#9c7046')
  c.fillStyle=g
  for(let i=0;i<W;i++){
    let a=0,b=0
    for(let j=Math.floor(n*i/W),end=Math.floor(n*(i+1)/W);j<end;j++){
      a=Math.max(a,Math.abs(left[j]))
      b=Math.max(b,Math.abs(right[j]))
    }
    const height=z=>Math.pow(z/Math.max(peak,1e-12),.68)*H*.48
    c.fillRect(i,H*.5-height(a),1,Math.max(1,height(a)+height(b)))
  }
}
function describe(){
  const chord=chords[$('which').value]??studies[$('which').value]
  const key=noteName(last.midi,!!chord)
  const caption=chord?.repeat?'Five strikes on '+key+' at the same touch. The readings describe the last strike. ':chord?chord.piece+' · '+last.strokes.map(n=>noteName(n.midi,!!chord)).join('  ')+'. Touch and the three readings refer to '+key+', the top note. ':''
  const lead=1000*Math.max(...last.strokes.map(n=>n.lead))
  const tip=plot==='flight'?(chord?.notes?'The first key starts moving '+lead.toFixed(1)+' ms before all '+last.strokes.length+' hammers reach the strings together.':'The key starts moving '+lead.toFixed(1)+' ms before impact.')+' The short gold section marks free flight.':plot==='spectrum'?
    'Time runs left to right. Higher frequencies appear at the top. Bright bands show strong vibrations, down to 66 dB below the peak.':'The upper and lower outlines follow the left and right microphones.'
  $('guide').textContent=caption+tip
  $('wave').setAttribute('aria-label',plot==='flight'?last.strokes.map(n=>noteName(n.midi,!!chord)+' starts '+(1000*n.lead).toFixed(1)+' ms before impact').join(', '):tip)
}
function reflect(){
  for(const b of choices)b.setAttribute('aria-pressed',+(b.dataset.track==='all'?-1:b.dataset.track)===track)
  versions.forEach((id,i)=>$(id).setAttribute('aria-pressed',version===i))
  for(const b of plots)b.setAttribute('aria-pressed',b.dataset.plot===plot)
  for(const b of pedals)b.setAttribute('aria-pressed',+b.dataset.depth===depth)
  $('scope').classList.toggle('flight',plot==='flight')
}
function result(fullRms){
  const silent=last.peak<1e-10
  const db=20*Math.log10(last.rms/fullRms)
  $('gain').textContent=silent?'No ringing duplex for this key':track<0?profiles[version]:(db.toFixed(1)+' dB relative to full piano')
  $('force').textContent=last.force.toFixed(1)+' N'
  $('contact').textContent=(1000*last.contact).toFixed(2)+' ms'
  $('speed').textContent=last.impactSpeed.toFixed(2)+' m/s'
  $('strike').disabled=silent
  $('explain').textContent=silent?'This part of the scale uses felt to quiet the short sections. Choose a key from A3 upward to hear them.':descriptions[track]||complete
  $('part').textContent=names[track]||'Full piano'
  $('scope').setAttribute('aria-busy','false')
  describe();display()
}
function fail(e){
  $('explain').textContent='The listening lab could not start. Try a current browser with WebAssembly SIMD support.'
  $('strike').disabled=true
  console.error(e)
}
function sound(){
  if($('strike').disabled)return
  const source=ctx.createBufferSource()
  const buffer=ctx.createBuffer(2,last.left.length,sampleRate)
  buffer.copyToChannel(last.left,0);buffer.copyToChannel(last.right,1)
  const level=ctx.createGain()
  level.gain.value=Math.min(.51/last.peak,.049/last.rms)
  source.buffer=buffer
  source.connect(level);level.connect(ctx.destination)
  const start=ctx.currentTime+.009
  const token=playing={source,level,start}
  source.onended=()=>{
    source.disconnect();level.disconnect()
    if(playing===token){playing=null;stop()}
  }
  source.start(start)
  $('sweep').style.display='block'
  $('strike').classList.add('on')
  $('strike').setAttribute('aria-label','Stop sound')
  sweep(token)
}
function refresh(play=false){
  const selection=$('which').value,velocity=+$('touch').value
  const key=[selection,velocity,version,track,depth].join('/')
  const id=++request
  clearTimeout(stem)
  if(loaded!==key||play)stop()
  reflect()
  if(play){
    try{ctx??=new AudioContext();ctx.resume().catch(fail)}
    catch(e){return fail(e)}
  }
  if(loaded===key&&(plot!=='spectrum'||last.image)){
    result(last.fullRms)
    if(play)sound()
    return
  }
  $('scope').setAttribute('aria-busy','true')
  $('strike').disabled=true
  $('gain').textContent='Calculating…'
  work.onmessage=({data})=>{
    if(id!==request||id!==data.request)return
    if(data.error)return fail(data.error)
    last=data.note;loaded=key;last.fullRms=data.fullRms
    result(last.fullRms)
    if(play)sound()
  }
  work.postMessage({selection,velocity,version,track,depth,request:id,spectrum:plot==='spectrum'})
}
function setup(){
  work.onerror=fail
  $('touch').oninput=()=>{
    ++request;stop()
    $('touchValue').value=$('touch').value
    clearTimeout(stem);stem=setTimeout(refresh,120)
  }
  $('touch').onchange=$('which').onchange=()=>refresh(true)
  versions.forEach((id,i)=>$(id).onclick=()=>{version=i;refresh(true)})
  for(const b of choices)b.onclick=()=>{track=b.dataset.track==='all'?-1:+b.dataset.track;refresh(true)}
  for(const b of plots)b.onclick=()=>{plot=b.dataset.plot;refresh()}
  for(const b of pedals)b.onclick=()=>{depth=+b.dataset.depth;refresh(true)}
  $('strike').onclick=()=>playing?stop():refresh(true)
  const cancel=()=>{++request;clearTimeout(stem);stop()}
  addEventListener('pagehide',cancel)
  addEventListener('pageshow',e=>{if(e.persisted)refresh()})
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){cancel();refresh()}})
  new ResizeObserver(display).observe($('scope'))
  refresh()
}
function graph(){
  const split=$('subset').value
  const mic=$('microphone').value
  const group=data.sets[split]
  const quality={fit:'baseline',near:'baselineNear',harp:'baselineHarp',stage:'baselineStage'}
  const n=group.n,baseline=group[quality[mic]],fit=group[mic]
  const active=[
    ['Tuning','cents',' cents'],['Level','levelDb',' dB'],['Brightness','brightnessOct',' oct.'],
    ['Early decay','sustainDb',' dB'],['Later decay','lateDb',' dB'],['Spectrum','spectrum','']
  ]
  const plot=$('numbers')
  plot.replaceChildren()
  let count=0
  for(const [title,key,unit] of active){
    const a=baseline[key].median,b=fit[key].median
    if(b<a)count++
    const row=document.createElement('div')
    row.className='result'
    const strong=document.createElement('strong')
    strong.textContent=title;row.append(strong)
    for(const [kind,v] of [['Before fitting',a],['Calibrated',b]]){
      const bar=document.createElement('i'),label=document.createElement('span')
      bar.style.width=(100*v/Math.max(a,b))+'%'
      label.textContent=v.toFixed(key==='spectrum'||key==='brightnessOct'?3:2)+unit
      label.setAttribute('aria-label',kind+' '+label.textContent)
      row.append(bar,label)
    }
    plot.append(row)
  }
  const trade=fit.levelDb.median>baseline.levelDb.median?' The median level error increased by '+(fit.levelDb.median-baseline.levelDb.median).toFixed(2)+' dB.':''
  $('resultText').textContent='Across these '+n+' strikes, fitting reduced '+count+' of the six median errors.'+trade+' Brightness measures the center of the spectrum. Decay compares changes in level over 0.35–1.6 s and 1.6–3.6 s. Spectrum compares the relative strength of frequency bands.'
}
$('microphone').onchange=$('subset').onchange=graph
graph()
setup()
