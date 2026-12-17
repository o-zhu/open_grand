// Render the isolated action without depending on the site or a local server.
import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import {mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
const out='private/action/browser'
await mkdir(out,{recursive:true})
const bundle=await build({
  stdin:{resolveDir:process.cwd(),contents:`
    import * as T from 'three'
    import {createAction} from './src/action/scene.mjs'
    import {strike,stateAt} from './src/action/action.mjs'
    const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true})
    renderer.toneMapping=T.ACESFilmicToneMapping
    renderer.toneMappingExposure=1
    renderer.setSize(innerWidth,innerHeight)
    document.body.appendChild(renderer.domElement)
    const {scene,camera,update,points,presets,dispose}=createAction()
    window.draw=([name,phase,midi])=>{
      const preset=presets[name]
      camera.aspect=innerWidth/innerHeight
      camera.fov=360/Math.PI*Math.atan(Math.tan(preset.fov*Math.PI/360)*Math.max(1,preset.aspect/camera.aspect))
      camera.position.fromArray(preset.position)
      camera.lookAt(...preset.target)
      camera.updateProjectionMatrix()
      const v=phase==='silent'?0:64,p=strike(midi,v)
      const t={rest:-1,impact:p.delay,silent:p.delay,escape:p.escapement,
        caught:p.caught,return:.212,pedal:-1}[phase]
      update(midi,stateAt(midi,v,t,.2,phase==='pedal'))
      renderer.render(scene,camera)
      const gl=renderer.getContext()
      const pixels=new Uint8Array(innerWidth*innerHeight*4)
      gl.readPixels(0,0,innerWidth,innerHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
      let painted=0
      for(let i=3;i<pixels.length;i+=4) if(pixels[i]>127)painted++
      const labels=points().map(p=>new T.Vector3(...p.position).project(camera))
      return {fraction:painted*4/pixels.length,error:gl.getError(),labels}
    }
    window.finish=()=>{dispose();renderer.dispose()}
  `},format:'iife',bundle:true,write:false
})
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
  const page=await browser.newPage({viewport:{width:1360,height:780}})
  const issues=[]
  page.on('pageerror',e=>issues.push(e.message))
  page.on('console',m=>{if(m.type()==='error')issues.push(m.text())})
  await page.route('**/*',r=>{issues.push(r.request().url());return r.abort()})
  await page.setContent('<body style="margin:0;background:#141412">')
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  const cases=[
    ['whole','rest',60],['whole','caught',61],['side','impact',21],
    ['side','impact',60],['side','impact',108],['side','return',60],
    ['escapement','escape',60],['escapement','caught',60],
    ['hammer','silent',60],['damper','pedal',60]
  ]
  for(const spec of cases){
    const data=await page.evaluate(spec=>window.draw(spec),spec)
    assert.equal(data.error,0)
    assert.ok(data.fraction>.035&&data.fraction<.75)
    assert.ok(data.labels.every(({x,y,z})=>[x,y,z].every(Number.isFinite)))
    if(spec[0]==='whole')assert.ok(data.labels.every(({x,y})=>Math.abs(x)<1&&Math.abs(y)<1))
    await page.screenshot({path:out+'/'+spec.join('-')+'.png'})
  }
  await page.evaluate(()=>window.finish())
  assert.deepEqual(issues,[])
  console.log('Action browser checks passed across',cases.length,'views. Frames in',out)
}finally{
  await browser.close()
}
