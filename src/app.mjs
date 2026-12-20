import './force.css'
import './board/live.css'
import {midiInput,midiVelocity} from './audio/midi-input.mjs'
import {pitch as nameOf} from './pitch.mjs'
import {icon} from './icons.mjs'
import {impactInspector} from './impact.mjs'
import {attachCredit,performer} from './performance-credits.mjs'
import {repertoire,playlist,loadScore,mountScore} from './score/score.mjs'
import {pedalMotion,damperLift,midiSustain} from './action/pedals.mjs'
import {strike,stateAt} from './action/action.mjs'
import {forwardPress} from './action/force.mjs'
import {plan,atOrBefore,KEY,HIT,UP,PEDAL,playerGain,concertPreset as defaults} from './audio/sequence.mjs'
import * as audio from './audio/player.mjs'
import {pianoViews,actionViews,viewGroups,diagrams} from './views.mjs'

const $=id=>document.getElementById(id)
const all=s=>Array.from(document.querySelectorAll(s))
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
const clock=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')
const range=e=>e.style.setProperty('--pct',((+e.value-e.min)/(e.max-e.min)*100)+'%')
const pressed=(el,v)=>el.setAttribute('aria-pressed',String(v))
const text=(id,s)=>{if($(id).textContent!==s)$(id).textContent=s}
const setRange=(id,v)=>{$(id).value=v;range($(id))}
let stage,score,song,index=0,playing=false,at=0,tab='piano',pose='grand',board,sheet,scoreVersion=0,loadVersion=0,run=0
let popup,notice,shift=false,octave=4,midiAccess,bouncing
let slowTest=null,needsFrame=true,showLabels=true,lastAnimated=false
// No display loop while the piano is at rest. Camera input, tray motion,
// score transport and live keys all wake the same coalesced frame.
let drawQueued=false
function requestDraw(){
  if(drawQueued||document.hidden)return
  drawQueued=true
  requestAnimationFrame(draw)
}
function invalidate(){
  needsFrame=true
  requestDraw()
}
let forceCache,strikeNotice,probeReady=false
const forceMode=()=>tab==='action'&&$('driveMode').value==='force'
const pedals={64:false,66:false,67:false}
let midiDamper=0,midiConnected=false
const captured=new Set()
const aux={soft:false,sostenuto:false,captured}
let returnPose='side',preservePose=false
const inspector=impactInspector((t,impact)=>{
  if(slowTest){slowTest.stamp=slowTest.n.delay+t;slowTest.impact=impact;invalidate()}
},async()=>{
  const test=slowTest
  try{
    await audio.unlock()
    if(test&&test===slowTest){
      const {midi}=test.n
      audio.stop()
      syncPedals()
      audio.live([[0,KEY,midi,0],hitEvent(test.n,0),[1.48,UP,midi,0]])
    }
  }catch(e){fail(e)}
},()=>{
  if(tab==='action'&&pose==='contact'&&!preservePose)selectPose(returnPose)
})
const live=new Map(),held=new Map(),parts=new Map(),pointers=new Map()
let library=repertoire
function say(s,delay=3900){
  clearTimeout(notice);text('toast',s);$('toast').hidden=false
  notice=setTimeout(()=>$('toast').hidden=true,delay)
}
const fail=e=>say(e?.message||String(e),7000)
audio.onAudioError(error=>{if(playing)stop();fail(error)})
all('[data-icon]').forEach(i=>icon(i))
all('input[type=range]').forEach(input=>{range(input);input.addEventListener('input',()=>range(input))})
for(let m=21;m<109;m++)$('pitch').add(new Option(nameOf(m),m,false,m===60))
for(const b of all('[data-popup]')){
  const name=b.dataset.popup
  b.setAttribute('aria-controls',name);b.setAttribute('aria-expanded','false')
  b.onclick=e=>{
    const closing=popup===name
    dismiss()
    if(closing)return
    popup=name
    if(name==='views')buildViews()
    if(name==='pieces')buildLibrary()
    $(name).hidden=false;b.setAttribute('aria-expanded','true')
    if(name==='views'){
      positionViews()
      const current=$('views').querySelector('[aria-current=true]')
      if(e.detail===0)current?.focus({preventScroll:true})
      current?.scrollIntoView({block:'nearest'})
    }
  }
}
function dismiss(){
  if(!popup)return
  if(popup==='views'&&$('views').contains(document.activeElement))$('camera').focus({preventScroll:true})
  $(popup).hidden=true
  document.querySelector('[data-popup="'+popup+'"]').setAttribute('aria-expanded','false')
  popup=null
}
document.addEventListener('pointerdown',e=>{
  if(popup&&!e.target.closest('.popup,[data-popup]'))dismiss()
},true)
$('about').onclick=()=>{dismiss();$('info').showModal()}
all('[data-close]').forEach(b=>b.onclick=()=>{dismiss();$('info').close()})
$('info').addEventListener('click',e=>{
  const r=e.currentTarget.getBoundingClientRect()
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.currentTarget.close()
})
function choice(title,sub,selected,click){
  const b=document.createElement('button'),s=document.createElement('span')
  b.className='choice';b.setAttribute('aria-current',selected)
  if(sub){
    const t=document.createElement('b'),a=document.createElement('small')
    t.textContent=title;a.textContent=sub;s.append(t,a)
  }else s.textContent=title
  b.append(s)
  if(selected){const check=document.createElement('i');icon(check,'check');b.append(check)}
  b.onclick=()=>{dismiss();click()}
  return b
}
function buildLibrary(){
  $('pieces').replaceChildren(...library.map((item,i)=>{
    const name=performer(item.id)
    const b=choice(item.menuTitle||item.title,name?item.composer+' · '+name:item.composer,index===i,()=>choose(i,playing))
    attachCredit(b,item.id)
    return b
  }))
}
function buildViews(){
  const options=entries=>Object.entries(entries).map(([id,label])=>choice(label,null,id===pose,()=>selectPose(id)))
  if(tab==='action')return $('views').replaceChildren(...options(actionViews))
  $('views').replaceChildren(...Object.entries(viewGroups).map(([name,entries])=>{
    const list=document.createElement('section'),title=document.createElement('h3')
    title.textContent=name
    list.setAttribute('aria-label',name)
    list.append(title,...options(entries))
    return list
  }))
}
function positionViews(){
  const y=$('camera').getBoundingClientRect().top
  $('views').style.bottom=Math.max(8,innerHeight-y+9)+'px'
  $('views').style.maxHeight=Math.max(84,y-20)+'px'
}
new ResizeObserver(()=>{if(popup==='views')positionViews()}).observe($('space'))
const stops={
  full:['Full stick','Use short stick','M3 14 26 2M23 16 20 5.2','short'],
  short:['Short stick','Close lid','M3 14 29 10M23 16 22 11','closed'],
  closed:['Lid closed','Open lid on full stick','M3 13H29','full']
}
let lid='full',desk=true
function deskButton(){
  const blocked=lid==='closed'&&!$('lidControl').hidden
  const b=$('deskControl')
  b.disabled=blocked
  pressed(b,!blocked&&desk)
  b.title=blocked?'Open the lid to fit the music shelf':desk?'Remove music shelf':'Add music shelf'
}
$('deskControl').onclick=()=>{
  desk=!desk
  deskButton();stage?.setDesk(desk)
  invalidate()
}
function positionLid(stop){
  lid=stop
  const [name,next,shape]=stops[lid],b=$('lidControl')
  b.dataset.stop=lid
  b.title=next+' · Visual only'
  b.setAttribute('aria-label',(lid==='closed'?name:'Lid on '+name.toLowerCase())+'. '+next)
  $('lidOutline').setAttribute('d',shape)
  text('lidState',name)
  stage?.setLid(lid)
  deskButton()
  invalidate()
}
$('lidControl').onclick=()=>positionLid(stops[lid][3])
let swingFrame=0,coverTarget=0
function coverButton(to){
  coverTarget=to
  pressed($('fallboard'),to>50)
  $('fallboard').title=to>50?'Open fallboard':'Close fallboard'
}
function setCover(percent){
  setRange('coverPosition',percent)
  const v=+$('coverPosition').value
  $('coverPosition').setAttribute('aria-valuetext',v===0?'Open':v===100?'Closed':Math.round(v)+'% closed')
  $('uncover').setAttribute('aria-pressed',v===0)
  $('coverKeys').setAttribute('aria-pressed',v===100)
  stage?.setFallboard(v/100)
  invalidate()
}
function moveCover(to){
  cancelAnimationFrame(swingFrame)
  coverButton(to)
  const from=+$('coverPosition').value
  if(to===from||matchMedia('(prefers-reduced-motion: reduce)').matches){setCover(to);return}
  const start=performance.now(),duration=320+9*Math.abs(to-from)
  function step(now){
    const t=clamp((now-start)/duration,0,1)
    setCover(from+(to-from)*t*t*(3-2*t))
    if(t<1)swingFrame=requestAnimationFrame(step)
  }
  swingFrame=requestAnimationFrame(step)
}
$('uncover').onclick=()=>moveCover(0)
$('coverKeys').onclick=()=>moveCover(100)
$('fallboard').onclick=()=>moveCover(coverTarget>50?0:100)
$('coverPosition').onpointerdown=()=>cancelAnimationFrame(swingFrame)
$('coverPosition').oninput=e=>{cancelAnimationFrame(swingFrame);setCover(e.target.value);coverButton(+e.target.value)}
let vibrations=false,fieldView,loadingField
async function showVibrations(show){
  vibrations=show
  const b=$('vibrations'),visible=show&&tab==='piano'
  pressed(b,visible)
  b.title=visible?'Hide soundboard motion':'Show soundboard motion'
  $('resonance').hidden=!visible
  $('space').classList.toggle('withBoard',visible)
  if(!visible){
    audio.watchVibrations(null)
    fieldView?.stop()
    return
  }
  try{
    loadingField??=import('./board/live.mjs')
    const {mountLive}=await loadingField
    if(tab!=='piano'||!vibrations)return
    fieldView??=mountLive($('displacement'),audio.heardTime,parts,m=>tone(m,Math.max(1,+$('velocity').value),.95),
      ()=>new Worker('./field.js',{type:'module'}))
    fieldView.start()
    audio.watchVibrations(fieldView.observe)
  }catch(e){
    loadingField=null
    showVibrations(false)
    fail(e)
  }
}
$('vibrations').onclick=()=>showVibrations(!vibrations)
function cameraTools(){
  const bench=tab!=='board'&&diagrams.has(pose)
  const labels=bench||tab==='action'&&pose!=='contact'
  $('labels').hidden=!labels
  $('leaders').toggleAttribute('hidden',!labels)
  $('workshop').hidden=!bench
  $('lidControl').hidden=tab==='board'||!(pose==='grand'||pose==='lacquer')
  const furniture=tab==='piano'&&['grand','lacquer','keys'].includes(pose)
  $('deskControl').hidden=$('fallboard').hidden=!furniture
  $('vibrations').hidden=tab!=='piano'
  deskButton()
  const cover=tab!=='board'&&pose==='fallboard'
  $('coverControl').hidden=!cover
  if(!cover&&!furniture){
    cancelAnimationFrame(swingFrame)
    // Leave the previous pose intact for the outgoing camera dissolve.
    setRange('coverPosition',0)
    coverButton(0)
  }else if(cover)setCover($('coverPosition').value)
  $('liftControl').hidden=!bench||pose==='exploded'
  text('traceTo',pose==='exploded'?'Trace sustain':pose==='pedalpath'?pianoViews.backaction:pianoViews.pedalpath)
  $('trace').setAttribute('aria-label',$('traceTo').textContent)
  $('trace').title=$('traceTo').textContent
}
$('trace').onclick=()=>selectPose(pose==='pedalpath'?'backaction':'pedalpath')
function selectPose(key){
  if(tab==='action'&&key==='contact'&&!inspector.active){
    if(playing||live.size){$('impact').click();return}
    if(forceMode()&&!probeReady){$('impact').click();return}
    if(!inspectImpact(false))return
  }
  if(tab==='action'&&key==='contact'&&pose!=='contact')returnPose=pose
  // A saved inspection link can leave the cover over the keys partway
  // through its swing. Restore a playable view on leaving that study.
  const leavingStudy=pose==='fallboard'&&key!=='fallboard'
  pose=key;invalidate();text('shot',(tab==='action'?actionViews:pianoViews)[key]);cameraTools();stage?.preset(key)
  if(leavingStudy){cancelAnimationFrame(swingFrame);coverButton(0);setCover(0)}
}
let starting=false
function stateButton(){
  const label=playing||starting?'Pause':'Play'
  icon($('play').firstElementChild,label.toLowerCase())
  $('play').title=label+' (space)';$('play').setAttribute('aria-label',label)
  document.body.dataset.playing=String(playing)
  backgroundPlayback()
}
function elapsed(){
  const seek=$('seek'),now=clock(at),end=clock(song.duration),label=now+' of '+end
  if(+seek.max!==song.duration)seek.max=song.duration
  text('elapsed',now);text('duration',end);setRange('seek',at)
  if(seek.getAttribute('aria-valuetext')!==label)seek.setAttribute('aria-valuetext',label)
}
let loop=false,loadingPiece=false
$('loop').onclick=()=>{
  loop=!loop
  pressed($('loop'),loop)
  $('loop').title=loop?'Stop looping this piece':'Loop current piece'
  say(loop?'Looping this piece':'Loop off · Playing in order',2100)
}
function stop(tail=false,pause=false){
  if(loadingPiece&&song){loadVersion++;loadingPiece=false}
  clearStrikeNotice()
  run++;pointers.clear()
  if(playing)at=clamp(audio.position(),0,song.duration)
  starting=false;playing=false
  audio.stop(tail,pause?{song,t:at,held:manualStops()}:null)
  stateButton();inspector.clear();captured.clear()
  live.clear();held.clear();midiAccess?.clearKeys();slowTest=null;invalidate()
}
async function play(){
  if(!song)return
  clearStrikeNotice()
  const r=++run
  starting=true;stateButton();audio.loadingScore(true)
  try{
    await audio.unlock()
    if(run!==r)return
    starting=false
    if(at>=song.duration-.015)at=0
    inspector.clear();slowTest=null;live.clear();held.clear();midiAccess?.clearKeys();captured.clear()
    // Retain the lead-in for the key stroke. Skip only excess silence
    // before the first note of a featured performance on an initial Play.
    if(!at&&song.performanceID)at=Math.max(0,(song.strokes[0]?.start||0)-.10)
    playing=true;audio.go(song,at,manualStops());syncPedals();stateButton();invalidate()
  }catch(err){if(run===r){stop();fail(err)}}
}
function seek(t,drag=false){
  if(!song)return
  fieldView?.reset()
  if(playing&&loadingPiece){loadVersion++;loadingPiece=false}
  if(slowTest){stop()}
  if(playing){live.clear();held.clear();midiAccess?.clearKeys();captured.clear()}
  at=clamp(t,0,song.duration)
  if(playing){audio.go(song,at,manualStops(),false,drag);syncPedals()}
  else if(!bouncing&&!live.size)audio.cueResume(song,at,manualStops())
  if(!document.hidden){sheet?.update(at*song.tempo);elapsed()}
  invalidate()
}
function retime(){
  if(!score)return
  const scoreTime=at*(song?.tempo||1)
  song=plan(score,+$('tempo').value/100,$('continuous').checked)
  seek(scoreTime/song.tempo,true)
}
async function choose(i,resume=false,file=null,from=0){
  const ticket=++loadVersion
  loadingPiece=true
  try{
    const unlocked=resume?audio.unlock():null
    const loaded=await loadScore(file||library[i].score||library[i].id,true)
    await audio.primed
    if(unlocked)await unlocked
    if(ticket!==loadVersion)return
    loadingPiece=false
    stop()
    if(file){
      const item={title:loaded.title,composer:loaded.composer,score:file}
      library=playlist(item)
      i=library.indexOf(item)
    }
    forgetSheet()
    index=i;score=loaded;at=0
    if(popup==='pieces')buildLibrary()
    text('title',score.title);text('composer',score.composer);attachCredit($('library'),score.id)
    retime()
    if(from>0&&from<song.duration)seek(from)
    $('play').disabled=false
    if(file&&tab!=='score')show('score')
    else if(tab==='score')engrave()
    if(resume)play()
  }catch(e){
    if(ticket!==loadVersion)return
    loadingPiece=false
    if(playing&&at>=song.duration)stop(true)
    fail(e)
  }
}
let scoreDeferred=false,savedSheet,forgetTimer
function forgetSheet(){
  clearTimeout(forgetTimer)
  scoreVersion++
  sheet?.dispose()
  savedSheet?.dispose()
  sheet=savedSheet=null
  $('sheet').replaceChildren()
}
function leaveScore(){
  scoreVersion++
  if(!sheet){
    if(!savedSheet)$('sheet').replaceChildren()
    return
  }
  // Allow a quick look at the mechanism without having to re-engrave a
  // whole piece on return. Keep only this score, for at most eight seconds.
  if(!sheet.engraved||document.hidden){forgetSheet();return}
  savedSheet=sheet;sheet=null
  forgetTimer=setTimeout(forgetSheet,8000)
}
async function engrave(){
  if(!score)return
  scoreDeferred=document.hidden
  if(scoreDeferred)return
  const el=$('sheet')
  if(savedSheet){
    clearTimeout(forgetTimer)
    sheet=savedSheet;savedSheet=null
  }
  if(sheet){sheet.update(at*song.tempo);return}
  const id=++scoreVersion
  el.replaceChildren()
  try{
    const next=await mountScore(el,score,t=>seek(t/song.tempo),()=>id===scoreVersion)
    if(id!==scoreVersion){next?.dispose();return}
    sheet=next;sheet.update(at*song.tempo)
  }catch(e){if(id===scoreVersion)fail(e)}
}
async function show(view){
  if(tab==='action'&&slowTest)stop()
  dismiss();tab=view;document.body.dataset.view=view
  if(tab!=='board')ensureStage()
  if(vibrations)showVibrations(true)
  all('nav button').forEach(b=>pressed(b,b.dataset.view===view))
  const action=tab==='action'
  for(const id of ['actionTools','diagnosis'])$(id).hidden=!action
  $('sheet').hidden=tab!=='score';$('board').hidden=tab!=='board'
  if(tab==='score')engrave()
  else leaveScore()
  if(tab!=='board'){board?.dispose();board=null}
  else if(!board){
    const {mountBoard}=await import('./board/display.mjs')
    if(tab!=='board'||board)return
    board=mountBoard($('board'),m=>tone(m,63,.95),requestDraw,on=>audio.watchBoard(on,requestDraw))
  }
  pose=action?'side':tab==='score'?'keys':'grand'
  text('shot',(action?actionViews:pianoViews)[pose])
  cameraTools();stage?.select(tab,pose)
  if(tab!=='action')stage?.setFallboard(+$('coverPosition').value/100)
  invalidate()
}
$('play').onclick=()=>{
  dismiss()
  if(!playing&&!starting){play();return}
  stop(false,playing&&!bouncing&&!document.body.dataset.seeking)
}
for(const [id,step] of [['next',1],['previous',-1]])$(id).onclick=()=>choose((index+step+library.length)%library.length,playing)
$('seek').oninput=e=>seek(+e.target.value,true)
$('import').onclick=()=>$('file').click()
$('file').onchange=e=>{const f=e.target.files[0];if(f)choose(-1,false,f);e.target.value=''}
window.ondragover=e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();$('drop').hidden=false}}
window.ondragleave=e=>{if(!e.relatedTarget)$('drop').hidden=true}
window.ondrop=e=>{e.preventDefault();$('drop').hidden=true;const f=e.dataTransfer?.files[0];if(f)choose(-1,false,f)}
all('nav button').forEach(b=>b.onclick=()=>show(b.dataset.view))
$('brand').onclick=()=>show('piano')
$('reset').onclick=()=>stage?.preset(pose,false)
$('labels').onclick=()=>{showLabels=!showLabels;pressed($('labels'),showLabels);stage?.labels(showLabels)}
$('expand').onclick=async()=>{
  try{
    if(document.fullscreenElement)await document.exitFullscreen()
    else if(document.fullscreenEnabled)await document.documentElement.requestFullscreen()
    else{
      document.body.classList.toggle('focus')
      icon($('expand').firstElementChild,document.body.classList.contains('focus')?'exit':'expand')
    }
  }catch(err){fail(err)}
}
document.addEventListener('fullscreenchange',()=>icon($('expand').firstElementChild,document.fullscreenElement?'exit':'expand'))
function liveEvent(m,v,from=0){
  const p=strike(m,v,from)
  return {midi:m,velocity:v,from:p.initialKey,delay:p.delay,pickup:p.pickup,speed:p.speed,start:audio.now(),end:Infinity}
}
// A controller and a virtual key can hold the same pitch independently.
function liveId(m,controller){return controller?m+128:m}
function pressLive(m,v,duration,source='keys'){
  if(m<21||m>108)return
  if(slowTest)stop()
  const atImpact=source!=='keys',id=liveId(m,atImpact)
  const old=live.get(id)
  if(old&&old.source!==source)releaseLive(m,atImpact)
  const previous=old&&sample(old,audio.now(),false)
  const n=liveEvent(m,v,previous?.ready?previous.key:0)
  // A controller has already measured the key travel by the time it
  // sends Note On. Start at impact so differently voiced chords stay
  // together. A touch on the virtual key starts at the top of its travel.
  if(atImpact)n.start-=n.delay
  const wait=atImpact?0:n.delay
  const list=[[atImpact?0:n.pickup,KEY,m,0]]
  if(v>0)list.push([wait,HIT,m,n.speed])
  if(duration!==undefined){
    n.end=n.start+n.delay+duration;list.push([wait+duration,UP,m,0])
  }
  n.source=source
  slowTest=null;live.set(id,n);audio.live(list,source);invalidate()
}
function releaseLive(m,controller=false){
  const n=live.get(liveId(m,controller))
  if(!n||Number.isFinite(n.end))return
  n.end=Math.max(audio.now(),n.start+n.delay+.008)
  audio.live([[Math.max(0,n.end-audio.now()),UP,m,0]],n.source)
  invalidate()
}
async function tone(m,v=64,duration=.65){
  try{await audio.unlock();pressLive(m,v,duration)}catch(e){fail(e)}
}
function manualStops(){return {64:shift?1:+pedals[64],66:+pedals[66],67:+pedals[67]}}
function syncPedals(){
  const events=[]
  for(const n of [64,66,67])if(pedals[n]||n===64&&shift)events.push([0,PEDAL,n,n===64&&shift?1:+pedals[n]])
  if(events.length)audio.live(events)
}
function sample(n,t,pedal){
  const elapsed=t-n.start
  if(n.forward){
    const frame=n.forward.at(elapsed)
    return {...frame,midi:n.midi,forward:n.forward,soft:n.soft,delay:n.delay,speed:n.speed,elapsed}
  }
  return {...stateAt(n.midi,n.velocity,elapsed,n.end-n.start,pedal,n.from),midi:n.midi,velocity:n.velocity,delay:n.delay,speed:n.speed,elapsed}
}
function touched(e){
  const id=e.code
  if(e.metaKey||e.ctrlKey||e.altKey||e.repeat||$('info').open||e.target.matches('select,input:not([type=range]),textarea'))return
  if(id==='Escape'){if(!popup)inspector.clear();dismiss();document.body.classList.remove('focus');return}
  if(id==='Space'&&(!e.target.closest('button')||!e.target.matches(':focus-visible')||e.target.id==='play')){
    e.preventDefault();$('play').click();return
  }
  if(id==='KeyZ'||id==='KeyX'){octave=clamp(octave+(id==='KeyX'?1:-1),1,7);say('Keys from C'+octave,1400);return}
  if(id.startsWith('Shift')){
    shift=true
    if(slowTest?.manual&&slowTest.n.forward&&+pedals[64]<1)idleSingle()
    audio.unlock().then(()=>{if(shift)audio.live([[0,PEDAL,64,1]])}).catch(fail);invalidate();return
  }
  const pos=['KeyA','KeyW','KeyS','KeyE','KeyD','KeyF','KeyT','KeyG','KeyY','KeyH','KeyU','KeyJ','KeyK','KeyO','KeyL','KeyP','Semicolon'].indexOf(id)
  if(pos<0)return
  e.preventDefault()
  const m=12*(octave+1)+pos
  if(m>108)return
  held.set(id,m)
  audio.unlock().then(()=>{if(held.has(id))pressLive(m,+$('velocity').value);else pressLive(m,+$('velocity').value,.075)}).catch(fail)
}
function onRelease(e){
  const id=e.code
  if(id.startsWith('Shift')&&shift){
    shift=false
    if(slowTest?.manual&&slowTest.n.forward&&+pedals[64]<1)idleSingle()
    audio.live([[0,PEDAL,64,+(pedals[64])]]);invalidate()
  }
  if(held.has(id)){releaseLive(held.get(id));held.delete(id)}
}
window.addEventListener('keydown',touched)
window.addEventListener('keyup',onRelease)
window.addEventListener('blur',()=>{onRelease({code:'Shift'});for(const code of held.keys())onRelease({code})})
function dynamic(){
  const v=+$('velocity').value
  text('dynamic',v?['ppp','pp','p','mp','mf','f','ff','fff'][Math.floor(v/16)]:'silent')
  $('velocity').setAttribute('aria-valuetext',$('dynamic').textContent+', '+v)
}
// Reuse the complete press and the isolated acoustic trace as a pair. Scrubbing,
// replay, camera switches and idle renders do not run either solver again.
function forceStroke(){
  const midi=+$('pitch').value,newtons=+$('peakForce').value,rise=+$('rise').value/1000
  const pedal=damperLift(shift||pedals[64]),soft=pedals[67]
  const key=[midi,newtons,rise,pedal,soft,probeReady,$('voice').value,$('stopType').value].join('/')
  if(forceCache?.key!==key){
    let trace=null
    const forward=forwardPress(midi,newtons,audio.courseInfo(midi).mass,speed=>{
      trace=audio.contactSpeed(midi,speed,soft,true)
      return trace
    },{rise,pedal})
    if(forward.outcome==='fall-short')forward.shortMm=(1-forward.at(forward.apex).hammer)*47.625
    const {delay,pickup,bottom,speed,release:end,length}=forward
    const n={midi,forward,soft,delay,pickup,bottom,speed,start:0,end}
    forceCache={key,n,trace,length}
  }
  return forceCache
}
audio.primed.then(()=>{
  probeReady=true
  if(slowTest?.n.forward&&!slowTest.trace&&slowTest.n.forward.hit)idleSingle()
  invalidate()
}).catch(fail)
function hitEvent(n,time){
  const event=[time,HIT,n.midi,n.speed]
  if(n.forward)event.push(n.bottom===null?-1:n.bottom-n.delay,
    n.forward.caught===null?-1:n.forward.caught-n.delay,n.forward.checkSpeed)
  return event
}
function single(){
  if(forceMode())return {...forceStroke(),rate:+$('slow').value,started:0,stamp:0,manual:true}
  const n=liveEvent(+$('pitch').value,+$('velocity').value)
  n.start=0;n.end=n.delay+.061
  return {n,length:n.end+.115,rate:+$('slow').value,started:0,stamp:0,manual:true}
}
function strikeTip(message){
  say(message)
  strikeNotice=notice
}
function clearStrikeNotice(){
  if(strikeNotice&&strikeNotice===notice){
    clearTimeout(notice)
    $('toast').hidden=true
    strikeNotice=null
  }
}
function noStrike(p){
  if(p.outcome==='fall-short'){
    return 'The hammer falls '+p.shortMm.toFixed(2)+' mm short. Increase the finger force to reach the strings.'
  }
  return p.maxKey?'The key stalls before let-off. Increase the finger force.':
    'The key stays at rest. Try more than '+p.threshold.toFixed(2)+' N.'
}
function inspectImpact(closeUp=true){
  if(!forceMode()&&!+$('velocity').value){
    inspector.clear();strikeTip('A silent stroke stops short of the strings. Raise Touch to see a force trace.');return false
  }
  const s=single(),{midi,velocity,forward}=s.n
  if(forward&&!forward.hit){
    stop()
    slowTest=s
    s.stamp=forward.apex??forward.release
    strikeTip(noStrike(forward))
    return false
  }
  preservePose=true;stop();preservePose=false
  slowTest=s
  if(s.trace?.size<2){
    inspector.clear()
    s.stamp=forward?.apex??s.n.delay
    strikeTip('Too little contact to plot. Increase the finger force.')
    return false
  }
  inspector.inspect(midi,velocity,pedals[67],s.trace)
  if(!inspector.active)return false
  if(closeUp&&pose!=='contact')selectPose('contact')
  return true
}
$('impact').onclick=async()=>{
  if(inspector.active)return inspector.clear()
  if(playing||live.size){
    if(Number.isFinite(lastSelected?.velocity)&&lastSelected.phase!=='Rest'){
      $('pitch').value=lastSelected.midi
      $('driveMode').value='touch';driveControls()
      setRange('velocity',lastSelected.velocity);dynamic()
    }
    stop()
  }
  try{await audio.primed;inspectImpact()}catch(e){fail(e)}
}
function idleSingle(){
  clearStrikeNotice()
  if(inspector.active&&(forceMode()||+$('velocity').value>0)){
    if(!forceMode()||forceStroke().n.forward.hit)return inspectImpact(false)
    inspector.clear()
  }
  if(slowTest&&!slowTest.manual||live.size||inspector.active)stop()
  slowTest=single();setRange('travel',0);invalidate()
}
async function playSingle(){
  stop()
  const ticket=run
  try{
    await audio.unlock()
    if(run!==ticket||tab!=='action')return
    const s=slowTest=single()
    if(s.n.velocity)s.trace=audio.contact(s.n.midi,s.n.velocity,pedals[67],true)
    s.started=audio.now();s.manual=false
    const {n,rate}=s
    if(n.forward&&!n.forward.hit){
      if(!n.forward.maxKey)strikeTip(noStrike(n.forward))
    }else{
      const events=[]
      if(n.pickup!==null&&(!n.forward||n.pickup<n.delay))events.push([n.pickup*rate,KEY,n.midi,0])
      if(n.forward?.hit||n.velocity)events.push(hitEvent(n,n.delay*rate))
      events.push([n.end*rate,UP,n.midi,0])
      syncPedals();audio.live(events)
    }
    invalidate()
  }catch(e){fail(e)}
}
function driveControls(){
  const force=$('driveMode').value==='force'
  $('actionTools').dataset.drive=force?'force':'touch'
  for(const id of ['velocity','dynamic'])$(id).hidden=force
  for(const id of ['peakForce','forceValue','riseControl'])$(id).hidden=!force
  $('peakForce').setAttribute('aria-valuetext',Number($('peakForce').value).toFixed(2)+' newtons')
  const rise=$('rise').value+' ms'
  text('riseValue',rise);$('rise').setAttribute('aria-valuetext',rise)
}
$('driveMode').onchange=()=>{
  driveControls()
  if(playing)stop()
  idleSingle()
}
$('peakForce').oninput=()=>{
  $('newtons').value=Number($('peakForce').value).toFixed(2)
  driveControls();if(!playing)idleSingle()
}
$('newtons').onfocus=e=>e.target.select()
$('newtons').oninput=e=>{
  if(!e.target.validity.valid||e.target.value==='')return
  setRange('peakForce',e.target.value)
  driveControls();if(!playing)idleSingle()
}
$('newtons').onchange=e=>{
  if(e.target.value!=='')setRange('peakForce',e.target.value)
  $('peakForce').oninput()
}
$('newtons').onkeydown=e=>{if(e.key==='Enter')e.target.blur()}
$('rise').oninput=()=>{driveControls();if(!playing)idleSingle()}
$('velocity').oninput=()=>{dynamic();if(!playing)idleSingle()}
$('pitch').onchange=()=>{if(playing)stop();idleSingle()}
$('strike').onclick=playSingle
$('travel').oninput=()=>{
  inspector.clear()
  const val=+$('travel').value
  if(playing||!slowTest?.manual){stop();slowTest=single()}
  slowTest.stamp=slowTest.length*val/1000;slowTest.impact=null;invalidate()
}
function actionReadout(s){
  const p=s.forward
  let phase=s.phase
  const info=[(s.key*10.16).toFixed(1)+' mm dip']
  const speed=s.speed.toFixed(2)+' m/s impact'
  if(p){
    info.push(s.force.toFixed(2)+' N finger')
    if(p.hit){
      info.push(speed)
      if(inspector.active&&slowTest?.trace)info.push(slowTest.trace.force.toFixed(1)+' N contact peak')
      else info.push((p.delay*1000).toFixed(1)+' ms to wire')
    }else if(p.outcome==='fall-short'){
      if(phase==='Drop'||phase==='Rest')phase='Falls short'
      info.push(p.shortMm.toFixed(2)+' mm short')
    }else{
      if(phase==='Stall'||phase==='Rest')phase=p.maxKey?'Key stalls':'Below threshold'
      info.push(p.maxKey?'Stops at '+(p.maxKey*10.16).toFixed(1)+' mm':'Starts above '+p.threshold.toFixed(2)+' N')
    }
  }else{
    const contact=audio.contact(s.midi,s.velocity,aux.soft)
    info.push(speed)
    if(contact)info.push((contact.contact*1000).toFixed(2)+' ms contact',contact.force.toFixed(1)+' N peak')
  }
  text('currentNote',nameOf(s.midi));text('phase',phase)
  const data=info.join('|')
  if($('mechanics').dataset.values!==data){
    $('mechanics').dataset.values=data
    $('mechanics').replaceChildren(...info.map(v=>{const el=document.createElement('span');el.textContent=v;return el}))
  }
  const t=Math.max(0,s.elapsed)
  setRange('travel',Math.min(1000,1000*t/(slowTest?.length||s.delay+.176)))
  text('ms',(1000*t).toFixed(inspector.active?2:0)+' ms')
}
let priorVoice=0
let roomType=defaults.hall,reflections=Math.round(defaults.mix*100)
function chooseRoom(){
  const dry=$('venue').value==='dry'
  if(!dry)roomType=+$('venue').value
  setRange('room',dry?0:reflections)
  settings()
}
function settings(){
  const voice=+$('voice').value
  $('midiTouch').parentElement.hidden=!midiConnected
  const label=voice===0?'Lune Physical':(voice>0?'Brighter ':'Softer ')+Math.abs(voice)+'%'
  text('voiceValue',label)
  $('voice').setAttribute('aria-valuetext',label)
  for(const k of ['room','actionNoise','tempo'])text(k+'Value',$(k).value+'%')
  setRange('mobileVolume',$('volume').value);text('mobileVolumeValue',$('volume').value+'%')
  const concert=$('stopType').value==='concert'
  audio.adjust({hall:roomType,concert,voice:voice/100,gain:playerGain(+$('volume').value),mix:+$('room').value/100,mechanical:+$('actionNoise').value/100})
  if(voice!==priorVoice||concert!==aux.concert){
    aux.concert=concert
    priorVoice=voice
    if(tab==='action'&&!playing&&(inspector.active||slowTest?.manual))idleSingle()
    invalidate()
  }
  icon($('mute').firstElementChild,+$('volume').value?'volume':'muted')
  $('mute').setAttribute('aria-label',+$('volume').value?'Mute':'Unmute')
}
for(const k of ['voice','actionNoise','tempo','volume'])$(k).oninput=settings
$('mobileVolume').oninput=e=>{setRange('volume',e.target.value);settings()}
$('stopType').onchange=settings
$('venue').onchange=chooseRoom
$('room').oninput=()=>{
  const level=+$('room').value
  if(level)reflections=level
  $('venue').value=level?String(roomType):'dry'
  settings()
}
$('tempo').onchange=retime
$('glint').onchange=e=>stage?.setLights(e.target.checked)
let previous=76
$('mute').onclick=()=>{const v=+$('volume').value;if(v)previous=v;setRange('volume',v?0:previous);settings()}
const pedalButtons={64:'sustain',66:'hold',67:'soft'}
let sustainFloor=Math.round(defaults.sustain*100)
function sustainDepth(){
  const lock=+$('sustainDepth').value
  if(lock<100)sustainFloor=lock
  setRange('benchDepth',lock)
  pressed($('applyPedal'),lock===100)
  const amount=Math.max(lock/100,+midiSustain(midiDamper,$('continuous').checked))
  text('depthValue',amount>lock/100?'MIDI '+Math.round(amount*100)+'%':lock+'%')
  manualPedal(64,amount)
}
$('sustainDepth').oninput=()=>{
  audio.unlock().catch(fail)
  sustainDepth()
}
$('benchDepth').oninput=()=>{
  setRange('sustainDepth',$('benchDepth').value)
  $('sustainDepth').oninput()
}
$('applyPedal').onclick=()=>$('sustain').click()
$('continuous').onchange=()=>{
  sustainDepth()
  if(score?.continuousPedals)retime()
}
function manualPedal(code,down){
  if(+code===66){
    if(!down)captured.clear()
    else if(!pedals[66])for(const [m,s] of parts)if(m<=91&&s.key>=.39)captured.add(m)
  }
  pedals[code]=down;pressed($(pedalButtons[code]),+code===64?down===1:!!down);invalidate()
  audio.live([[0,PEDAL,+code,+code===64&&shift?1:+down]])
  if((+code===67||+code===64)&&slowTest?.n.forward)idleSingle()
  else if(+code===67&&inspector.active)inspectImpact(false)
}
for(const [code,id] of Object.entries(pedalButtons)){
  $(id).onclick=()=>{
    audio.unlock().catch(fail)
    if(+code===64){
      setRange('sustainDepth',+$('sustainDepth').value===100?sustainFloor:100)
      sustainDepth()
    }else manualPedal(code,!pedals[code])
  }
}
function resetPedals(resetDepth=true){
  midiDamper=0;midiAccess?.clearPedals()
  if(resetDepth)setRange('sustainDepth',0)
  sustainDepth()
  for(const code of [66,67])manualPedal(code,false)
}
$('panic').onclick=()=>{
  stop();shift=false
  resetPedals()
  dismiss()
}
$('defaults').onclick=()=>{
  for(const [id,v] of Object.entries({volume:76,tempo:100,room:Math.round(defaults.mix*100),actionNoise:Math.round(defaults.mechanical*100),voice:Math.round(defaults.voice*100)}))setRange(id,v)
  roomType=defaults.hall;reflections=Math.round(defaults.mix*100)
  $('venue').value=String(roomType)
  $('stopType').value='factory'
  $('glint').checked=true;stage?.setLights(true)
  $('continuous').checked=false
  $('midiTouch').value='balanced'
  setRange('sustainDepth',Math.round(defaults.sustain*100))
  resetPedals(false)
  settings();retime()
}
function midiSource(){
  return $('midiTouch').value==='original'?'original':'midi'
}
function updateMidiInputs(n){
  midiConnected=!!n
  audio.keepInput(midiConnected)
  $('midiTouch').parentElement.hidden=!n
}
$('midi').onclick=async()=>{
  const button=$('midi')
  button.disabled=true
  try{
    await audio.unlock()
    if(!navigator.requestMIDIAccess)throw Error('For a MIDI keyboard, open the site in a browser with Web MIDI support.')
    if(midiAccess){
      midiAccess.disconnect();midiAccess=null;updateMidiInputs(0)
      button.lastChild.nodeValue='MIDI input';say('MIDI input disconnected');return
    }
    const access=await navigator.requestMIDIAccess({sysex:false})
    midiAccess=midiInput(access,{
      press(key,v){
        v=midiVelocity(v,$('midiTouch').value)
        pressLive(key,v,undefined,midiSource())
      },
      release:key=>releaseLive(key,true),
      pedal(key,v){
        if(key===64){midiDamper=v;sustainDepth()}
        else manualPedal(key,v>=64)
      },
      connected(n){
        say(n?n+' MIDI input'+(n===1?'':'s')+' connected':'Listening for a MIDI keyboard')
        updateMidiInputs(n)
      }
    })
    button.lastChild.nodeValue='Disconnect'
  }catch(e){fail(e)}
  finally{button.disabled=false}
}
for(const id of ['save','flac'])$(id).onclick=async()=>{
  if(bouncing){bouncing.abort();return}
  if(!score)return
  const title=score.title.replace(/[^\p{L}\p{N}. _-]+/gu,'').slice(0,96)
  const flac=id==='flac',format=flac?'FLAC':'WAV'
  const button=$(id),other=$(flac?'save':'flac')
  const label=flac?button.querySelector('span'):button.lastChild
  const hint=button.title
  function update(message){
    label.textContent=message
    button.title=message
    button.setAttribute('aria-label',message)
  }
  bouncing=new AbortController()
  const {signal}=bouncing
  other.disabled=true
  button.classList.add('busy')
  if(flac)icon(button.firstElementChild,'close')
  try{
    const progress=p=>update('Cancel '+Math.round(p*100)+'%')
    progress(0)
    const blob=await audio.bounce(song,progress,signal,pedals,flac)
    signal.throwIfAborted()
    const a=document.createElement('a');a.href=URL.createObjectURL(blob)
    a.download=title+' - Open Grand.'+format.toLowerCase();a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);say('Stereo '+format+' ready')
  }catch(e){if(e.name!=='AbortError')fail(e)}
  finally{
    bouncing=null;other.disabled=false
    update(flac?'Export Audio':'Export '+format);button.title=hint
    button.classList.remove('busy')
    if(flac)icon(button.firstElementChild,'export')
  }
}
function scorePedal(cc){
  if(!playing)return
  const track=song.tracks[cc]
  return track[atOrBefore(track,at)]
}
const currentPedal=()=>scorePedal(64)?.down||false
const moveTray=pedalMotion()
let lastFrame=0,frameMs=1000/60
const betweenPieces=3 // seconds of natural decay before automatic advance
function updatePlayback(){
  if(!playing)return
  // Hold the playhead at the last release while the audio clock keeps running.
  // Seeking or changing pieces immediately replaces that clock.
  const time=audio.position()
  at=clamp(time,0,song.duration)
  if(at>=song.duration&&!loadingPiece){
    if(loop){seek(0);return}
    if(index+1===library.length){stop(true);at=song.duration}
    else if(time>=song.duration+betweenPieces)choose(index+1,true)
  }
  if(!document.hidden){sheet?.update(at*song.tempo);elapsed()}
}
// Background tabs may suspend animation frames while audio keeps running.
let background,releaseTimer
function backgroundPlayback(){
  clearInterval(background)
  if(document.hidden&&playing)background=setInterval(updatePlayback,250)
}
document.addEventListener('visibilitychange',()=>{
  audio.showVisuals(!document.hidden)
  backgroundPlayback()
  clearTimeout(releaseTimer)
  if(document.hidden){
    if(savedSheet)forgetSheet()
    // Avoid reallocating large surfaces on a momentary tab switch.
    releaseTimer=setTimeout(()=>stage?.releaseCaches(),5000)
  }else{
    if(tab!=='board')ensureStage()
    if(tab==='score'&&scoreDeferred)engrave()
    if(song){sheet?.update(at*song.tempo);elapsed()}
    invalidate()
  }
})
function draw(t){
  drawQueued=false
  if(document.hidden)return
  // Predict one display refresh, never accumulate animation time. A
  // dropped frame simply takes the pose at the new audio timestamp.
  const interval=t-lastFrame
  if(interval>1&&interval<36)frameMs+=.15*(interval-frameMs)
  aux.fastDisplay=frameMs<14
  lastFrame=t
  updatePlayback()
  const time=audio.now()
  const hold=scorePedal(66)
  aux.sostenuto=pedals[66]||!!hold?.down;aux.soft=pedals[67]||!!scorePedal(67)?.down
  aux.captured=pedals[66]||!hold?.down?captured:hold.captured
  const travel=moveTray(time,Math.max(+shift,+pedals[64],+currentPedal()))
  aux.depth=travel.height
  const pedal=damperLift(travel.height)
  if(!$('liftControl').hidden)text('liftValue','Lift '+(5*pedal).toFixed(2)+' mm')
  const animate=playing||live.size>0||slowTest&&!slowTest.manual||travel.moving
  if(!animate&&!lastAnimated&&!needsFrame&&tab!=='board'){
    stage?.update(parts,pedal,time,lastSelected,false,aux)
    if(stage?.pending())requestDraw()
    return
  }
  // Sample at the browser's refresh cadence, including live MIDI and
  // fixed-camera playback. Never step through missed frames to catch up.
  parts.clear()
  let selected
  if(song&&!slowTest&&(playing||at>0&&at<song.duration&&!live.size)){
    const poseTime=playing?audio.motionTime(Math.min(frameMs,22)/1000):at
    const strokes=song.strokes,end=atOrBefore(strokes,poseTime,'start')
    for(let i=end;i>=0;i--){
      const n=strokes[i]
      if(poseTime-n.latestEnd>3.1)break
      if(parts.has(n.midi))continue
      if(poseTime>n.end+.14&&poseTime-n.time>3)continue
      const s=sample(n,poseTime,aux.captured.has(n.midi)?1:pedal)
      parts.set(n.midi,s)
      if(!selected||s.elapsed-selected.elapsed<.026&&s.velocity>selected.velocity)selected=s
    }
  }
  for(const [id,n] of live){
    if(time>n.end+(pedal?3:.17)){live.delete(id);continue}
    const m=n.midi
    selected=sample(n,time,aux.captured.has(m)?1:pedal);parts.set(m,selected)
  }
  if(slowTest){
    const s=slowTest
    if(!s.manual)s.stamp=Math.min(s.length,(time-s.started)/s.rate)
    selected=sample(s.n,s.stamp,pedal)
    if(s.impact){selected.impact=s.impact;selected.phase=s.impact.feltMm>0?'Contact':'Separation'}
    else if(selected.phase==='Contact'){
      if(!s.n.forward)s.trace??=audio.contact(s.n.midi,s.n.velocity,pedals[67],true)
      if(s.trace)selected.impact=s.trace.shapeAt((s.stamp-s.n.delay)*s.trace.rate)
    }
    parts.set(selected.midi,selected)
    if(s.stamp>=s.length)s.manual=true
  }
  selected??=sample(single().n,0,pedal)
  if(!slowTest&&!live.size&&selected.elapsed===0)selected.phase='Rest'
  if(tab==='action'){
    actionReadout(selected)
    $('labels').hidden=pose==='contact'
  }
  lastSelected=selected
  if(tab==='board')board?.update(parts,pedal,time,audio.boardEnergy())
  else stage?.update(parts,pedal,time,selected,!!animate||!!lastAnimated||needsFrame,aux)
  if(lastAnimated&&!animate)stage?.refresh()
  needsFrame=false;lastAnimated=animate
  if(animate||stage?.pending())requestDraw()
}
let lastSelected=sample(single().n,0,false)
let stageStarted=false
const request=new URLSearchParams(location.search)
if(request.get('room')==='dry')$('venue').value='dry'
if(request.get('action')==='0')setRange('actionNoise',0)
setRange('sustainDepth',Math.round(defaults.sustain*100))
sustainDepth();chooseRoom();driveControls();dynamic();stateButton()
desk=request.get('desk')!=='0'
positionLid(Object.hasOwn(stops,request.get('lid'))?request.get('lid'):'full')
if(lid!=='full'||!desk)$('poster').hidden=true
const chosen=repertoire.findIndex(r=>r.id===request.get('piece'))
choose(Math.max(0,chosen),false,null,Number(request.get('t')))
if(['board','score','action'].includes(request.get('view')))show(request.get('view'))
else if(request.has('camera')&&Object.hasOwn(pianoViews,request.get('camera'))){
  // Start directly at the requested part. A grand-view poster would cut
  // to a different projection the moment the first live frame arrived.
  const initial=request.get('camera')
  if(initial!=='grand')$('poster').hidden=true
  selectPose(initial)
}
if(tab==='piano'&&(!$('fallboard').hidden||pose==='fallboard')&&request.has('cover')){
  const amount=clamp(Number(request.get('cover'))||0,0,100)
  setCover(amount);coverButton(amount)
  if(amount)$('poster').hidden=true
}
if(request.get('vibrations')==='1')showVibrations(true)
function gesture(midi,down,force){
  if(!down){
    pointers.delete(midi)
    releaseLive(midi);return
  }
  if(slowTest)stop()
  const id=Symbol(),v=force||Math.max(1,+$('velocity').value)
  const ticket=run
  pointers.set(midi,id)
  audio.unlock().then(()=>{
    if(ticket!==run)return
    if(pointers.get(midi)===id)pressLive(midi,v)
    else if(!pointers.has(midi))pressLive(midi,v,.075)
  }).catch(fail)
}
// A direct Soundboard link works without a WebGL context or the 3D meshes.
function ensureStage(){
  if(stageStarted||tab==='board'||document.hidden)return
  stageStarted=true
  import('./stage.mjs').then(async({makeStage})=>{
    // A tab switch can land while the stage code is in flight. Don't
    // start a large assembly for a view the user has already left.
    if(tab==='board'||document.hidden){stageStarted=false;return}
    const s=await makeStage(m=>m? tone(m,Math.max(1,+$('velocity').value)):playSingle(),fail,gesture,
      code=>$(pedalButtons[code]).click(),requestDraw,tab)
    stage=s;stage.select(tab,pose);stage.setLights($('glint').checked);stage.labels(showLabels);invalidate()
    stage.setLid(lid,false)
    stage.setDesk(desk,false)
    if(tab==='piano')setCover($('coverPosition').value)
  }).catch(e=>{
    console.error(e);say('3D graphics are unavailable. You can still listen and follow the score.',8000)
    document.body.dataset.scene='fallback'
  })
}
ensureStage()
requestDraw()
