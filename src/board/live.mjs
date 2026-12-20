import binary from './project.wasm'
import map from './live-map.json' with {type:'json'}
import {mapProjector} from './projection.mjs'
import {PlateHistory,selectFrames,snapshot} from './history.mjs'
import {livePaint} from './live-paint.mjs'
import {field as grid} from './field.mjs'
import {pitch} from '../pitch.mjs'

const $=id=>document.getElementById(id)
const set=(id,value)=>{if($(id).textContent!==value)$(id).textContent=value}
const quiet=2e-10, floor=2e-8, slowdown=160, interval=.024
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(x,hi))
const {frequencies}=map
const module=new WebAssembly.Module(binary)

// Colour is relative across the whole board. One common, slowly falling
// reference lets an attack open out while the tail still dies away.
export function mountLive(canvas,heardTime,parts,play,makeWorker){
  const paint=livePaint(canvas),field=new Float32Array(grid.nx*grid.nz)
  const history=new PlateHistory()
  const root=$('resonance'),replay=$('replay'),envelope=$('envelope')
  let enabled=false,handle=null,changed=true,hover=null,signed=false,selected=60
  let worker,local,job,ready=false,epoch=0,budget=192,hiddenAt=null
  let releaseTimer
  let lastTime=-Infinity,lastFrame=0,lastPaint=0,ceiling=floor,peak=0
  let clip,origin=0,renderedNotes=[],clipAge=0

  function wake(){
    if(enabled&&!document.hidden&&handle===null)handle=requestAnimationFrame(draw)
  }
  function invalidate(){changed=true;wake()}
  function paintFrame(){
    // Preserve a brightness difference between a soft touch and a forte
    // attack, even after the peak follower has caught up with the decay.
    const level=signed?1:.5+.5*Math.min(1,(peak/1.1e-6)**.30)
    paint.draw(field,level/ceiling,signed,renderedNotes,hover)
    changed=false
  }
  function resize(){
    if(!enabled||document.hidden)return
    paint.resize()
    invalidate()
  }
  const observer=new ResizeObserver(resize)
  function bridgeNotes(){
    const keys=[]
    for(const [m,n] of parts){
      if(n.elapsed<n.delay||n.elapsed>n.delay+.7)continue
      keys.push([m,clamp((n.velocity||60)/90,0,1)*Math.exp(-5*(n.elapsed-n.delay))])
    }
    return keys
  }
  function display(replaying){
    signed=replaying
    epoch++;origin=performance.now()
    lastTime=-Infinity;peak=0;lastPaint=0;ceiling=signed?clip.reference:floor
    field.fill(0);renderedNotes=[];invalidate()
    root.dataset.mode=signed?'replay':'live'
    replay.setAttribute('aria-pressed',signed)
    envelope.setAttribute('aria-pressed',!signed)
    canvas.tabIndex=signed?-1:0
    canvas.setAttribute('role',signed?'img':'slider')
    canvas.setAttribute('aria-label',signed?'Slow motion of signed displacement, from down to up':
      'Live soundboard displacement envelope. Select a bridge point with the arrow keys, then press Enter to play.')
    if(signed){
      for(const k of ['min','max','now','text'])canvas.removeAttribute('aria-value'+k)
    }else{
      canvas.setAttribute('aria-valuemin',21);canvas.setAttribute('aria-valuemax',108)
      select(selected,false)
    }
    set('lowLegend',signed?'Down':'Quiet');set('highLegend',signed?'Up':'Strong')
    set('fieldStatus',signed?'1 / '+slowdown:'At rest')
    hover=null;canvas.style.cursor=''
  }
  function clearClip(){
    clip=null;clipAge=0;replay.disabled=true
    replay.title='Play a note to capture a slow replay'
  }
  function reset(){
    if(!enabled)return
    history.reset();clearClip();display(false)
  }
  envelope.onclick=()=>{if(signed)display(false)}
  replay.onclick=()=>{if(clip)display(true)}

  function observe(data,reason){
    if(!enabled||document.hidden)return
    if(!data){
      history.reset()
      if(reason==='play'&&!signed)clearClip()
      if(!signed)display(false)
      return
    }
    if(history.push(data)&&!signed)lastTime=-Infinity
    wake()
  }

  function receive({values,elapsed}){
    const request=job
    job=null
    if(!enabled||document.hidden||request?.epoch!==epoch)return
    const now=performance.now()
    const dt=lastPaint?clamp((now-lastPaint)*.001,.001,.2):.05
    lastPaint=now
    if(signed){
      field.set(values);renderedNotes=clip.notes
      set('fieldStatus',(request.offset*1000).toFixed(1)+' ms')
      root.style.setProperty('--progress',request.progress*100+'%')
    }else{
      const {window,notes}=request
      // Smooth *after* superposition. Independent smoothing of each
      // modal amplitude would erase cancellation and beating.
      const up=1-Math.exp(-dt/.016),down=1-Math.exp(-dt/.097)
      let maximum=0
      peak=0
      for(let i=0;i<field.length;i++){
        const v=values[i]
        field[i]+=(v-field[i])*(v>field[i]?up:down)
        maximum=Math.max(maximum,v)
        peak=Math.max(peak,field[i])
      }
      ceiling=Math.max(floor,peak*1.025,ceiling*Math.exp(-dt/.285))
      renderedNotes=peak>quiet?notes:[]
      set('fieldStatus',peak>quiet?'Envelope':'At rest')
      if(window.n*window.dt>=.018&&maximum>Math.max(quiet*5,.04*ceiling)){
        // Keep the last musically useful window for inspection after release.
        if(!clip||window.time-clipAge>=.045||maximum>clip.amplitude||window.time<clipAge){
          clip={...window,notes,reference:Math.max(quiet,maximum*1.9),amplitude:maximum}
          clipAge=window.time
          replay.disabled=false
          replay.title='Loop the last captured motion at 1/'+slowdown+' speed. Audio continues normally.'
        }
      }
      // Preserve the full bank even on slower machines. Bound projection
      // time by stratifying the instants inside the window when necessary.
      if(worker&&request.rows>=32){
        if(elapsed>15)budget=Math.max(32,Math.floor(request.rows*.72/16)*16)
        else if(elapsed<8&&budget<192)budget+=16
      }
    }
    paintFrame()
  }

  function project(samples,info){
    job={...info,epoch,rows:samples.length/frequencies.length}
    if(worker)worker.postMessage({samples,signed})
    else receive({values:local(samples,signed)})
  }
  function fallback(){
    worker?.terminate();worker=null;job=null
    if(!enabled||document.hidden){ready=false;return}
    local??=mapProjector(module,map)
    ready=true;budget=32
    lastTime=-Infinity
  }
  function connect(){
    // Keep a single outstanding projection and use the local fallback on
    // browsers that block workers, including restricted file origins.
    try{
      worker=makeWorker()
      worker.onmessage=({data})=>{if(data.ready)ready=true;else receive(data)}
      worker.onerror=e=>{e.preventDefault();fallback()}
      worker.postMessage({module,map})
    }catch{fallback()}
  }
  const silence=new Float32Array(field.length)
  function draw(now){
    handle=null
    if(!enabled||document.hidden)return
    if(changed)paintFrame()
    // A quiet board sleeps until a new packet or user interaction.
    if(!signed&&peak<=quiet&&(!history.size||heardTime()-history.time>=.065))return
    wake()
    if(!ready||job||now-lastFrame<(reduced.matches?80:signed?15:20))return
    if(signed){
      const duration=(clip.n-1)*clip.dt
      const offset=((now-origin)/1000/slowdown)%duration
      lastFrame=now
      project(snapshot(clip,offset/clip.dt),{offset,progress:offset/duration})
      return
    }
    const time=heardTime()
    if(history.size&&time-history.time<.065){
      if(lastTime>=Math.min(time,history.time)-.0001)return
      const window=history.window(time,interval)
      if(window&&window.time>lastTime){
        lastTime=window.time;lastFrame=now
        const samples=selectFrames(window,budget,Math.floor(100000*time))
        project(samples,{window,notes:bridgeNotes()})
      }
    }else if(peak>quiet){
      lastFrame=now
      job={epoch,window:{n:0,dt:0},notes:[]}
      receive({values:silence})
      if(peak<=quiet){field.fill(0);invalidate()}
    }
  }
  function visibility(){
    clearTimeout(releaseTimer)
    if(document.hidden){
      // Let the one outstanding job finish, but never paint its stale
      // result. An idle worker waits for requests without running a timer.
      epoch++;hiddenAt=performance.now()
      cancelAnimationFrame(handle);handle=null
      history.reset()
      // A quick tab switch should not restart the shader compiler. Let
      // an extended absence give the GPU device and both banks back.
      releaseTimer=setTimeout(()=>{
        worker?.terminate();worker=local=job=null;ready=false
      },5000)
      return
    }
    if(hiddenAt!==null){
      if(signed)origin+=performance.now()-hiddenAt
      else display(false)
      hiddenAt=null
    }
    if(!worker&&!ready)connect()
    resize()
  }
  function start(){
    if(enabled)return
    enabled=true
    clearClip();display(false)
    document.addEventListener('visibilitychange',visibility)
    observer.observe(canvas);visibility()
  }
  function stop(){
    enabled=false;epoch++;ready=false;job=null;hiddenAt=null
    clearTimeout(releaseTimer)
    worker?.terminate();worker=local=null
    document.removeEventListener('visibilitychange',visibility)
    observer.disconnect();cancelAnimationFrame(handle);handle=null
    history.reset();clearClip()
  }
  function select(midi,highlight=true){
    selected=midi
    canvas.setAttribute('aria-valuenow',midi)
    canvas.setAttribute('aria-valuetext',pitch(midi))
    hover=highlight?midi:null;invalidate()
  }
  canvas.onkeydown=e=>{
    if(signed||e.metaKey||e.ctrlKey||e.altKey)return
    const delta=({ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1,Home:-88,End:88})[e.key]
    if(delta)select(clamp(selected+delta,21,108))
    else if(e.key==='Enter'||e.key===' '){if(!e.repeat)play(selected)}
    else return
    e.preventDefault();e.stopPropagation()
  }
  canvas.onfocus=()=>{if(!signed&&canvas.matches(':focus-visible'))select(selected)}
  canvas.onpointermove=e=>{
    if(signed||e.pointerType==='touch')return
    const midi=paint.pick(e)
    if(hover===midi)return
    if(midi)select(midi)
    else{hover=null;invalidate()}
    canvas.style.cursor=midi?'pointer':''
  }
  canvas.onblur=canvas.onpointerleave=()=>{hover=null;invalidate();canvas.style.cursor=''}
  canvas.onclick=e=>{
    const midi=!signed&&paint.pick(e)
    if(midi){select(midi);play(midi)}
  }
  return {observe,start,stop,reset}
}
