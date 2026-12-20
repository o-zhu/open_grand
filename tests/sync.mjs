import {muteOutput} from './silent.mjs'
// Delay the physical audio worklet, then deny all network traffic. Inspect
// the worklet clock and the key poses sent to WebGL by the player.
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {chromium,webkit} from 'playwright-core'
import {server} from '../tools/serve.mjs'
const site=server().listen(0,'127.0.0.1')
await once(site,'listening')
const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch({channel:'chrome'})
try{
  const p=await browser.newPage({viewport:{width:1060,height:610}})
  await muteOutput(p)
  const errors=[],requests=[]
  p.on('pageerror',e=>errors.push(e.message))
  let offline=false
  await p.route('**/*',async route=>{
    const path=new URL(route.request().url()).pathname
    if(path.startsWith('/lune/'))errors.push(path)
    // The optional seek worker may be uncached. Direct seek must still work.
    if(offline){
      if(path!=='/export.js')errors.push(path)
      return route.abort()
    }
    requests.push(path)
    await route.continue()
  })
  await p.addInitScript(()=>{
    const run=window.probe={starts:0,frames:0,early:0,offsets:[]}
    let epoch,ctx
    const waiting=new Promise(resolve=>{window.ready=resolve})
    const add=Worklet.prototype.addModule
    Worklet.prototype.addModule=async function(...args){
      await waiting
      return add.apply(this,args)
    }
    window.AudioWorkletNode=class extends AudioWorkletNode{
      constructor(...args){
        super(...args)
        this.port.addEventListener('message',({data})=>{
          if(data.type!=='anchor')return
          ctx=this.context
          epoch=data.context-data.pos
          run.resumed=data.resumed
          run.position=data.pos
          run.starts++
        })
      }
    }
    const gl=WebGL2RenderingContext.prototype,uniform=gl.uniform4fv
    gl.uniform4fv=function(location,data,...rest){
      if(data.length===88*4){
        run.frames++
        // Bach begins with C5 at t=0. The third component of its note
        // uniform is elapsed time since hammer contact, scaled by pitch.
        const i=72-21
        if(!ctx&&data[4*i]>.01)run.early++
        if(ctx&&run.starts===1&&data[4*i]>.05&&run.last!==data[4*i+2]){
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
  await p.evaluate(()=>window.ready())
  await p.waitForFunction(()=>+document.querySelector('#seek').value>.45)
  assert.equal(await p.getAttribute('body','data-lune'),'physical')
  assert(requests.includes('/lune.bin')&&requests.includes('/lune.wasm'))
  offline=true
  const initial=await p.evaluate(()=>window.probe)
  // Seek, pause and resume with no network available.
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
  assert(final.resumed,'An unchanged score should resume even without a seek worker')
  assert.equal(final.early,0)
  // Retain only clean, unchanged music. Never resume stale controls,
  // a superseded position, or a live key in the middle of the score.
  for(const change of ['volume','seek','pedal','live','clean','overdub']){
    if(change==='overdub'){
      await p.keyboard.press('KeyF')
      await p.waitForTimeout(90)
    }
    await p.click('#play')
    if(change==='live')await p.keyboard.press('KeyS')
    if(change==='seek')await seek(33.51)
    if(change==='volume'||change==='pedal')await p.evaluate(change=>{
      const input=document.getElementById(change==='volume'?'volume':'sustainDepth')
      input.value=change==='volume'?53:62
      input.dispatchEvent(new Event('input'))
    },change)
    await p.waitForTimeout(100)
    const before=await p.evaluate(()=>window.probe.starts)
    await p.click('#play')
    await p.waitForFunction(n=>window.probe.starts>n,before)
    const result=await p.evaluate(()=>window.probe)
    assert.equal(result.resumed,change==='clean',change)
    if(change==='seek')assert(Math.abs(result.position-33.51)<.01)
    await p.waitForFunction(t=>+document.querySelector('#seek').value>t+.2,result.position)
  }
  assert.deepEqual(errors,[])
  assert(initial.offsets.length&&initial.offsets.every(x=>Math.abs(x)<.06),JSON.stringify(initial))
  console.log('Live startup, offline seek and resume passed',initial.offsets)
}finally{await browser.close();site.close()}
