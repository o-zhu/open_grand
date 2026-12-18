// Run after npm run build. Simulate MIDI at the Web MIDI boundary, never
// request permission for a real keyboard or send data to computer MIDI ports.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {once} from 'node:events'
import {readFileSync} from 'node:fs'
import {writeMidi} from 'midi-file'
import {server} from '../tools/serve.mjs'
const layers=JSON.parse(readFileSync('assets/lune/layers.json'))
function originalGain(m,v){
  const dist=k=>Math.abs(k.velocity-v)
  const k=layers.map(l=>l[m-21]).reduce((a,b)=>dist(a)<=dist(b)?a:b)
  return Math.fround(k.gain*10**(k.levels[v-1]/20))
}
const site=server().listen(0,'127.0.0.1')
await once(site,'listening')
const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']})
try{
  const p=await browser.newPage({viewport:{width:1440,height:900}})
  p.setDefaultTimeout(15000)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  const url='http://127.0.0.1:'+site.address().port+'/'
  let ready,loading=false
  const gate=new Promise(resolve=>{ready=resolve})
  await p.route('**/keys-*.mp3**',async r=>{loading=true;await gate;await r.continue()})
  const compat=process.argv.includes('--compat')
  if(compat)await p.addInitScript(()=>{window.AudioWorkletNode=undefined})
  await p.addInitScript(()=>{
    const inputs=new Map(['a','b'].map(id=>[id,{id}]))
    const access={inputs}
    navigator.requestMIDIAccess=async()=>access
    window.send=([port,...bytes])=>inputs.get(port).onmidimessage({data:new Uint8Array(bytes)})
    window.detach=id=>{inputs.delete(id);access.onstatechange()}
    // Tap the final signal (muted at the browser, downstream of this meter).
    const edges=new WeakMap()
    function reaches(node,type){
      return node instanceof type||edges.get(node)?.some(n=>reaches(n,type))||false
    }
    const connect=AudioNode.prototype.connect
    AudioNode.prototype.connect=function(dest,...rest){
      if(!edges.has(this))edges.set(this,[])
      edges.get(this).push(dest)
      if(dest instanceof AudioDestinationNode){
        const meter=window.meter??=this.context.createAnalyser()
        meter.fftSize=4096
        connect.call(this,meter)
      }
      return connect.call(this,dest,...rest)
    }
    window.level=()=>{
      const x=new Float32Array(meter.fftSize)
      meter.getFloatTimeDomainData(x)
      return Math.sqrt(x.reduce((s,v)=>s+v*v,0)/x.length)
    }
    const start=AudioBufferSourceNode.prototype.start
    window.attacks=[]
    AudioBufferSourceNode.prototype.start=function(...args){
      window.attacks.push({delay:args[0]-this.context.currentTime,offset:args[1],gain:edges.get(this)[0].gain.value,
        guard:reaches(this,window.AudioWorkletNode||WaveShaperNode),echo:reaches(this,DelayNode)})
      return start.apply(this,args)
    }
  })
  await p.goto(url+'?camera=keys')
  const click=id=>p.click('#'+id)
  const send=(...bytes)=>p.evaluate(m=>window.send(m),bytes)
  const sound=async()=>{
    await p.waitForFunction(()=>level()>.001)
    await p.waitForTimeout(300)
    assert(await p.evaluate(()=>level()>.0008),'held tone ended early')
  }
  const quiet=()=>p.waitForFunction(()=>level()<.0003)
  await click('sound')
  assert(await p.isHidden('#midiTouch'))
  await click('midi')
  await p.waitForFunction(()=>document.getElementById('midi').textContent.includes('Disconnect'))
  assert(await p.isVisible('#midiTouch'))
  assert.equal(await p.getAttribute('body','data-audio'),compat?'compatibility':'worklet')
  await send('a',144,60,88)
  await sound()
  assert(loading)
  ready()
  await send('a',128,60,32)
  await quiet()
  // Wait for a real sampled attack, including on slow test machines.
  for(let i=0;i<15;i++){
    await send('a',144,64,85)
    await sound()
    if(await p.evaluate(()=>window.attacks.length))break
    await send('a',144,64,0)
    await quiet()
  }
  assert.equal(await p.evaluate(()=>window.attacks.length),1,'cold gesture must never replay')
  await send('b',128,64,0)
  await send('a',177,123,0)
  await send('a',145,64,80)
  await send('a',144,64,0)
  await send('a',254)
  await sound()
  await send('a',177,64,127)
  await send('a',129,64,64)
  await send('b',176,64,0)
  await sound()
  await send('a',177,64,0)
  await quiet()
  await send('b',144,52,84)
  await send('a',144,60,76)
  await p.evaluate(()=>detach('a'))
  await sound()
  await send('b',176,123,0)
  await quiet()
  // Only controller notes use the new output. Check the actual Web Audio routes.
  const last=()=>p.evaluate(()=>window.attacks.at(-1))
  const strikes={}
  for(const touch of ['balanced','gentle','linear','original']){
    await p.selectOption('#midiTouch',touch)
    await send('b',144,60,64)
    strikes[touch]=await last()
    assert(strikes[touch].delay<=0,'live Note On waited for key travel')
    assert.equal(strikes[touch].guard,touch!=='original')
    assert.equal(strikes[touch].echo,touch==='original')
    await send('b',144,60,0)
  }
  assert.equal(strikes.original.gain,originalGain(60,64))
  assert(strikes.gentle.gain<strikes.balanced.gain)
  assert.notEqual(strikes.balanced.gain,strikes.linear.gain)
  // A change while the note is held must not strand the old voice.
  await send('b',144,60,64)
  await p.selectOption('#midiTouch','gentle')
  await send('b',144,60,0)
  await quiet()
  await p.selectOption('#engine','studio')
  await p.selectOption('#midiTouch','balanced')
  await send('b',144,60,64)
  assert.equal((await last()).gain,strikes.balanced.gain)
  await send('b',144,60,0)
  await p.keyboard.press('Escape')
  const virtual=async action=>{
    const before=await p.evaluate(()=>attacks.length)
    await action()
    await p.waitForFunction(n=>attacks.length>n,before)
    const note=await last()
    assert(note.delay>.02,'virtual key lost its travel time')
    assert(!note.guard&&note.echo,'virtual key left the original graph')
    return note
  }
  // Same pitch, two owners. Releasing either must leave the other audible.
  const typing=await virtual(()=>p.keyboard.down('a'))
  assert.equal(typing.gain,originalGain(60,54))
  await send('b',144,60,64)
  await send('b',144,60,0)
  await sound()
  await p.keyboard.up('a')
  await quiet()
  await send('b',144,60,64)
  await virtual(()=>p.keyboard.press('a'))
  await sound()
  await send('b',144,60,0)
  await quiet()
  const stage=p.locator('#stage'),rect=await stage.boundingBox()
  const mouse=()=>virtual(()=>stage.click({position:{x:rect.width*.51,y:rect.height*.57}}))
  const mouseNote=await mouse()
  await click('sound')
  await click('midi')
  assert(await p.isHidden('#midiTouch'))
  await click('sound')
  const unplugged=await mouse()
  assert.equal(unplugged.gain,mouseNote.gain)
  assert.equal(unplugged.offset,mouseNote.offset)
  assert.equal((await virtual(()=>p.keyboard.press('a'))).gain,typing.gain)
  await click('sound')
  await click('midi')
  assert(await p.isVisible('#midiTouch'))
  await click('sound')
  const midi=writeMidi({header:{format:0,ticksPerBeat:480},tracks:[[
    {deltaTime:0,type:'noteOn',channel:0,noteNumber:60,velocity:64},
    {deltaTime:1920,type:'noteOff',channel:0,noteNumber:60,velocity:0},
    {deltaTime:0,type:'endOfTrack'}
  ]]})
  await p.setInputFiles('#file',{name:'Touch.mid',mimeType:'audio/midi',buffer:Buffer.from(midi)})
  await p.waitForFunction(()=>document.querySelector('#title').textContent==='Touch')
  for(const touch of ['balanced','linear','gentle']){
    await click('sound')
    await p.selectOption('#midiTouch',touch)
    await click('sound')
    // Each comparison must start from rest, with no seek into the sample.
    await p.locator('#seek').fill('0')
    const before=await p.evaluate(()=>window.attacks.length)
    await click('play')
    await p.waitForFunction(n=>attacks.length>n,before)
    const played=await last()
    assert.equal(played.gain,originalGain(60,64))
    assert.equal(played.offset,strikes.original.offset)
    assert(!played.guard&&played.echo,'imported score left the original graph')
    await click('play')
  }
  await click('sound')
  await click('defaults')
  assert.equal(await p.inputValue('#midiTouch'),'balanced')
  await p.selectOption('#engine','physical')
  assert(await p.isHidden('#midiTouch'))
  await send('b',144,68,90)
  await sound()
  await click('midi')
  await quiet()
  assert.equal(await p.getAttribute('body','data-playing'),'false')
  assert.deepEqual(errors,[])
  console.log('MIDI loading, channels, sustain, unplug, live timing, bypass, mouse, typing, independent imports and both engines passed')
}finally{await browser.close();site.close()}
