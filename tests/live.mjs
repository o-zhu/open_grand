import {muteOutput} from './silent.mjs'
// Record and silence both channels immediately after the bundled worklet's
// process() call. Only the tests inject this recording tap.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {chromium,webkit} from 'playwright-core'
import {server} from '../tools/serve.mjs'
import {Engine} from '../src/audio/engine.mjs'
import {scale,blows} from '../src/audio/scale.mjs'
import {plan,concertPreset as settings} from '../src/audio/sequence.mjs'
import {prepareSeek} from '../src/audio/seek.mjs'
import {laboratory} from '../src/audio/analysis.mjs'
import '../tools/read-scores.mjs'

const module=new WebAssembly.Module(readFileSync('src/audio/mechanism.wasm'))
const physical={code:new WebAssembly.Module(readFileSync('src/audio/lune.wasm')),
  parameters:readFileSync('src/audio/lune.bin'),blows}
laboratory(module).voicing(settings.voice)
const original=readFileSync('dist/worklet.js','utf8')
const registration='registerProcessor("concert-grand",'
assert.equal(original.split(registration).length,2)
const recorder=`
function recordProduction(name,Production){
  registerProcessor(name,class extends Production{
    process(input,outputs,parameters){
      const keep=super.process(input,outputs,parameters)
      const [l,r]=outputs[0]
      this.port.postMessage({type:'monitor',frame:currentFrame,rendered:this.engine.clock-l.length,l:l.slice(),r:r.slice()})
      l.fill(0)
      r.fill(0)
      return keep
    }
  })
}
`+original.replace(registration,'recordProduction("concert-grand",')

const portable=process.argv.includes('--portable')?pathToFileURL('outputs/Open Grand.html'):null
const http=server()
const [serve]=http.listeners('request')
http.removeListener('request',serve)
http.on('request',(req,res)=>{
  if(req.url!=='/worklet.js')return serve(req,res)
  res.writeHead(200,{'content-type':'text/javascript'})
  res.end(recorder)
})
if(!portable)await new Promise(resolve=>http.listen(0,'127.0.0.1',resolve))
const home=portable?.href??'http://127.0.0.1:'+http.address().port+'/'
const useWebKit=process.argv.includes('--webkit')
let browser
try{
  browser=await (useWebKit?webkit.launch():chromium.launch({channel:'chrome'}))
  const page=await browser.newPage({viewport:{width:1280,height:760}})
  await muteOutput(page)
  // WebKit parses the entire embedded concert before the load event.
  if(portable&&useWebKit)page.setDefaultNavigationTimeout(120000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  if(portable){
    const inline=script=>'data:text/javascript;base64,'+Buffer.from(script).toString('base64')
    // Verify the actual embedded worklet before substituting the same code
    // with a monitor around process(). The HTML file is never modified.
    await page.addInitScript(({plain,tapped})=>{
      const proto=AudioWorklet.prototype,load=proto.addModule
      proto.addModule=function(src,...args){
        if(src!==plain)throw Error('The packed worklet differs from the static build')
        return load.call(this,tapped,...args)
      }
    },{plain:inline(original),tapped:inline(recorder)})
  }
  await page.addInitScript(()=>{
    const chunks=[]
    const observed=window.monitor={chunks,states:0,missed:0}
    const native=AudioWorkletNode.prototype.connect
    AudioWorkletNode.prototype.connect=function(...args){
      const ctx=this.context
      observed.rate=ctx.sampleRate
      this.port.addEventListener('message',({data})=>{
        if(data.type==='anchor'){
          observed.begin=Math.round(data.context*ctx.sampleRate)
          observed.end=observed.begin
          chunks.length=0
          observed.offset=data.pos
          observed.next=0
          observed.states=observed.missed=0
        }
        if(data.type==='plate'&&observed.begin!==undefined){
          if(data.modes!==176)throw Error('Unexpected plate state')
          observed.missed+=Math.max(0,data.first-observed.next)
          observed.states+=data.count
          observed.next=data.first+data.count
        }
        if(data.type==='monitor'&&observed.begin!==undefined){
          // A repeated browser timestamp once overwrote a whole quantum
          // in the recording. Preserve message order and independently
          // verify each block against the engine's integer sample clock.
          chunks.push(data)
          observed.end+=data.l.length
        }
      })
      return native.apply(this,args)
    }
  })
  for(const [piece,start,map,dry=false] of [['chopin',0,false],['bells',26,true],['debussy',121,true],['bells',40,false,true]]){
    const value=dry?{...settings,mix:0,mechanical:0}:settings
    await page.goto(home+'?engine=physical&piece='+piece+'&t='+start+(map?'&vibrations=1':'')+(dry?'&room=dry&action=0':''))
    await page.waitForSelector('body[data-scene=ready] #play:enabled')
    assert.equal(await page.locator('#engine').textContent(),'Lune Physical')
    if(dry){
      assert.equal(await page.locator('#venue').inputValue(),'dry')
      assert.equal(await page.locator('#room').inputValue(),'0')
      assert.equal(await page.locator('#actionNoise').inputValue(),'0')
    }
    if(map)await page.waitForSelector('#resonance[data-mode=live]')
    await page.click('#play')
    await page.waitForFunction(()=>document.body.dataset.audio)
    assert.equal(await page.locator('body').getAttribute('data-audio'),'worklet',await page.evaluate(()=>window.monitor.error))
    await page.waitForFunction(()=>monitor.end-monitor.begin>=monitor.rate*3,null,{timeout:16000})
    const observed=await page.evaluate(()=>{
      const {chunks,begin,rate,offset,states,missed}=window.monitor
      const samples=new Float32Array(6*rate)
      const gaps=[]
      let skew=0
      for(let i=0,k=0;i<3*rate;k++){
        const {rendered,frame,l,r}=chunks[k]
        if(rendered!==Math.round(offset*rate)+i||!l.length||l.length!==r.length){gaps.push(i);break}
        skew=Math.max(skew,Math.abs(frame-(begin+i)))
        const n=Math.min(l.length,3*rate-i)
        samples.set(l.subarray(0,n),i)
        samples.set(r.subarray(0,n),3*rate+i)
        i+=n
      }
      const bytes=new Uint8Array(samples.buffer)
      let encoded=''
      for(let i=0;i<bytes.length;i+=12288)encoded+=btoa(String.fromCharCode(...bytes.subarray(i,i+12288)))
      return {rate,begin,offset,gaps,skew,encoded,states,missed,seek:document.body.dataset.seekMode,
        captured:!document.querySelector('#replay').disabled}
    })
    await page.click('#play')
    const {rate,gaps,skew,offset,encoded,states,missed,captured}=observed
    assert.deepEqual(gaps,[])
    assert(skew<=128,'browser clock differs by more than one render quantum')
    assert.equal(captured,map)
    assert(map?states>rate/6:states===0,'live state stream')
    const {events,strokes}=plan(JSON.parse(readFileSync('private/lab/'+piece+'.json')))
    // Initial Play of the featured prelude trims silence before key travel.
    const at=piece==='chopin'&&!start?Math.max(0,strokes[0].start-.1):start
    if(at)assert.equal(observed.seek,'prepared')
    const engine=new Engine(module,scale,rate,undefined,physical)
    const held={64:settings.sustain}
    const state=at?prepareSeek({module,scale,lune:physical,rate,events,value,start:at,held}):null
    engine.scheduleFrom(events,at,state,held);engine.apply(value)
    assert.equal(offset,engine.clock/rate)
    const n=3*rate,ref=new Float32Array(2*n)
    engine.render(ref.subarray(0,n),ref.subarray(n))
    const buf=Buffer.from(encoded,'base64'),got=new Float32Array(buf.buffer,buf.byteOffset,buf.byteLength/4)
    assert.equal(got.length,ref.length)
    let error=0,power=0,peak=0,maxDifference=0
    for(let j=0;j<ref.length;j++){
      error+=(ref[j]-got[j])**2
      power+=ref[j]**2
      peak=Math.max(peak,Math.abs(got[j]))
      maxDifference=Math.max(maxDifference,Math.abs(ref[j]-got[j]))
    }
    const relative=Math.sqrt(error/power)
    console.log(JSON.stringify({browser:browser.version(),piece,start,dry,offset,rate,peak,maxDifference,relative,gaps:gaps.length,skew,states,missed}))
    assert(peak>.002&&peak<1&&relative<.0005)
  }
  assert.deepEqual(errors,[])
}finally{
  await browser?.close()
  if(!portable)http.close()
}
