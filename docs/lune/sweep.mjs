// Offline measurement only. The reference checkout must be the retired Lune II Live revision.
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {gestures} from './gestures.mjs'

const [ref,cache,mode]=process.argv.slice(2)
assert.ok(ref&&cache,'Run verify.py to supply the Live archive and temporary audio folder')
const physical=path.resolve(import.meta.dirname,'../../src/audio')
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']})
const rate=48000,extended=mode==='--extended'
const trials=extended?gestures():null
console.log('Chrome',browser.version())
try{
 const page=await browser.newPage({viewport:{width:1440,height:900}})
 await page.route('**/*',route=>{
  const url=new URL(route.request().url())
  if(url.hostname!=='localhost')return route.abort()
  const file=url.pathname.slice(1)
  if(!file)return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Dry pedal sweep</title>'})
  if(/^src\/(action|audio)\/[a-z-]+\.mjs$/.test(file))return route.fulfill({path:path.join(ref,file),contentType:'text/javascript'})
  if(/^lune\/(layers\.json|hall\.wav|keys-[0-9]+\.mp3)$/.test(file))return route.fulfill({path:path.join(ref,'assets',file)})
  if(/^decoded-[0-4]$/.test(file)&&route.request().method()==='POST'){
   fs.appendFileSync(path.join(cache,file),route.request().postDataBuffer())
   return route.fulfill({body:'ok'})
  }
  return route.abort()
 })
 page.on('console',m=>console.log(m.text()))
 await page.goto('http://localhost/')
 const rows=await page.evaluate(async ({rate,trials})=>{
  const {loadBank}=await import('/src/audio/lune-assets.mjs')
  const {LuneSampler,scoreNotes}=await import('/src/audio/lune-sampler.mjs')
  const {lastDamped,strike}=await import('/src/action/action.mjs')
  const bank=await loadBank()
  // Preserve Chrome's decoded stereo layers for the separate held-key test.
  if(bank.layers.length!==5||lastDamped!==91)throw Error('Expected desktop Live')
  for(const [j,{buffer,keys}] of bank.layers.entries()){
   if(buffer.sampleRate!==24000||keys[0].offset!==0)throw Error('Unexpected decoder clock or delay')
   const left=buffer.getChannelData(0),right=buffer.getChannelData(1)
   for(let start=0;start<buffer.length;start+=524288){
    const n=Math.min(524288,buffer.length-start),data=new Float32Array(n*2)
    for(let i=0;i<n;i++){
     data[i*2]=left[start+i]
     data[i*2+1]=right[start+i]
    }
    const res=await fetch('/decoded-'+j,{method:'POST',body:data})
    if(!res.ok)throw Error('Could not save decoded layer')
   }
  }
  const jobs=trials??bank.layers.flatMap(({keys})=>keys.map(({velocity:v},i)=>({key:i+21,v,lift:650})))
  const results=[]
  async function measure({key,v,lift,set}){
   const when=lift/1000
   const song={events:[[0,3,64,1],[0,1,key,strike(key,v).speed],[.3,2,key,0],[when,3,64,0]]}
   const held={64:.1}
   const notes=scoreNotes(song,held),note=notes[0],damped=+(key<=lastDamped)
   if(notes.length!==1||note.v!==v||note.end!==(damped?when:undefined))throw Error('Unexpected pedal state')
   const ctx=new OfflineAudioContext(2,(lift+300)*48,rate)
   const p=new LuneSampler(ctx,ctx.destination,bank)
   p.adjust({mix:0});p.go(song,0,0,held,notes)
   const buffer=await ctx.startRendering()
   const a=buffer.getChannelData(0),b=buffer.getChannelData(1)
   const levels=[]
   let start=(lift-80)*48
   for(const ms of [0,40,120,300]){
    const stop=(lift+ms)*48
    let e=0
    for(let i=start;i<stop;i++)e+=a[i]**2+b[i]**2
    levels.push(10*Math.log10(e/(2*(stop-start))))
    start=stop
   }
   return {key,v,damped,levels,lift,set}
  }
  for(let i=0;i<jobs.length;i+=4){
   results.push(...await Promise.all(jobs.slice(i,i+4).map(measure)))
   if(results.length%440===0)console.log('Measured',results.length)
  }
  return results
 },{rate,trials})
 assert.equal(rows.length,extended?8216:440)
 const {instance:{exports:w}}=await WebAssembly.instantiate(fs.readFileSync(path.join(physical,'lune.wasm')),{env:Math})
 const params=fs.readFileSync(path.join(physical,'lune.bin'))
 assert.equal(params.length,w.parameterBytes())
 new Uint8Array(w.memory.buffer,w.params(),params.length).set(params)
 const mem=new Float32Array(w.memory.buffer)
 w.init(rate);w.space(0)
 const header='key,v,damped,pre_live_dbfs,pre_model_dbfs,live0,live1,live2,model0,model1,model2,delta0,delta1,delta2'
 const csv=[header],all=['set,lift,'+header]
 for(const {key,v,damped,levels:x,lift,set} of rows){
  w.reset();w.event(3,64,1);w.event(1,key,v)
  const y=[]
  let t=0
  for(const stop of [300,lift-80,lift,lift+40,lift+120,lift+300]){
   const start=t
   let e=0
   while(t<stop*48){
    const n=Math.min(stop*48-t,128),p=w.render(n)>>>2
    for(let i=0;i<2*n;i++)e+=mem[p+i]**2
    t+=n
   }
   if(stop===300)w.event(2,key,0)
   if(stop===lift)w.event(3,64,.1) // Match Live’s held sustain depth.
   if(stop>lift-80)y.push(10*Math.log10(e/(2*(t-start))))
  }
  assert.ok(x.concat(y).every(Number.isFinite))
  const rel=d=>d.slice(1).map(z=>z-d[0])
  const a=rel(x),b=rel(y)
  const line=[key,v,damped,...[x[0],y[0],...a,...b,...a.map((z,i)=>b[i]-z)].map(x=>x.toFixed(7))].join(',')
  if(lift===650&&[18,44,68,91,115].includes(v))csv.push(line)
  if(extended)all.push([set,lift,line].join(','))
 }
 assert.equal(csv.length,441)
 if(extended){
  fs.writeFileSync(path.join(cache,'gestures.csv'),all.join('\n')+'\n')
 }
 fs.writeFileSync(path.join(cache,'pedals.csv'),csv.join('\n')+'\n')
 // Fresh strikes with the key held through the end of its reference layer.
 const data=JSON.parse(fs.readFileSync(path.join(ref,'assets/lune/layers.json')))
 for(const [j,layer] of data.entries())for(const [i,key] of layer.entries()){
  w.reset()
  w.event(1,i+21,key.velocity)
  const frames=Math.round(key.duration*rate),out=new Float32Array(2*frames)
  for(let t=0;t<frames;t+=128){
   const n=Math.min(128,frames-t),at=w.render(n)>>>2
   out.set(mem.subarray(at,at+2*n),t*2)
  }
  fs.writeFileSync(path.join(cache,'note-'+j+'-'+i),out)
 }
}finally{await browser.close()}
