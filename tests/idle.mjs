import {muteOutput} from './silent.mjs'
// End-to-end wake/sleep test. The platform override selects the Windows
// profile without claiming to measure a particular Windows driver.
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {chromium,webkit} from 'playwright-core'
import {server} from '../tools/serve.mjs'

const remote=process.argv.find(arg=>arg.startsWith('https://'))
const site=remote?null:server().listen(0,'127.0.0.1')
if(site)await once(site,'listening')
const url=remote||'http://127.0.0.1:'+site.address().port+'/'
const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch({channel:'chrome'})
try{
  for(const windows of [true,false]){
    const page=await browser.newPage({viewport:{width:1160,height:740},deviceScaleFactor:1})
    await muteOutput(page)
    const errors=[],requests=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('request',r=>requests.push(new URL(r.url()).pathname))
    await page.addInitScript(win=>{
      if(win){
        Object.defineProperty(navigator,'platform',{value:'Win32'})
        Object.defineProperty(navigator,'userAgentData',{value:{platform:'Windows'}})
      }
      const stats=window.frameStats={callbacks:0,draws:0,triangles:0}
      const frame=requestAnimationFrame
      window.requestAnimationFrame=fn=>frame(t=>{stats.callbacks++;return fn(t)})
      const gl=WebGL2RenderingContext.prototype
      for(const method of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){
        const base=gl[method]
        gl[method]=function(...args){
          if(this.canvas.id==='stage'){
            stats.draws++
            if(args[0]===this.TRIANGLES){
              const count=args[method.startsWith('drawArrays')?2:1]
              stats.triangles+=count/3*(method.endsWith('Instanced')?args.at(-1):1)
            }
          }
          return base.apply(this,args)
        }
      }
    },windows)
    await page.goto(url+'?piece=bach&engine=studio')
    await page.waitForSelector('body[data-scene=ready] #play:enabled',{timeout:60000})
    const state=()=>page.evaluate(()=>({...frameStats,width:document.querySelector('#stage').width,
      css:document.querySelector('#stage').clientWidth}))
    const idle=async()=>{
      await page.waitForTimeout(800)
      const first=await state()
      await page.waitForTimeout(500)
      const second=await state()
      assert.equal(second.draws,first.draws,'GPU still rendering at rest')
      assert.equal(second.callbacks,first.callbacks,'Animation loop still running at rest')
      return second
    }
    const initial=await idle()
    assert(initial.draws>0)
    if(windows)assert.equal(initial.width,initial.css)
    assert.equal(await page.textContent('output#engine'),'Lune Physical')
    const {x,y,width,height}=await page.locator('#stage').boundingBox()
    await page.mouse.move(x+width*.56,y+height*.45)
    await page.mouse.down()
    await page.mouse.move(x+width*.68,y+height*.35,{steps:7})
    await page.mouse.up()
    const orbit=await idle()
    assert(orbit.draws>initial.draws)
    await page.click('#play')
    await page.waitForFunction(()=>+document.querySelector('#seek').value>.3)
    const before=await state()
    await page.waitForTimeout(650)
    const after=await state()
    assert(after.draws>before.draws&&after.triangles>before.triangles)
    await page.click('#play')
    const paused=await idle()
    await page.keyboard.press('a')
    await page.waitForFunction(n=>frameStats.draws>n,paused.draws)
    await page.setViewportSize({width:1060,height:660})
    await page.waitForFunction(n=>document.querySelector('#stage').width!==n,paused.width)
    assert(requests.includes('/lune.bin')&&requests.includes('/lune.wasm')&&requests.includes('/mechanism.wasm'))
    assert(!requests.some(s=>s==='/physical.wasm'||s.startsWith('/lune/')||/\.(mp3|wav|flac)$/.test(s)))
    assert.deepEqual(errors,[])
    console.log({windows,initial,orbitDraws:orbit.draws-initial.draws,activeDraws:after.draws-before.draws,paused,errors})
    await page.close()
  }
}finally{await browser.close();site?.close()}
