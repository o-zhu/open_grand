import {muteOutput} from './silent.mjs'
// Test the static site through the same public surfaces as a listener.
// Run after node tools/read-scores.mjs and npm run build.
import {chromium,webkit} from 'playwright-core'
import fs from 'node:fs'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {server} from '../tools/serve.mjs'
import {offline} from '../src/audio/offline.mjs'
import {scale,blows} from '../src/audio/scale.mjs'
import {plan,concertPreset as settings} from '../src/audio/sequence.mjs'
import {writeMidi} from 'midi-file'
import {readMidi} from '../src/score/midi.mjs'
import {studies,chords} from '../src/audio/examples.mjs'
import {laboratory} from '../src/audio/analysis.mjs'
const calibration=JSON.parse(fs.readFileSync('dist/calibration.json'))
const apple=process.argv.includes('--webkit')
const tag=apple?'webkit':'chrome'
const portable=process.argv.includes('--portable')?pathToFileURL('outputs/Open Grand.html'):null
const dir='private/qa/lab-'+(portable?'portable-':'')+tag
fs.mkdirSync(dir,{recursive:true})
const site=server()
if(!portable)await new Promise(resolve=>site.listen(0,'127.0.0.1',resolve))
const origin=portable?null:'http://127.0.0.1:'+site.address().port
const browser=await (apple?webkit.launch():chromium.launch({channel:'chrome'}))
const issues=[]
const digest=buffer=>createHash('sha256').update(Buffer.from(buffer)).digest('hex')
const results={engine:tag,version:browser.version(),sizes:[],exports:[],issues}
const module=new WebAssembly.Module(fs.readFileSync('dist/mechanism.wasm'))
const lune={code:new WebAssembly.Module(fs.readFileSync('dist/lune.wasm')),
  parameters:Uint8Array.from(fs.readFileSync('dist/lune.bin')).buffer,blows}
laboratory(module).voicing(settings.voice)
async function open(width){
  const mobile=width<720
  const ctx=await browser.newContext({viewport:{width,height:mobile?844:965},hasTouch:mobile,isMobile:mobile,acceptDownloads:true,serviceWorkers:'block'})
  await muteOutput(ctx)
  const p=await ctx.newPage()
  p.on('pageerror',e=>issues.push(e.message))
  p.on('console',e=>{if(e.type()==='error')issues.push(e.text().slice(0,160))})
  await ctx.route('**/*',r=>{
    const u=new URL(r.request().url())
    if(u.pathname.startsWith('/lune/')){issues.push(u.pathname);return r.abort()}
    if(portable&&(u.protocol==='blob:'||u.protocol==='file:'&&u.pathname===portable.pathname))return r.continue()
    if(u.origin===origin||u.protocol==='data:')return r.continue()
    issues.push(u.origin);return r.abort()
  })
  p.setDefaultTimeout(15000)
  // Only full offline navigations need time to parse the embedded concert.
  if(portable&&apple)p.setDefaultNavigationTimeout(120000)
  return {ctx,p}
}
async function lab(width){
  const {ctx,p}=await open(width)
  const btn=id=>p.locator(id).click()
  const wait=()=>p.locator('#scope[aria-busy="false"]').waitFor()
  await p.goto((portable?portable.href+'?inside=1&':origin+'/methods.html?')+'example=bells&show=flight')
  await wait()
  assert.equal(await p.locator('#which option').count(),88+Object.keys(studies).length+Object.keys(chords).length)
  assert.match(await p.locator('#guide').textContent(),/5 hammers/)
  const picture=async k=>{
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'horizontal overflow at '+width)
    await p.screenshot({path:dir+'/'+width+'-'+k+'.png'})
    const pixels=await p.locator('#wave').evaluate(e=>{
      const c=e.getContext('2d')
      return new Set(new Uint32Array(c.getImageData(0,0,e.width,e.height).data.buffer)).size
    })
    assert(pixels>8)
  }
  await picture('flight')
  await p.selectOption('#which','debussy')
  await wait()
  assert.match(await p.locator('#guide').textContent(),/Clair de lune.*7 hammers/)
  await p.selectOption('#which','bells')
  await wait()
  await p.keyboard.press('Escape')
  await btn('#strike')
  await p.locator('#strike.on').waitFor()
  await p.keyboard.press('Escape')
  await wait()
  await btn('[data-plot="spectrum"]')
  await wait()
  await picture('spectrum')
  for(const kind of ['raw','fit','warm']){
    await btn('#'+kind)
    await wait()
    assert.equal(await p.locator('#'+kind).getAttribute('aria-pressed'),'true')
    assert.equal(await p.locator('#strike').isDisabled(),false)
    assert(Number.parseFloat(await p.locator('#contact').textContent())>.2)
  }
  for(let k=0;k<=4;k++){
    await btn('[data-track="'+k+'"]')
    await wait()
    assert.match(await p.locator('#gain').textContent(),/dB relative/)
  }
  await p.selectOption('#which','ab4')
  await wait()
  assert.match(await p.locator('#guide').textContent(),/Five strikes on A♭4/)
  await p.selectOption('#which','21')
  await wait()
  assert(await p.locator('#strike').isDisabled())
  await btn('[data-track="all"]')
  await p.selectOption('#which','55')
  await btn('[data-plot="wave"]')
  await wait()
  const shots=new Set()
  for(const depth of ['0','0.5','1']){
    await btn('[data-depth="'+depth+'"]')
    await wait()
    assert(!await p.locator('#strike').isDisabled())
    shots.add(digest(await p.locator('#wave').evaluate(c=>c.toDataURL())))
    if(depth==='0.5')await picture('half')
  }
  assert.equal(shots.size,3)
  await p.selectOption('#which','108')
  await p.keyboard.press('Escape')
  await wait()
  assert.equal(await p.locator('#strike').getAttribute('aria-label'),'Play selected sound')
  await p.locator('#touch').fill('1')
  await p.keyboard.press('Escape')
  await wait()
  assert.equal(await p.locator('#touch').inputValue(),'1')
  await btn('#strike');await wait()
  assert((await p.locator('#strike').getAttribute('class')||'').includes('on'))
  await p.keyboard.press('Escape')
  for(const subset of ['combined','soft','strong','train','all']){
    await p.selectOption('#subset',subset)
    for(const mic of ['fit','stage','near','harp']){
      await p.selectOption('#microphone',mic)
      const data=calibration.sets[subset]
      const number=await p.locator('.result span').allTextContents()
      assert.equal(number.length,12)
      assert.equal(number[1],data[mic].cents.median.toFixed(2)+' cents')
      assert.match(await p.locator('#resultText').textContent(),new RegExp('these '+data.n+' strikes'))
    }
  }
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
  if(portable&&width>1000){
    for(const file of ['calibration.json','licenses.txt']){
      const [copy]=await Promise.all([p.waitForEvent('download'),btn('a[download="'+file+'"]')])
      assert.deepEqual(fs.readFileSync(await copy.path()),fs.readFileSync('dist/'+file))
    }
    await Promise.all([
      p.waitForURL(/inside=1&example=30/),
      btn('a[href="?inside=1&example=30&voice=fit&show=spectrum"]')
    ])
    await wait()
    assert.equal(await p.locator('#which').inputValue(),'30')
    await Promise.all([
      p.waitForURL(/piece=bells&t=26&view=score/),
      btn('a[href="?piece=bells&t=26&view=score"]')
    ])
    await p.waitForSelector('#sheet [role=region]')
    assert.equal(await p.locator('#title').innerText(),'Vesper Bells')
  }
  results.sizes.push(width)
  await ctx.close()
}
async function download(){
  const {p,ctx}=await open(1350)
  await p.goto((portable?.href??origin+'/')+'?engine=physical&piece=bells')
  await p.locator('#title').filter({hasText:'Vesper Bells'}).waitFor()
  await p.click('#sound')
  assert.equal(await p.textContent('output#engine'),'Lune Physical')
  const exportWav=async(label,events,duration,held={64:settings.sustain},value=settings)=>{
    const [item]=await Promise.all([p.waitForEvent('download',{timeout:90000}),p.click('#save')])
    const path=dir+'/'+label+'.wav'
    await item.saveAs(path)
    await p.locator('#save').filter({hasText:'Export WAV'}).waitFor()
    const file=fs.readFileSync(path)
    const {buffer}=offline({module,scale,lune,events,duration:duration+5,value,held})
    const record={label,bytes:file.length,sha256:digest(file),node:digest(buffer)}
    const ref=Buffer.from(buffer)
    assert.equal(file.length,ref.length)
    let peak=0,total=0
    for(let i=44;i<file.length;i+=2){
      const q=file.readInt16LE(i)-ref.readInt16LE(i)
      peak=Math.max(peak,Math.abs(q));total+=q*q
    }
    record.maxLsb=peak
    record.rmsLsb=Math.sqrt(total*2/(file.length-44))
    results.exports.push(record)
    console.log(record)
    assert(peak<=1&&record.rmsLsb<.02)
  }
  const bells=plan(JSON.parse(fs.readFileSync('private/lab/bells.json')))
  await exportWav('bells',bells.events,bells.duration)
  // Keep the manual floor below CC64=40 so the half-pedal release is
  // audible. A floor of 50% lifts the dampers throughout this fixture.
  await p.locator('#sustainDepth').fill('20')
  await p.locator('#depthValue').filter({hasText:'20%'}).waitFor()
  await p.screenshot({path:dir+'/settings.png'})
  await p.click('#settings [data-close]')
  const bytes=writeMidi({header:{format:0,ticksPerBeat:480},tracks:[[
    {type:'controller',deltaTime:0,controllerType:64,value:69,channel:0},
    {type:'noteOn',channel:0,deltaTime:0,noteNumber:55,velocity:88},
    {type:'noteOff',channel:0,deltaTime:240,noteNumber:55,velocity:0},
    {type:'controller',deltaTime:600,controllerType:64,value:40,channel:0},
    {type:'controller',deltaTime:500,controllerType:64,value:0,channel:0},
    {type:'endOfTrack',deltaTime:0}
  ]]})
  await p.locator('#file').setInputFiles({name:'Depth.mid',mimeType:'audio/midi',buffer:Buffer.from(bytes)})
  await p.locator('#title').filter({hasText:'Depth'}).waitFor()
  await p.click('#sound')
  const midi=readMidi(bytes,'Depth')
  for(const continuous of [false,true]){
    if(continuous)await p.locator('#continuous').check()
    const song=plan(midi,1,continuous)
    await exportWav(continuous?'continuous':'switch',song.events,song.duration,{64:.2})
  }
  assert.notEqual(results.exports.at(-1).sha256,results.exports.at(-2).sha256)
  const continuous=plan(midi,1,true)
  // A full bright setting moves velocity 88 into the highest hammer layer.
  for(const [control,options] of [['voice',{voice:1}],['actionNoise',{voice:1,mechanical:1}]]){
    await p.locator('#'+control).fill('100')
    await exportWav(control,continuous.events,continuous.duration,{64:.2},{...settings,...options})
    assert.notEqual(results.exports.at(-1).sha256,results.exports.at(-2).sha256)
  }
  await p.click('#defaults')
  await p.click('#soft')
  const switched=plan(midi)
  for(const concert of [false,true]){
    const stop=concert?'concert':'factory'
    await p.selectOption('#stopType',stop)
    await exportWav(stop,switched.events,switched.duration,{64:settings.sustain,67:1},{...settings,concert})
  }
  assert.notEqual(results.exports.at(-1).sha256,results.exports.at(-2).sha256)
  await p.click('#defaults')
  assert.equal(await p.textContent('output#engine'),'Lune Physical')
  assert.equal(await p.locator('#voiceValue').textContent(),'Lune Physical')
  assert.equal(await p.locator('#sustainDepth').inputValue(),String(100*settings.sustain))
  assert.equal(await p.locator('#room').inputValue(),String(100*settings.mix))
  assert.equal(await p.locator('#continuous').isChecked(),false)
  await ctx.close()
}
try{
  for(const width of [1440,390,320])await lab(width)
  await download()
  assert.deepEqual(issues,[])
  console.log('Passed',results.version,results.sizes)
}finally{
  fs.writeFileSync(dir+'/report.json',JSON.stringify(results,null,2)+'\n')
  await browser.close()
  if(!portable)site.close()
}
