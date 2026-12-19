// Exercise the real stage and OrbitControls. Freeze the musical pose and
// compare WebGL pixels at a single camera matrix, not two nearby angles.
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {readFileSync} from 'node:fs'
import {createServer} from 'node:http'
import {build} from 'esbuild'
import {chromium,webkit} from 'playwright-core'

const entry=`
import {makeStage} from './src/stage.mjs'
const stage=await makeStage(()=>{},console.error)
stage.labels(false)
const gl=document.getElementById('stage').getContext('webgl2')
const held=new Map([36,48,60,65,83].map(m=>[m,{key:.82,damper:1,hammer:.68,elapsed:.12}]))
const frames={}
let now=1000,draws=0
// Keep browser scheduling and GPU fences real. Move only the stage's clock
// so the frame inside the former 140 ms window is deterministic on slow GPUs.
performance.now=()=>now
const draw=gl.drawElements
gl.drawElements=function(...args){draws++;return draw.apply(this,args)}
function compare(a,b){
  let changed=0,max=0,over15=0
  for(let i=0;i<a.length;i+=4){
    let d=0
    for(let c=i;c<i+4;c++)d=Math.max(d,Math.abs(a[c]-b[c]))
    changed+=d!==0;over15+=d>15;max=Math.max(max,d)
  }
  return {changed,over15,max}
}
window.snap=async({name,view,advance})=>{
  if(view)stage.select('piano',view)
  now+=advance
  for(let i=0;i<100;i++){
    draws=0
    stage.update(held,0,.12,{},name!=='moving',{})
    if(draws)break
    await new Promise(r=>requestAnimationFrame(r))
  }
  if(!draws||gl.getError())throw Error('No valid frame for '+name)
  const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight
  const pixels=frames[name]=new Uint8Array(w*h*4)
  gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
  if(gl.getError())throw Error('Framebuffer read failed')
  return {pending:stage.pending(),w,h}
}
window.result=()=>({
  press:compare(frames.initial,frames.down),
  move:compare(frames.down,frames.moving),
  release:compare(frames.moving,frames.up),
  settled:compare(frames.moving,frames.settled)
})
`
const bundle=(await build({stdin:{contents:entry,resolveDir:process.cwd()},bundle:true,format:'esm',write:false})).outputFiles[0].contents
const server=createServer((req,res)=>{
  if(req.url==='/')return res.end('<style>body{margin:0}#stage{width:100vw;height:100vh}</style>'+
    '<canvas id="stage"></canvas><div id="space"></div><div id="poster"></div>'+
    '<div id="workshop"></div><svg id="leaders"></svg><script type="module" src="/run.js"></script>')
  if(req.url==='/run.js'){res.setHeader('Content-Type','text/javascript');return res.end(bundle)}
  if(/^\/instrument\/(grand|light|rank|motion)\.bin$/.test(req.url))return res.end(readFileSync('assets'+req.url))
  res.statusCode=204;res.end()
}).listen(0,'127.0.0.1')
await once(server,'listening')
const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch({channel:'chrome'})
try{
  for(const windows of [false,true]){
    const page=await browser.newPage({viewport:{width:1040,height:640},deviceScaleFactor:1})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    await page.addInitScript(win=>{
      const platform=win?'Windows':'MacIntel'
      for(const [name,value] of Object.entries({hardwareConcurrency:8,deviceMemory:8,
        platform,userAgentData:{platform},userAgent:platform}))
        Object.defineProperty(navigator,name,{value})
    },windows)
    await page.goto('http://127.0.0.1:'+server.address().port)
    await page.waitForFunction(()=>!!window.snap)
    const capture=(name,advance=1,view)=>page.evaluate(args=>snap(args),{name,advance,view})
    for(const [view,kind] of [['exploded','orbit'],['exploded','pan'],['grand','zoom'],['strings','orbit'],['pins','pan']]){
      const button=kind==='pan'?'right':'left'
      await page.mouse.move(545,330)
      const initial=await capture('initial',500,view)
      if(kind!=='zoom')await page.mouse.down({button})
      await capture('down')
      if(kind==='zoom')await page.mouse.wheel(0,-8)
      else await page.mouse.move(546,330)
      const moving=await capture('moving')
      if(kind!=='zoom')await page.mouse.up({button})
      await capture('up')
      const settled=await capture('settled',300)
      const r=await page.evaluate(()=>result())
      console.log({windows,view,kind,...r})
      assert.equal(initial.w,windows?1040:2080)
      assert.equal(moving.w,initial.w)
      assert.equal(settled.h,initial.h)
      assert(!settled.pending)
      assert(r.move.changed>100,'Gesture did not move the camera')
      for(const step of ['press','release','settled'])assert.equal(r[step].changed,0,view+' changed at '+step)
    }
    assert.deepEqual(errors,[])
    await page.close()
  }
}finally{await browser.close();server.close()}
