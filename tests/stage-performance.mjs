// Run with node tests/stage-performance.mjs. Compare real WebGL frames and
// submitted geometry, independent of the host GPU's clock or refresh rate.
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {build} from 'esbuild'
import {chromium} from 'playwright-core'

const entry=`
import * as T from 'three'
import {createInstrument,openView} from './src/instrument/scene.mjs'
const renderer=new T.WebGLRenderer({alpha:true,antialias:true,stencil:true})
renderer.setClearColor(0,0)
renderer.toneMapping=T.ACESFilmicToneMapping
renderer.setSize(1100,600)
const app=await createInstrument(renderer),{camera,presets}=app
const gl=renderer.getContext()
function pose(name){
  const p=presets[name]
  camera.aspect=11/6
  camera.fov=p.fov*Math.max(1,p.minAspect/camera.aspect)
  camera.position.fromArray(p.position)
  camera.lookAt(...p.target)
  app.setOpenwork(openView(name),name)
  app.prepareCamera()
}
function chord(t,key,soft=false){
  const notes=new Map([36,48,53,60,64,71,84].map(m=>[m,{key,hammer:key,damper:.95,elapsed:t}]))
  app.update(notes,+soft,t,{soft,sostenuto:soft,captured:new Set([48,60])})
}
function frame(n,stable){
  renderer.info.autoReset=false
  renderer.info.reset()
  app.draw(n,0,false,stable)
  const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4)
  gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
  if(gl.getError()||camera.layers.mask!==1||renderer.getRenderTarget())throw Error('Leaked render state')
  return {pixels,triangles:renderer.info.render.triangles}
}
function difference(a,b){
  let sum=0
  for(let i=0;i<a.pixels.length;i++)sum+=Math.abs(a.pixels[i]-b.pixels[i])
  return sum/a.pixels.length
}
function compare(n){
  const held=frame(n,true),full=frame(n,false)
  return {cached:held.triangles,full:full.triangles,error:difference(held,full)}
}
window.measure=(name,n)=>{
  pose(name)
  chord(.01,0)
  const before=frame(n,true)
  chord(.075,.92)
  const down=frame(n,true)
  chord(.125,.92)
  const ringing=frame(n,true)
  const full=frame(n,false)
  return {name,n,full:full.triangles,down:down.triangles,ringing:ringing.triangles,
    motion:difference(before,down),vibration:difference(down,ringing),error:difference(full,ringing)}
}
window.changes=async()=>{
  pose('grand')
  frame(1,true)
  const out=[]
  for(const change of [()=>app.setDesk(false),()=>app.setLid('short'),()=>app.setFallboard(.6),
    ()=>app.setHighlight(false),()=>chord(.12,.6,true),()=>camera.position.x-=.45,
    ()=>renderer.setSize(800,510),()=>renderer.setSize(1800,960)]){
    change()
    out.push(compare(1))
  }
  // The larger two-pass surface exceeds the emulated small-device budget.
  frame(2,true)
  const large=compare(2)
  renderer.setSize(1100,600)
  frame(1,true)
  const ext=gl.getExtension('WEBGL_lose_context')
  if(ext){
    await new Promise(resolve=>{
      renderer.domElement.addEventListener('webglcontextlost',e=>{
        e.preventDefault()
        setTimeout(()=>ext.restoreContext(),50)
      },{once:true})
      renderer.domElement.addEventListener('webglcontextrestored',resolve,{once:true})
      ext.loseContext()
    })
    out.push(compare(1))
  }
  const restored=compare(1)
  app.dispose()
  renderer.dispose()
  return {out,large,restored,contextTested:!!ext}
}
`
const bundle=(await build({stdin:{contents:entry,resolveDir:process.cwd()},bundle:true,format:'esm',write:false})).outputFiles[0].contents
const server=createServer((req,res)=>{
  if(req.url==='/')return res.end('<script type="module" src="/measure.js"></script>')
  if(req.url==='/measure.js'){res.setHeader('Content-Type','text/javascript');return res.end(bundle)}
  if(/^\/instrument\/(grand|light|rank)\.bin$/.test(req.url))return res.end(readFileSync('assets'+req.url))
  res.statusCode=204;res.end()
})
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const page=await browser.newPage(),errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.addInitScript(()=>Object.defineProperty(navigator,'deviceMemory',{value:4}))
  await page.goto('http://127.0.0.1:'+server.address().port)
  await page.waitForFunction(()=>!!window.measure)
  for(const args of [['grand',1],['grand',2],['keys',1],['strings',1],['exploded',1]]){
    const m=await page.evaluate(a=>measure(...a),args)
    console.log(m)
    assert(m.down<m.full*.65&&m.ringing<=m.down,'Stationary geometry was resubmitted')
    assert(m.motion>0,'Key or hammer motion froze')
    if(m.name==='strings')assert(m.vibration>0,'Wire vibration froze')
    // Resolving MSAA depth can change edge samples where live parts meet
    // the static surface. Bound the mean difference in 8-bit pixel units.
    assert(m.error<.25,'Cached image differs from full rendering')
  }
  const changes=await page.evaluate(()=>changes())
  console.log(changes)
  for(const m of [...changes.out,changes.restored,changes.large])assert(m.error<.25,'Stale surface')
  assert.equal(changes.large.cached,changes.large.full)
  assert(changes.restored.cached<changes.restored.full*.65)
  assert.deepEqual(errors,[])
}finally{await browser.close();server.close()}
