import {muteOutput} from './silent.mjs'
// Run after npm run build. Simulate MIDI at the Web MIDI boundary, never
// request permission for a real keyboard or send data to computer MIDI ports.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {once} from 'node:events'
import {blows} from '../src/audio/scale.mjs'
import {writeMidi} from 'midi-file'
import {server} from '../tools/serve.mjs'
const site=server().listen(0,'127.0.0.1')
await once(site,'listening')
const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']})
try{
  const p=await browser.newPage({viewport:{width:1440,height:900}})
  await muteOutput(p)
  p.setDefaultTimeout(15000)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  const url='http://127.0.0.1:'+site.address().port+'/'
  p.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/lune/'))errors.push(r.url())})
  const compat=process.argv.includes('--compat')
  if(compat)await p.addInitScript(()=>{window.AudioWorkletNode=undefined})
  await p.addInitScript(()=>{
    const inputs=new Map(['a','b'].map(id=>[id,{id}]))
    const access={inputs}
    navigator.requestMIDIAccess=async()=>access
    window.send=([port,...bytes])=>inputs.get(port).onmidimessage({data:new Uint8Array(bytes)})
    window.detach=id=>{inputs.delete(id);access.onstatechange()}
    // Tap the final signal immediately before the test-only output mute.
    const connect=AudioNode.prototype.connect
    AudioNode.prototype.connect=function(dest,...rest){
      if(dest===this.context.destination){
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
    // Inspect the commands reaching the actual worklet. Compatibility mode
    // calls the engine directly, so in that case use the output meter below.
    window.sampleStarts=0
    const start=AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start=function(...args){
      window.sampleStarts++
      return start.apply(this,args)
    }
    window.attacks=[]
    const post=MessagePort.prototype.postMessage
    MessagePort.prototype.postMessage=function(msg,...args){
      if(msg?.type==='live'||msg?.type==='play'){
        for(const [delay,kind,key,speed] of msg.events)if(kind===1){
          attacks.push({type:msg.type,source:msg.source,delay,key,speed})
        }
      }
      return post.call(this,msg,...args)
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
  await send('a',128,60,32)
  await quiet()
  await send('a',144,64,85)
  await sound()
  if(!compat)assert.equal(await p.evaluate(()=>attacks.length),2,'cold gesture must never replay')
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
  // Controller touch changes the hammer speed only for external MIDI.
  const last=()=>p.evaluate(()=>window.attacks.at(-1))
  for(const [touch,v] of Object.entries({balanced:55,gentle:46,linear:64,original:64})){
    await p.selectOption('#midiTouch',touch)
    await send('b',144,60,64)
    if(!compat)assert.deepEqual(await last(),{
      type:'live',source:touch==='original'?'original':'midi',delay:0,key:60,speed:blows[v]
    })
    await sound()
    await send('b',144,60,0)
    await quiet()
  }
  // A change while the note is held must not strand the old voice.
  await send('b',144,60,64)
  await p.selectOption('#midiTouch','gentle')
  await send('b',144,60,0)
  await quiet()
  await p.selectOption('#midiTouch','balanced')
  await p.keyboard.press('Escape')
  const virtual=async action=>{
    const before=await p.evaluate(()=>attacks.length)
    await action()
    if(compat)return
    await p.waitForFunction(n=>attacks.length>n,before)
    const note=await last()
    assert(note.delay>.02,'virtual key lost its travel time')
    assert.equal(note.source,'keys')
    return note
  }
  // Same pitch, two owners. Releasing either must leave the other audible.
  const typing=await virtual(()=>p.keyboard.down('a'))
  if(!compat)assert.equal(typing.speed,blows[54])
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
  // A repeated gesture may start from a partly returned key.
  if(!compat){
    assert.equal(unplugged.key,mouseNote.key)
    assert.equal(unplugged.speed,mouseNote.speed)
  }
  const again=await virtual(()=>p.keyboard.press('a'))
  if(!compat)assert.equal(again.speed,typing.speed)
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
    await p.locator('#seek').fill('0')
    const before=await p.evaluate(()=>window.attacks.length)
    await click('play')
    await p.waitForFunction(()=>Number(document.querySelector('#seek').value)>.1)
    assert.equal(await p.getAttribute('body','data-lune'),'physical')
    if(!compat){
      assert.equal(await p.evaluate(()=>attacks.length),before+1)
      const played=await last()
      assert.equal(played.type,'play')
      assert.equal(played.speed,blows[64])
      assert.equal(played.key,60)
    }
    await sound()
    await click('play')
  }
  await click('sound')
  await click('defaults')
  assert.equal(await p.inputValue('#midiTouch'),'balanced')
  assert.equal(await p.textContent('output#engine'),'Lune Physical')
  assert(await p.isVisible('#midiTouch'))
  await send('b',144,68,90)
  await sound()
  await click('midi')
  await quiet()
  assert.equal(await p.getAttribute('body','data-playing'),'false')
  assert.equal(await p.evaluate(()=>sampleStarts),0,'sample playback in live or score mode')
  assert.deepEqual(errors,[])
  console.log('MIDI channels, sustain, unplug, touch, mouse, typing and independent imports passed')
}finally{await browser.close();site.close()}
