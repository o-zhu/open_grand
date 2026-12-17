// Delay one layer of the live bank, then deny all network traffic. Inspect
// the real Web Audio starts and the key poses sent to WebGL by the player.
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {chromium,webkit} from 'playwright-core'
import {server} from '../tools/serve.mjs'
const site=server().listen(0,'127.0.0.1')
await once(site,'listening')
const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch({channel:'chrome'})
const gate=Promise.withResolvers()
try{
  const p=await browser.newPage({viewport:{width:1060,height:610}})
  const errors=[],requests=[]
  p.on('pageerror',e=>errors.push(e.message))
  let offline=false
  await p.route('**/*',async route=>{
    const path=new URL(route.request().url()).pathname
    if(offline){errors.push(path);return route.abort()}
    if(path.startsWith('/lune/'))requests.push(path)
    if(path.endsWith('/keys-44.mp3'))await gate.promise
    await route.continue()
  })
  await p.addInitScript(()=>{
    const run=window.probe={starts:0,frames:0,early:0,offsets:[]}
    let epoch,ctx
    const start=AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start=function(when,...rest){
      if(this.buffer.duration>100&&this.context instanceof AudioContext){
        ctx=this.context
        if(!run.starts++)epoch=when
      }
      return start.call(this,when,...rest)
    }
    const gl=WebGL2RenderingContext.prototype,uniform=gl.uniform4fv
    gl.uniform4fv=function(location,data,...rest){
      if(data.length===88*4&&document.body.dataset.playing==='true'){
        run.frames++
        // Bach begins with C5 at t=0. The third component of its note
        // uniform is elapsed time since hammer contact, scaled by pitch.
        const i=72-21
        if(!ctx&&data[4*i]>.01)run.early++
        if(ctx&&data[4*i]>.05&&run.last!==data[4*i+2]){
          const heard=ctx.currentTime-(ctx.outputLatency||ctx.baseLatency||0)-epoch
          run.last=data[4*i+2]
          if(heard<.075)run.offsets.push(run.last/(66+.88*i)-heard)
        }
      }
      return uniform.call(this,location,data,...rest)
    }
  })
  await p.goto('http://127.0.0.1:'+site.address().port+'/?piece=bach&camera=keys')
  await p.waitForSelector('body[data-scene=ready] #play:enabled')
  await p.click('#play')
  await p.waitForSelector('#preparing:visible')
  await p.waitForFunction(()=>window.probe.frames>0)
  const waiting=await p.evaluate(()=>window.probe)
  assert(waiting.frames>0&&waiting.early===0&&waiting.starts===0,JSON.stringify(waiting))
  assert.equal(Number(await p.inputValue('#seek')),0)
  gate.resolve()
  await p.waitForFunction(()=>+document.querySelector('#seek').value>.45)
  assert.equal(await p.getAttribute('body','data-lune'),'keyboard')
  assert(!requests.some(path=>path.endsWith('.bin')))
  assert.equal(requests.filter(path=>path.endsWith('.mp3')).length,5)
  offline=true
  const initial=await p.evaluate(()=>window.probe)
  // Cross the previous stream boundary without a connection, then
  // seek and resume, still with no network available.
  const seek=t=>p.evaluate(t=>{
    const el=document.getElementById('seek')
    el.value=t;el.dispatchEvent(new Event('input'))
  },t)
  await seek(23.5)
  await p.waitForFunction(()=>+document.querySelector('#seek').value>24.5)
  await p.click('#play')
  const paused=await p.inputValue('#seek')
  await p.waitForTimeout(200)
  assert.equal(await p.inputValue('#seek'),paused)
  await p.click('#play')
  await p.waitForFunction(t=>+document.querySelector('#seek').value>+t+.4,paused)
  const final=await p.evaluate(()=>window.probe)
  assert(final.starts>initial.starts)
  assert.equal(final.early,0)
  assert.deepEqual(errors,[])
  assert(initial.offsets.length&&initial.offsets.every(x=>Math.abs(x)<.06),JSON.stringify(initial))
  console.log('Live startup, offline seek and resume passed',initial.offsets)
}finally{gate.resolve();await browser.close();site.close()}
