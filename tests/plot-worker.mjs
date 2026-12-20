// Supply a known energy maximum without opening an audio device.
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {build} from 'esbuild'
import {chromium,webkit} from 'playwright-core'
import {server} from '../tools/serve.mjs'

const code=(await build({entryPoints:['src/board/display.mjs'],bundle:true,format:'iife',globalName:'board',write:false})).outputFiles[0].text
const site=server().listen(0,'127.0.0.1')
await once(site,'listening')
const url='http://127.0.0.1:'+site.address().port+'/'
const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch({channel:'chrome',args:['--mute-audio']})
try{
  const page=await browser.newPage({viewport:{width:1240,height:800}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route(url,route=>route.fulfill({contentType:'text/html',body:'<main style="height:740px"></main>'}))
  await page.goto(url)
  await page.addScriptTag({content:code})
  await page.evaluate(()=>{
    const Native=Worker
    window.events=[]
    window.Worker=class extends Native{
      constructor(...args){
        if(window.test==='blocked')throw Error('Unavailable')
        super(...args)
        this.addEventListener('message',()=>events.push('paint'))
      }
      postMessage(...args){
        if(window.test==='stall')return
        super.postMessage(...args)
      }
      terminate(){events.push('close');super.terminate()}
    }
    const host=document.querySelector('main')
    const display=board.mountBoard(host,()=>{})
    const get=s=>host.firstChild.shadowRoot.querySelector(s)
    const select=get('select')
    window.begin=(test,i)=>{
      window.test=test
      get('.follow').click()
      const energy=new Float32Array(40)
      energy[i]=1
      display.update(new Map(),0,1,energy)
    }
    window.manual=i=>{
      select.value=String(i)
      select.dispatchEvent(new Event('change'))
    }
    window.mode=()=>+select.value
    window.read=()=>get('#map').toDataURL()
    window.dispose=display.dispose
  })
  for(const [test,i] of [['normal',32],['blocked',11],['stall',7]]){
    await page.evaluate(([test,i])=>begin(test,i),[test,i])
    await page.waitForFunction(i=>mode()===i,i)
    const same=await page.evaluate(i=>{
      const previous=read()
      manual((i+1)%40)
      const changed=read()!==previous
      manual(i)
      return changed&&read()===previous
    },i)
    assert(same,test+' must match a synchronous selection')
  }
  await page.evaluate(()=>{begin('normal',24);manual(4)})
  await page.waitForTimeout(180)
  assert.equal(await page.evaluate(()=>mode()),4)
  const events=await page.evaluate(()=>{dispose();return window.events})
  assert(events.includes('paint'))
  assert.equal(events.filter(e=>e==='close').length,3)
  assert.deepEqual(errors,[])
  console.log('Follow notes, synchronous fallback, timeout and superseded mode passed',browser.version())
}finally{await browser.close();site.close()}
