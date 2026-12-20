import {muteOutput} from './silent.mjs'
// Decode each exported file independently using Web Audio. npm run build first.
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {readFileSync,mkdirSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {chromium,webkit} from 'playwright-core'
import {writeMidi} from 'midi-file'
import {server} from '../tools/serve.mjs'
const site=server().listen(0,'127.0.0.1')
await once(site,'listening')
const safari=process.argv.includes('--webkit'),portable=process.argv.includes('--portable')
const browser=safari?await webkit.launch():await chromium.launch({channel:'chrome'})
const dir='private/qa/flac-'+(safari?'webkit':'chrome')+(portable?'-offline':'')
mkdirSync(dir,{recursive:true})
try{
  const p=await browser.newPage({acceptDownloads:true,viewport:{width:1440,height:900}})
  await muteOutput(p)
  p.setDefaultTimeout(60000)
  if(portable)p.setDefaultNavigationTimeout(120000)
  const errors=[]
  p.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/lune/'))errors.push(r.url())})
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,175))})
  const url=portable?pathToFileURL('outputs/Open Grand.html').href:'http://127.0.0.1:'+site.address().port+'/'
  await p.goto(url+'?piece=chopin')
  await p.waitForSelector('#play:enabled')
  const click=id=>p.click('#'+id)
  async function download(id,name){
    const downloading=p.waitForEvent('download')
    await click(id)
    const file=await downloading
    assert(file.suggestedFilename().endsWith('.'+name.split('.').pop()))
    await file.saveAs(dir+'/'+name)
    return readFileSync(dir+'/'+name)
  }
  if(!safari&&!portable){
    assert.equal(await p.textContent('output#engine'),'Lune Physical')
    const track=await download('flac','chopin.flac')
    assert.equal(track.toString('ascii',0,4),'fLaC')
    assert.equal(track.readUInt32BE(22),6155664)
    console.log('Full Chopin performance',track.length)
  }
  const midi=writeMidi({header:{format:0,numTracks:1,ticksPerBeat:480},tracks:[[
    {deltaTime:0,type:'noteOn',channel:0,noteNumber:60,velocity:84},
    {deltaTime:960,type:'noteOff',channel:0,noteNumber:60,velocity:0},
    {deltaTime:0,type:'endOfTrack'}
  ]]})
  const choosing=p.waitForEvent('filechooser')
  await click('import')
  await (await choosing).setFiles({name:'Tone.mid',mimeType:'audio/midi',buffer:Buffer.from(midi)})
  await p.waitForFunction(()=>document.getElementById('title').textContent==='Tone')
  const tracks=[]
  for(const room of ['concert','dry']){
    if(room==='dry'){
      await click('sound')
      await p.selectOption('#venue','dry')
      await click('sound')
    }
    const flac=await download('flac',room+'.flac')
    assert.equal(flac.toString('ascii',0,4),'fLaC')
    assert.equal((flac.readUInt32BE(18)>>>4&31)+1,24)
    await click('sound')
    const wav=await download('save',room+'.wav')
    await click('sound')
    const result=await p.evaluate(async encoded=>{
      const ctx=new OfflineAudioContext(2,1,48000)
      const [a,b]=await Promise.all(encoded.map(s=>ctx.decodeAudioData(Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer)))
      let peak=0,error=0
      for(let k=0;k<2;k++){
        const x=a.getChannelData(k),y=b.getChannelData(k)
        for(let i=0;i<x.length;i++){
          peak=Math.max(peak,Math.abs(x[i]))
          error=Math.max(error,Math.abs(x[i]-y[i]))
        }
      }
      return {frames:a.length,wav:b.length,peak,error}
    },[flac,wav].map(buf=>buf.toString('base64')))
    console.log(room,result)
    tracks.push(flac)
    assert.equal(result.frames,6*48000)
    assert.equal(result.frames,result.wav)
    assert(result.peak>.5&&result.error<.00005)
  }
  assert(!tracks[0].equals(tracks[1]),'Dry and concert exports should differ')
  assert.deepEqual(errors,[])
}finally{await browser.close();site.close()}
