import {muteOutput} from './silent.mjs'
// End-to-end tests of a prebuilt, unmodified dist. No app imports or test hooks.
// node tests/site.mjs        (installed Chrome)
// node tests/site.mjs --webkit  (matching Playwright WebKit installation)
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdirSync, readdirSync, readFileSync, writeFileSync} from 'node:fs'
import {createServer} from 'node:http'
import {extname} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {chromium, webkit} from 'playwright-core'
import {strToU8, zipSync} from 'fflate'
import {writeMidi} from 'midi-file'

process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const useWebKit=process.argv.includes('--webkit')
const portable=process.argv.includes('--portable')?pathToFileURL('outputs/Open Grand.html'):null
const output='private/integration/'+(portable?'portable-':'')+(useWebKit?'webkit':'chrome')
mkdirSync(output,{recursive:true})
const digest=b=>createHash('sha256').update(b).digest('hex')

// Freeze a small release in memory. Later rebuilds cannot mix JavaScript,
// WebAssembly and score assets between the desktop and phone-sized passes.
const files=new Map()
for(const item of readdirSync('dist',{recursive:true,withFileTypes:true})){
  if(!item.isFile()||item.name.startsWith('.'))continue
  const file=item.parentPath+'/'+item.name
  files.set(file.slice('dist'.length),readFileSync(file))
}
for(const f of ['/index.html','/app.js','/worklet.js','/lune.bin','/lune.wasm','/mechanism.wasm','/physical.wasm']){
  assert(files.has(f),'Missing '+f+'. Build the site before testing.')
}
assert(![...files.keys()].some(f=>f.startsWith('/lune/')),'Retired bank assets in release')
const report={started:new Date().toISOString(),sha256:Object.fromEntries([...files].map(([f,b])=>[f,digest(b)])),runs:[]}
if(portable)report.portable=digest(readFileSync(portable))
const mime={'.js':'text/javascript','.html':'text/html','.css':'text/css','.wasm':'application/wasm',
  '.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2','.txt':'text/plain','.json':'application/json'}
const server=createServer((req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname
  const file=path==='/'?'/index.html':path
  const data=files.get(file)
  if(!data||req.method!=='GET'){res.writeHead(404);res.end();return}
  res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream',
    'Content-Length':data.length,'Cache-Control':'no-store'})
  res.end(data)
})

function fixture(title){
  const notes=['C','E','G','D'].map(step=>'<note><pitch><step>'+step+'</step><octave>4</octave></pitch>'+
    '<duration>1</duration><type>quarter</type></note>').join('')
  return strToU8(`<?xml version="1.0" encoding="UTF-8"?>
    <score-partwise version="4.0"><work><work-title>${title}</work-title></work>
    <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
    <part id="P1"><measure number="1"><attributes><divisions>1</divisions>
    <key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time>
    <clef><sign>G</sign><line>2</line></clef></attributes>
    <direction><direction-type><words>Andante</words></direction-type><sound tempo="120"/></direction>
    ${notes}</measure></part></score-partwise>`)
}
const mxl=zipSync({
  'META-INF/container.xml':strToU8('<container><rootfiles><rootfile full-path="music/study.musicxml"/></rootfiles></container>'),
  'other.xml':strToU8('<metadata/>'), // the manifest must select the score
  'music/study.musicxml':fixture('Zipped study')
})
const midi=writeMidi({header:{format:0,numTracks:1,ticksPerBeat:480},tracks:[[
  {deltaTime:0,type:'setTempo',microsecondsPerBeat:500000},
  ...[43,64,71,79].flatMap(noteNumber=>[
    {deltaTime:0,type:'noteOn',channel:0,noteNumber,velocity:85},
    {deltaTime:480,type:'noteOff',channel:0,noteNumber,velocity:0}]),
  {deltaTime:0,type:'endOfTrack'}
]]})

// The MIDI fixture lasts exactly 2 s. The Lune Physical solver adds 5 s of release.
function inspectWave(bytes){
  assert.equal(bytes.toString('ascii',0,4),'RIFF')
  assert.equal(bytes.readUInt32LE(4),bytes.length-8)
  assert.equal(bytes.toString('ascii',8,16),'WAVEfmt ')
  assert.equal(bytes.readUInt32LE(16),16)
  assert.equal(bytes.readUInt16LE(20),1,'linear PCM')
  assert.equal(bytes.readUInt16LE(22),2,'stereo')
  const rate=bytes.readUInt32LE(24)
  assert.equal(rate,48000)
  assert.equal(bytes.readUInt32LE(28),rate*4)
  assert.equal(bytes.readUInt16LE(32),4)
  assert.equal(bytes.readUInt16LE(34),16)
  assert.equal(bytes.toString('ascii',36,40),'data')
  assert.equal(bytes.readUInt32LE(40),bytes.length-44)
  const frames=(bytes.length-44)/4
  assert(frames===7*rate,'unexpected Lune Physical WAV duration')
  let left=0,right=0,side=0,peak=0
  for(let i=44;i<bytes.length;i+=4){
    const l=bytes.readInt16LE(i)/32768,r=bytes.readInt16LE(i+2)/32768
    left+=l*l;right+=r*r;side+=(l-r)**2;peak=Math.max(peak,Math.abs(l),Math.abs(r))
  }
  const rms=[left,right,side].map(x=>Math.sqrt(x/frames))
  assert(rms[0]>.001&&rms[1]>.001&&rms[2]>.0001,'silent channel or dual mono')
  assert(peak<.9999,'clipped output')
  return {frames,rate,seconds:frames/rate,rms,peak,sha256:digest(bytes)}
}

async function exercise(browser,origin,mobile){
  const label=mobile?'mobile':'desktop'
  const viewport=mobile?{width:390,height:844}:{width:1440,height:900}
  const run={label,viewport,steps:[],errors:[],outbound:[]}
  report.runs.push(run)
  const step=name=>{run.steps.push(name);console.log(output,label,name)}
  const ctx=await browser.newContext({viewport,hasTouch:mobile,isMobile:mobile,acceptDownloads:true,
    serviceWorkers:'block',reducedMotion:'reduce'})
  await muteOutput(ctx)
  await ctx.route('**/*',r=>{
    const url=new URL(r.request().url())
    if(url.pathname.startsWith('/lune/')){run.errors.push(url.pathname);return r.abort()}
    if(portable&&(url.protocol==='blob:'||url.protocol==='file:'&&url.pathname===portable.pathname))return r.continue()
    if((url.origin===origin&&['http:','blob:'].includes(url.protocol))||url.protocol==='data:')return r.continue()
    run.outbound.push(url.origin);return r.abort()
  })
  await ctx.routeWebSocket('**/*',ws=>{run.outbound.push(new URL(ws.url()).origin);ws.close()})
  const page=await ctx.newPage()
  page.setDefaultTimeout(12000)
  if(portable&&useWebKit)page.setDefaultNavigationTimeout(120000)
  page.on('pageerror',e=>run.errors.push(e.message))
  page.on('console',e=>{if(e.type()==='error')run.errors.push(e.text().slice(0,400))})
  page.on('response',r=>{if(r.status()>=400)run.errors.push(r.status()+' '+r.url())})
  const loc=selector=>page.locator(selector)
  const click=selector=>mobile?loc(selector).tap():loc(selector).click()
  const visible=selector=>loc(selector).first().waitFor({state:'visible'})
  const text=id=>loc('#'+id).innerText()
  const time=async()=>Number(await loc('#seek').inputValue())
  const duration=async()=>Number(await loc('#seek').getAttribute('max'))
  const capture=name=>page.screenshot({path:output+'/'+label+'-'+name+'.png'})
  // Read the browser's composited pixels. WebGL is free to discard the
  // back buffer after a frame, so direct canvas reads can return black.
  async function stageImage(){
    const png=await loc('#stage').screenshot()
    return page.evaluate(async data=>{
      const img=new Image();img.src='data:image/png;base64,'+data;await img.decode()
      const tiny=document.createElement('canvas')
      tiny.width=96;tiny.height=48
      const surface=tiny.getContext('2d')
      surface.drawImage(img,0,0,96,48)
      return Array.from(surface.getImageData(0,0,96,48).data)
    },png.toString('base64'))
  }
  const distance=(a,b)=>a.reduce((sum,x,i)=>sum+Math.abs(x-b[i]),0)/a.length
  const settle=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
  async function tab(view){
    await click('nav [data-view="'+view+'"]')
    await visible('body[data-view="'+view+'"] nav [aria-pressed=true]')
  }
  async function camera(name){
    await click('#camera')
    const choice=loc('#views').getByRole('button',{name,exact:true})
    if(mobile)await choice.tap();else await choice.click()
    assert.equal(await text('shot'),name)
    await settle()
  }
  async function upload(name,bytes,title){
    const [file]=await Promise.all([page.waitForEvent('filechooser'),click('#import')])
    await file.setFiles({name,mimeType:'application/octet-stream',buffer:Buffer.from(bytes)})
    if(title){
      await page.waitForFunction(t=>document.getElementById('title').textContent===t,title)
      await visible('body[data-view=score] #sheet')
    }
  }
  async function play(){
    const start=await time()
    await click('#play')
    await visible('body[data-playing=true] #play[aria-label=Pause]')
    await page.waitForFunction(t=>Number(document.getElementById('seek').value)>t+.38,start)
    run.audio=await loc('body').getAttribute('data-audio')
    assert(['worklet','compatibility'].includes(run.audio))
    if(portable)assert.equal(run.audio,'worklet')
  }
  async function pause(){
    await click('#play')
    await visible('body[data-playing=false] #play[aria-label=Play]')
    const t=await time()
    await page.waitForTimeout(260) // Real elapsed time is the property under test.
    assert.equal(await time(),t,'transport advanced while paused')
  }
  try{
    step('startup')
    await page.goto(portable?.href??origin+'/')
    await visible('body[data-scene=ready] #play:enabled')
    assert.equal(await text('title'),'Clair de lune')
    assert((await duration())>240)
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
    await capture('grand')
    if(mobile){
      step('narrow layout and rotation')
      await page.evaluate(()=>document.fonts.ready.then(()=>true))
      await settle()
      const portrait=await stageImage()
      for(const [width,height] of [[300,675],[485,340],[568,320],[viewport.width,viewport.height]]){
        await page.setViewportSize({width,height})
        await settle()
        const layout=await page.evaluate(()=>{
          const box=s=>document.querySelector(s).getBoundingClientRect()
          const h=box('header'),b=box('#brand'),r=box('header .right'),n=box('header nav')
          const overlap=(a,b)=>a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom
          const c=document.getElementById('stage')
          return {
            overlap:overlap(b,r)||overlap(b,n)||overlap(n,r),
            spill:Math.max(n.bottom,b.bottom,r.bottom)>h.bottom+1||document.body.scrollWidth>innerWidth+1,
            aspect:Math.abs(c.width/c.height-c.clientWidth/c.clientHeight)
          }
        })
        assert(!layout.overlap&&!layout.spill&&layout.aspect<.02,'rotation at '+width+': '+JSON.stringify(layout))
      }
      const back=distance(portrait,await stageImage())
      assert(back<.25,'rotation did not restore the piano')
      run.rotation=back
    }
    if(!mobile){
      step('soundboard before audio')
      await tab('board')
      await click('#board .follow')
      await visible('#board #distribution')
      await loc('#board').getByText(/Mode energy.*silent/).waitFor()
      assert.match(await loc('#board .explain').innerText(),/simulated/i)
      await tab('piano')
    }

    step('transport')
    await play()
    await pause()
    run.firstPause=await time()
    const seek=loc('#seek'),box=await seek.boundingBox()
    if(mobile)await seek.tap({position:{x:box.width*.32,y:box.height/2}})
    else await seek.click({position:{x:box.width*.32,y:box.height/2}})
    const before=await time(),length=await duration()
    assert(Math.abs(before/length-.32)<.045,'seek did not follow the timeline')
    step('tempo, level and reset')
    await click('#sound')
    await loc('#room').fill('47')
    await loc('#venue').selectOption('dry')
    assert.equal(await text('roomValue'),'0%')
    await loc('#venue').selectOption('0')
    assert.equal(await text('roomValue'),'47%')
    await loc('#room').fill('0')
    assert.equal(await loc('#venue').inputValue(),'dry')
    await loc('#room').fill('30')
    assert.equal(await loc('#venue').inputValue(),'0')
    await loc('#voice').fill('50')
    assert.equal(await text('voiceValue'),'Brighter 50%')
    await loc('#actionNoise').fill('50')
    assert.equal(await text('actionNoiseValue'),'50%')
    await loc('#tempo').press('ArrowLeft')
    assert.equal(await text('tempoValue'),'95%')
    assert(Math.abs((await duration())*.95-length)<.015)
    assert(Math.abs((await time())*.95-before)<.03,'retiming lost the score position')
    if(mobile){
      await loc('#mobileVolume').press('ArrowLeft')
      assert.equal(await text('mobileVolumeValue'),'75%')
    }
    await click('#defaults')
    assert.equal(await text('tempoValue'),'100%')
    assert.equal(await text('voiceValue'),'Lune Physical')
    assert.equal(await loc('select#engine').count(),0)
    assert.equal(await loc('output#engine').textContent(),'Lune Physical')
    assert.equal(await text('roomValue'),'100%')
    assert.equal(await text('actionNoiseValue'),'0%')
    assert.equal(await text('depthValue'),'10%')
    assert.equal(await loc('#venue').inputValue(),'2')
    assert(Math.abs((await time())-before)<.03)
    await click('#settings [data-close]')
    step('live mid-phrase playback')
    await play()
    assert.equal(await loc('body').getAttribute('data-lune'),'physical')
    await pause()
    await click('#play')
    await click('#play')
    await visible('body[data-playing=false] #play[aria-label=Play]')
    assert.equal(await loc('body').getAttribute('data-seeking'),null)
    if(!mobile){
      await loc('#volume').press('ArrowLeft')
      assert.equal(await loc('#volume').inputValue(),'75')
      await click('#mute')
      assert.equal(await loc('#volume').inputValue(),'0')
      await click('#mute')
      assert.equal(await loc('#volume').inputValue(),'75')
    }
    step('library and score')
    await click('#library')
    const bach=loc('#pieces').getByRole('button',{name:/Prelude & Fugue in C minor/})
    if(mobile)await bach.tap();else await bach.click()
    await page.waitForFunction(()=>document.getElementById('composer').textContent==='J. S. Bach')
    assert.equal(await time(),0)
    await tab('score')
    const playing=loc('#sheet .open-grand-playing').first()
    await playing.waitFor({state:'visible'})
    const first=await playing.elementHandle()
    assert.equal(await first.evaluate(h=>getComputedStyle(h).fill),'rgb(163, 49, 50)')
    await play()
    await page.waitForFunction(h=>!h.classList.contains('open-grand-playing'),first)
    await visible('#sheet .open-grand-playing')
    await pause()
    await capture('score')
    if(!mobile){
      const t=await time()
      await loc('#sheet [role=region]').press('ArrowRight')
      assert((await time())>t,'notation did not seek forward')
      const region=loc('#sheet [role=region]'),rect=await region.boundingBox()
      const beforeClick=await time()
      await region.click({position:{x:rect.width*.82,y:rect.height*.5}})
      assert((await time())>beforeClick,'clicking later notation did not advance the transport')
    }
    await tab('piano')
    step('cameras, playable key and pedals')
    if(!mobile){
      await settle()
      const box=await loc('#stage').boundingBox()
      const base=await stageImage()
      await page.mouse.move(box.x+box.width*.42,box.y+box.height*.33)
      const size=()=>loc('#stage').evaluate(c=>[c.width,c.height])
      const before=await size()
      await page.mouse.down()
      await settle()
      assert.deepEqual(await size(),before,'press changed rendering scale')
      const press=distance(base,await stageImage())
      assert(press<.2,'press changed the stationary piano')
      await page.mouse.move(box.x+box.width*.56,box.y+box.height*.29,{steps:6})
      await settle()
      const held=await stageImage()
      await page.mouse.up();await settle()
      const after=await stageImage()
      assert.deepEqual(await size(),before,'release changed rendering scale')
      const orbit=distance(base,after),release=distance(held,after)
      assert(release<.2,'release changed the stationary piano')
      await click('#reset');await settle()
      const restored=distance(base,await stageImage())
      run.camera={orbit,restored,press,release}
      assert(orbit>2&&restored<orbit*.2,'orbit and reset did not restore the grand view')
    }
    step('lid positions and removal of the desk')
    for(const stop of ['short','closed','full']){
      await click('#lidControl')
      await visible('#lidControl[data-stop="'+stop+'"]')
      await settle()
    }
    await click('#camera')
    assert.deepEqual(await loc('#views section').evaluateAll(sections=>sections.map(s=>Array.from(s.querySelectorAll('button'),b=>b.textContent))),[
      ['Grand view','Underside','Keyboard','Pedals','Casters'],
      ['Iron plate','Tuning pins','Strings'],
      ['Full action','Hammer line','Trapwork','Pedal linkage','Damper levers'],
      ['Exploded view','Keybed','Soundboard face','Soundboard ribs','Braces']
    ])
    await click('#camera')
    for(const view of ['Underside','Grand view','Iron plate','Soundboard ribs']){
      await camera(view)
      assert.equal(await loc('#lidControl').isVisible(),view==='Grand view')
      if(!mobile)await capture(view.toLowerCase().replaceAll(' ','-'))
    }
    await camera('Keyboard')
    const canvas=loc('#stage'),rect=await canvas.boundingBox()
    const pos={x:rect.width*.51,y:rect.height*(mobile?.522:.57)}
    if(mobile)await canvas.tap({position:pos})
    else{
      const still=await stageImage()
      await page.mouse.move(rect.x+pos.x,rect.y+pos.y)
      await page.mouse.down();await settle()
      const held=await stageImage()
      await page.mouse.up()
      run.keyDelta=distance(held,still)
      assert(run.keyDelta>.02,'pressing a visible key did not change the scene')
    }
    await camera('Pedals')
    await click('#sound')
    for(const id of ['soft','hold','sustain']){
      await click('#'+id)
      await visible('#'+id+'[aria-pressed=true]')
    }
    await click('#settings [data-close]');await settle()
    await capture('pedals')
    await click('#sound');await click('#panic')
    for(const id of ['soft','hold','sustain'])assert.equal(await loc('#'+id).getAttribute('aria-pressed'),'false')
    if(!mobile){
      await camera('Exploded view');await capture('exploded')
      await click('#trace')
      await visible('#space[data-pose=pedalpath] #benchDepth')
      await click('#applyPedal')
      await page.waitForFunction(()=>document.getElementById('liftValue').value==='Lift 5.00 mm')
      assert.equal(await loc('#sustainDepth').inputValue(),'100')
      await click('#trace')
      await visible('#space[data-pose=backaction] #benchDepth')
      for(const [pct,mm] of [[50,'0.52'],[14,'0.00'],[0,'0.00']]){
        await loc('#benchDepth').fill(String(pct))
        await page.waitForFunction(v=>document.getElementById('liftValue').value==='Lift '+v+' mm',mm)
        assert.equal(await loc('#sustainDepth').inputValue(),String(pct))
      }
      await camera('Trapwork');await click('#reset')
      await tab('action')
      await page.keyboard.down('g')
      await page.waitForFunction(()=>document.getElementById('currentNote').textContent==='G4'&&
        /^10\.[01-3] mm/.test(document.getElementById('mechanics').textContent))
      await page.keyboard.up('g')
    }

    step('soundboard live energy')
    await tab('board')
    await visible('#board #chart')
    await loc('#board select').selectOption('39')
    await click('#board .follow')
    await visible('#board #distribution')
    await loc('#board #chart').press('Home')
    assert.equal(await loc('#board #chart').getAttribute('aria-valuenow'),'21')
    await click('#board #play')
    const live=loc('#board').getByText(/Mode energy.*[1-9]\d*%/)
    await live.waitFor()
    assert.notEqual(await loc('#board select').inputValue(),'39')
    assert.match(await loc('#board .explain').innerText(),/simulated/i)
    run.energy=await live.innerText()
    await capture('board')
    await click('#board [aria-label="Next mode"]')
    assert.equal(await loc('#board .follow').getAttribute('aria-pressed'),'false')
    assert(await loc('#board #distribution').isHidden())

    step('local imports')
    if(!mobile){
      await upload('study.musicxml',fixture('Plain study'),'Plain study')
      await visible('#sheet .open-grand-playing')
      await upload('container.mxl',mxl,'Zipped study')
      await visible('#sheet .open-grand-playing')
    }
    await upload('Four notes.mid',midi,'Four notes')
    await visible('#sheet canvas[aria-label^="Piano roll"]')
    assert.equal(await duration(),2)
    if(!mobile){
      await upload('broken.musicxml',strToU8('<score-partwise>'))
      await loc('#toast').filter({hasText:/Could not read the XML/}).waitFor()
      assert.equal(await text('title'),'Four notes')
      assert.equal(await duration(),2)
      await play();await pause()
      step('offline WAV download')
      await click('#mute')
      assert.equal(await loc('#volume').inputValue(),'0','listening gain should not set export gain')
      await click('#sound')
      const [download]=await Promise.all([page.waitForEvent('download',{timeout:30000}),click('#save')])
      assert.equal(download.suggestedFilename(),'Four notes - Open Grand.wav')
      const path=output+'/four-notes.wav'
      await download.saveAs(path)
      run.wave=inspectWave(readFileSync(path))
    }
    if(!mobile){
      await click('#settings [data-close]')
      await click('#about')
      await visible('#info[open]')
      if(portable){
        const [credits]=await Promise.all([page.waitForEvent('download'),click('#info a[download="NOTICE.txt"]')])
        assert.deepEqual(readFileSync(await credits.path()),files.get('/score/NOTICE.txt'))
        assert.equal(await loc('#info a[href="?inside=1"]').count(),2)
      }
      await click('#info [data-close]')
    }
    assert.deepEqual(run.errors,[])
    assert.deepEqual(run.outbound,[])
    run.passed=true
  }catch(e){
    run.failure=e.message
    run.status=await text('toast').catch(()=>'unavailable')
    await capture('failure').catch(()=>{})
    console.error('Failed',label,run.steps.at(-1),run.errors,run.status)
    throw e
  }finally{await ctx.close()}
}

if(!portable)await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const origin=portable?null:'http://127.0.0.1:'+server.address().port
let browser
try{
  browser=useWebKit?await webkit.launch():await chromium.launch({channel:'chrome'})
  report.browser=browser.version()
  for(const mobile of [false,true])await exercise(browser,origin,mobile)
  const page=await browser.newPage()
  await muteOutput(page)
  if(portable&&useWebKit)page.setDefaultNavigationTimeout(120000)
  try{
    const home=portable?.href??origin+'/'
    for(const [camera,pose,label] of [['ribs','ribs','Soundboard ribs'],['toString','grand','Grand view']]){
      await page.goto(home+'?camera='+camera)
      await page.waitForSelector('body[data-scene=ready] #stage')
      assert.equal(await page.locator('#space').getAttribute('data-pose'),pose)
      assert.equal(await page.locator('#shot').textContent(),label)
    }
    await page.goto(home+'?piece=bells&t=26&view=score&camera=casting&engine=physical')
    await page.waitForSelector('#sheet [role=region]')
    assert.equal(await page.locator('#space').getAttribute('data-pose'),'keys')
    assert.equal(await page.locator('#title').textContent(),'Vesper Bells')
    assert.equal(Number(await page.locator('#seek').inputValue()),26)
    assert.equal(await page.textContent('output#engine'),'Lune Physical')
    await page.click('#play')
    await page.waitForFunction(()=>document.body.dataset.seekMode==='prepared'&&+document.querySelector('#seek').value>26.4)
    await page.click('#play')
  }finally{await page.close()}
  console.log('Passed',report.browser,report.runs.map(({label,audio,energy,wave})=>({label,audio,energy,wave})))
}finally{
  writeFileSync(output+'/report.json',JSON.stringify(report,null,2)+'\n')
  await browser?.close()
  if(!portable)server.close()
}
