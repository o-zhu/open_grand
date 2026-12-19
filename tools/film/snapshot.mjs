// npm run scores && node tools/film/snapshot.mjs bach 170.334875
// Use the full performance, even after the point where the trailer ends.
import {mkdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import {repertoire} from '../../src/score/score.mjs'
import {capture,magnitude} from './plate-samples.mjs'
import {performanceAtSource} from './source.mjs'

const [piece,seconds]=process.argv.slice(2)
const ids=repertoire.map(x=>x.id)
const t=Math.round(Number(seconds)*8000)/8000
if(!ids.includes(piece)||!Number.isFinite(t)||t<=0){
  throw Error('Use node tools/film/snapshot.mjs <piece> <seconds>. Pieces: '+ids.join(', '))
}
const song=performanceAtSource(piece)
if(t>song.duration)throw Error('Time must be within the full performance ('+song.duration+' s)')
const at=capture(song,Math.max(0,Math.floor(t-.024)),Math.ceil(t))
const {values,ceiling}=magnitude(at,t)
if(!values.some(v=>v>0))throw Error('The soundboard is still at this time')

// Use the same 700 ms contact lights as the live view.
const latest=new Map(),contacts=[]
for(const note of song.strokes){
  if(note.start>t)break
  latest.set(note.midi,note)
}
for(const [midi,note] of Array.from(latest).reverse()){
  const age=t-note.time
  if(age>=0&&age<=.7)contacts.push([midi,Math.min(1,(note.velocity||60)/90)*Math.exp(-5*age)])
}
const name='outputs/board/'+piece+'-'+t.toFixed(6)
mkdirSync('outputs/board',{recursive:true})
const js=await build({entryPoints:['src/board/live-paint.mjs'],bundle:true,format:'iife',
  globalName:'board',write:false})
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']})
try{
  const page=await browser.newPage({deviceScaleFactor:2})
  await page.setContent('<style>body{margin:0}canvas{width:100vw;height:100vh;display:block}</style><canvas></canvas>')
  await page.addScriptTag({content:js.outputFiles[0].text})
  for(const [width,height,orientation] of [[1800,1230,'wide'],[1200,1536,'portrait']]){
    await page.setViewportSize({width,height})
    await page.evaluate(({samples,gain,contacts})=>{
      const paint=board.livePaint(document.querySelector('canvas'),36)
      paint.resize()
      paint.draw(Float32Array.from(samples),gain,false,contacts,null)
    },{samples:Array.from(values),gain:1/ceiling,contacts})
    await page.screenshot({path:name+'-'+orientation+'-alpha.png',omitBackground:true})
  }
  // Match the background behind the right-hand panel in the piano view.
  await page.addStyleTag({content:`body{
    background:
      radial-gradient(ellipse at 54% 48%,#110f0d94,transparent 73%),
      radial-gradient(ellipse at 42% 63%,#926b50a6,#51382c8c 31%,#2118135c 61%,transparent 80%) right / 270.27% 100%,
      radial-gradient(ellipse at 50% 52%,#48332a,#211b18 54%,#100e0d 94%) right / 270.27% 100%}`})
  await page.screenshot({path:name+'-portrait.png'})
  const digest=createHash('sha256').update(values).digest('hex')
  console.log(name+' · portrait, portrait with alpha and wide with alpha')
  console.log('Float32 displacement magnitude SHA-256',digest)
}finally{await browser.close()}
