// Run after npm run build. Simulate MIDI at the Web MIDI boundary, never
// request permission for a real keyboard or send data to computer MIDI ports.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {once} from 'node:events'
import {server} from '../tools/serve.mjs'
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
  await p.addInitScript(()=>{
    const inputs=new Map(['a','b'].map(id=>[id,{id}]))
    const access={inputs}
    navigator.requestMIDIAccess=async()=>access
    window.send=([port,...bytes])=>inputs.get(port).onmidimessage({data:new Uint8Array(bytes)})
    window.detach=id=>{inputs.delete(id);access.onstatechange()}
    // Tap the final signal (muted at the browser, downstream of this meter).
    const connect=AudioNode.prototype.connect
    AudioNode.prototype.connect=function(dest,...rest){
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
    window.attacks=0
    AudioBufferSourceNode.prototype.start=function(...args){
      window.attacks++
      return start.apply(this,args)
    }
  })
  await p.goto(url)
  const click=id=>p.click('#'+id)
  const send=(...bytes)=>p.evaluate(m=>window.send(m),bytes)
  const sound=async()=>{
    await p.waitForFunction(()=>level()>.001)
    await p.waitForTimeout(300)
    assert(await p.evaluate(()=>level()>.0008),'held tone ended early')
  }
  const quiet=()=>p.waitForFunction(()=>level()<.0003)
  await click('sound')
  await click('midi')
  await p.waitForFunction(()=>document.getElementById('midi').textContent.includes('Disconnect'))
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
    if(await p.evaluate(()=>window.attacks))break
    await send('a',144,64,0)
    await quiet()
  }
  assert.equal(await p.evaluate(()=>window.attacks),1,'cold gesture must never replay')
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
  await p.selectOption('#engine','physical')
  await send('b',144,68,90)
  await sound()
  await click('midi')
  await quiet()
  assert.equal(await p.getAttribute('body','data-playing'),'false')
  assert.deepEqual(errors,[])
  console.log('MIDI loading, channels, sustain, unplug and both engines passed')
}finally{await browser.close();site.close()}
