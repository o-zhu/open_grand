// Compare the retained GPU image to a cold draw at the same camera and
// musical pose. Run with node tests/retained-render.mjs [--webkit].
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {build} from 'esbuild'
import {chromium,webkit} from 'playwright-core'

const entry=`
import * as T from 'three'
import {createInstrument,openView} from './src/instrument/scene.mjs'
const renderer=new T.WebGLRenderer({alpha:true,antialias:true,stencil:true})
renderer.setClearColor(0,0)
renderer.toneMapping=T.ACESFilmicToneMapping
renderer.setDrawingBufferSize(761,433,1.75)
renderer.info.autoReset=false
const app=await createInstrument(renderer),{camera,presets,scene}=app
const gl=renderer.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight
const banks=scene.children.filter(o=>o.isInstancedMesh)
function frame(){
  renderer.info.reset()
  app.draw(2)
  if(camera.layers.mask!==1||renderer.getRenderTarget()||
     banks.some(o=>o.count!==o.instanceMatrix.count))throw Error('Leaked layer or instance state')
  return renderer.info.render.triangles
}
function pixels(){
  const image=new Uint8Array(w*h*4)
  gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,image)
  if(gl.getError())throw Error('WebGL error')
  return image
}
function play(t,key,notes=[28,62,103]){
  app.update(new Map(notes.map(m=>[m,{key,hammer:key,damper:1,elapsed:t}])),0,t)
  return frame()
}
window.check=async name=>{
  const p=presets[name]
  camera.aspect=w/h
  camera.fov=p.fov*Math.max(1,p.minAspect/camera.aspect)
  camera.position.fromArray(p.position)
  camera.lookAt(...p.target)
  app.setOpenwork(openView(name),name)
  app.prepareCamera()
  const cold=play(0,0,[])
  const warm=play(.01,0,[])
  await new Promise(r=>requestAnimationFrame(r))
  play(.025,.7,[21,70,91,108])
  play(.045,1,[48,56])
  play(.055,.8)
  play(.08,.8)
  const ringing=play(.12,.8)
  const image=pixels()
  const textures=renderer.info.memory.textures
  app.releaseCaches()
  const freed=textures-renderer.info.memory.textures
  frame()
  const reference=pixels()
  let changed=0
  for(let i=0;i<image.length;i++)if(image[i]!==reference[i])changed++
  return {name,cold,warm,ringing,changed,freed}
}
window.cleanup=()=>{app.dispose();renderer.dispose()}
`
const bundle=(await build({stdin:{contents:entry,resolveDir:process.cwd()},bundle:true,format:'esm',write:false})).outputFiles[0].contents
const server=createServer((req,res)=>{
  if(req.url==='/')return res.end('<script type="module" src="/check.js"></script>')
  if(req.url==='/check.js'){res.setHeader('Content-Type','text/javascript');return res.end(bundle)}
  if(/^\/instrument\/(grand|light|rank)\.bin$/.test(req.url))return res.end(readFileSync('assets'+req.url))
  res.statusCode=204;res.end()
})
const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch({channel:'chrome',args:['--mute-audio']})
try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const page=await browser.newPage(),errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.goto('http://127.0.0.1:'+server.address().port)
  await page.waitForFunction(()=>!!window.check)
  for(const name of ['exploded','grand','keys','strings','pins']){
    const result=await page.evaluate(view=>check(view),name)
    console.log(result)
    assert.equal(result.changed,0,name+' stale pixels')
    assert(result.freed>0,'Render textures were retained after release')
    if(name==='exploded')assert(result.ringing<result.warm*.5,'Static action was resubmitted')
  }
  await page.evaluate(()=>cleanup())
  assert.deepEqual(errors,[])
}finally{await browser.close();server.close()}
