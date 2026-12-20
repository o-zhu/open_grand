import {muteOutput} from './silent.mjs'
// Exercise the actual browser solver for all registers, including its MIDI pressure curve.
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {build} from 'esbuild'
import {chromium,webkit} from 'playwright-core'
import {server} from '../tools/serve.mjs'
import {midiVelocity} from '../src/audio/midi-input.mjs'

for(const touch of ['balanced','gentle','linear','original']){
  const curve=Array.from({length:128},(_,i)=>midiVelocity(i,touch))
  assert.deepEqual([curve[0],curve[1],curve[127]],[0,1,127])
  assert(curve.every((v,i)=>v<=i&&(!i||v>=curve[i-1])))
  assert.equal(curve[64],{balanced:55,gentle:46,linear:64,original:64}[touch])
}

const bundle=await build({stdin:{resolveDir:process.cwd(),contents:`
  export {Lune,velocity} from './src/audio/lune.mjs'
  export {blows} from './src/audio/scale.mjs'
  export {concertPreset,playerGain} from './src/audio/sequence.mjs'
`},bundle:true,format:'iife',globalName:'piano',write:false})
const site=server().listen(0,'127.0.0.1')
await once(site,'listening')
const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch({channel:'chrome'})
try{
  const p=await browser.newPage()
  await muteOutput(p)
  await p.route('**/test.html',r=>r.fulfill({contentType:'text/html',body:'<title>Piano</title>'}))
  await p.goto('http://127.0.0.1:'+site.address().port+'/test.html')
  await p.addScriptTag({content:bundle.outputFiles[0].text})
  const stats=await p.evaluate(async()=>{
    const {Lune,blows,concertPreset,velocity,playerGain}=piano
    const parameters=await (await fetch('./lune.bin')).arrayBuffer()
    const code=await WebAssembly.compile(await (await fetch('./lune.wasm')).arrayBuffer())
    const synth=new Lune({parameters,code,blows},48000)
    const a=new Float32Array(128),b=new Float32Array(128)
    function render(n){
      let e=0,peak=0
      for(let t=0;t<n;t+=128){
        synth.render(a,b,128,false)
        for(let i=0;i<128;i++){
          peak=Math.max(peak,Math.abs(a[i]),Math.abs(b[i]))
          if(t+i>=576)e+=a[i]**2+b[i]**2
        }
      }
      return {peak,db:10*Math.log10(e/(2*(n-576)))}
    }
    const dry={...concertPreset,mix:0}
    synth.apply(dry)
    for(let v=1;v<=127;v++)if(velocity(blows[v],blows)!==v)throw Error('Hammer speed mapping changed')
    let quietest=Infinity,hottest=-Infinity,min=Infinity,max=-Infinity
    for(let m=21;m<=108;m++){
      for(const v of [18,44,68,91,115]){
        synth.w.reset()
        synth.event(1,m,blows[v])
        const {db}=render(13440)
        quietest=Math.min(quietest,db)
        hottest=Math.max(hottest,db)
      }
      // Adjacent velocities straddling each change of timbre.
      for(const v of [31,56,79,103]){
        const pair=[v,v+1].map(at=>{
          synth.w.reset()
          synth.event(1,m,blows[at],true)
          return render(13440).db
        })
        min=Math.min(min,pair[1]-pair[0])
        max=Math.max(max,pair[1]-pair[0])
      }
    }
    const chord=guard=>{
      synth.w.reset()
      synth.apply({...concertPreset,gain:playerGain(100)})
      synth.guard=guard
      for(let key=21;key<=108;key++)synth.event(1,key,blows[127])
      return render(16384).peak
    }
    return {quietest,hottest,min,max,raw:chord(false),guarded:chord(true)}
  })
  console.log('Lune Physical',stats)
  assert(stats.quietest>-100&&stats.hottest<0)
  assert(stats.min>0&&stats.max<.75,'MIDI pressure discontinuity')
  assert(stats.raw>1&&stats.guarded>.98&&stats.guarded<.986)
}finally{await browser.close();site.close()}
