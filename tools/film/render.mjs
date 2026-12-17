// The anonymous server accepts only this film's render requests and is
// closed when the WebGL session ends. Raw frames never accumulate on disk.
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {randomUUID} from 'node:crypto'
import {readFileSync,writeFileSync,renameSync,mkdirSync} from 'node:fs'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import {cuts} from './cameras.mjs'
import {fps,duration,frames,tracks} from './timeline.mjs'

const [mode='proof',...test]=process.argv.slice(2)
assert(['proof','still','bench','movie'].includes(mode))
const dir='private/film'
mkdirSync(dir,{recursive:true})
mkdirSync('outputs',{recursive:true})
const asset=path=>readFileSync('dist/'+path)
const js=await build({entryPoints:['tools/film/studio.mjs'],write:false,bundle:true,format:'esm'})
const inputs=new Map([
  ['',['text/html','<!doctype html><html><meta charset="utf-8"><title>Open Grand</title><body></body></html>']],
  ['film.js',['text/javascript',js.outputFiles[0].contents]],
  ['scores',['application/json',JSON.stringify(tracks.map(t=>JSON.parse(readFileSync('private/lab/'+t.piece+'.json'))))]],
  ['grids',['application/octet-stream',Buffer.concat(tracks.map(t=>readFileSync(dir+'/'+t.piece+'.u16')))]]
])
for(const f of ['serif.woff2','sans.woff2','italic.woff2','physical.wasm','instrument/grand.bin','instrument/light.bin','instrument/rank.bin']){
  inputs.set(f,[f.endsWith('woff2')?'font/woff2':'application/octet-stream',asset(f)])
}
const portrait=process.env.ASPECT==='portrait'
const proof=mode==='proof',width=+(process.env.WIDTH||(proof?512:1920)),height=portrait?width*5/4:width*9/16
const config={width,height,fps,samples:+(process.env.SAMPLES||(proof?1:5)),supersample:+(process.env.SS||(proof?1.6:4/3)),lettering:!process.env.CLEAN}
const frameSize=width*height*4
assert(width%(portrait?8:32)===0&&width<=(portrait?2160:3840)&&config.samples>=1&&config.samples<=24&&config.supersample>=1)
let child,seq=0,failure,done,origin
const token='/'+randomUUID()+'/'
const srv=createServer(async(req,res)=>{
  if(!req.url.startsWith(token)||req.headers.host!==new URL(origin).host){res.writeHead(404);res.end();return}
  const file=req.url.slice(token.length)
  const item=inputs.get(file)
  if(req.method==='GET'&&item){
    res.writeHead(200,{'content-type':item[0],'cache-control':'no-store'})
    res.end(item[1]);return
  }
  if(req.method!=='POST'||req.headers.origin!==origin||file!=='frame/'+seq||+req.headers['content-length']!==frameSize){
    res.writeHead(404);res.end();return
  }
  try{
    let count=0
    for await(const chunk of req){
      if(failure)throw failure
      if(child&&!child.stdin.write(chunk))await once(child.stdin,'drain')
      count+=chunk.length
    }
    assert.equal(count,frameSize)
    seq++;res.writeHead(204);res.end()
  }catch(e){failure=e;res.writeHead(500);res.end()}
})
await new Promise(r=>srv.listen(0,'127.0.0.1',r))
origin='http://127.0.0.1:'+srv.address().port
let browser
try{
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']})
  const page=await browser.newPage()
  page.on('pageerror',e=>{failure=e})
  page.on('console',e=>{if(e.type()==='error'&&!e.text().includes('404'))console.error(e.text().slice(0,2500))})
  await page.goto(origin+token)
  const info=await page.evaluate(async config=>{
    const {open}=await import('./film.js')
    window.studio=await open(config)
    return studio.info
  },config)
  console.log(JSON.stringify(info))
  if(proof||mode==='still'){
    const times=test.length?test.map(Number):cuts.flatMap((c,i)=>[.04,.5,.96].map(u=>c.time+u*((cuts[i+1]?.time??duration)-c.time)))
    for(let i=0;i<times.length;i++){
      const uri=await page.evaluate(([t,small])=>{
        const c=studio.draw(t)
        return small?c.toDataURL('image/jpeg',.974):c.toDataURL()
      },[times[i],proof])
      const name=(process.env.LABEL||(proof?'proof':'still'))+'-'+(test.length?times[i]:String(i).padStart(2,'0'))+(proof?'.jpg':'.png')
      writeFileSync(dir+'/'+name,Buffer.from(uri.split(',')[1],'base64'))
      console.log(name,times[i])
    }
  }else{
    const begin=performance.now(),bench=mode==='bench'
    const first=Number(process.env.FIRST||0),last=Number(process.env.LAST||frames)
    const count=bench?Math.min(frames,+(test[0]||64)):last-first
    const name=process.env.LABEL||(portrait?'Open Grand - Portrait':'Open Grand')
    const out=dir+'/'+name+'.part.mp4'
    if(!bench){
      assert(0<=first&&last<=frames&&first<last)
      const credits='Open Grand · Lune II. Debussy and J. S. Bach, opening excerpts with a held final chord. Adapted samples from The bitKlavier Grand and room measurements from Detmold University of Music, CC BY 4.0. Fugue score after Kyle Rother, UCT. https://github.com/o-zhu/open_grand/blob/main/docs/film.md#film-credits'
      const args=['-hide_banner','-nostdin','-loglevel','error','-y','-f','rawvideo','-video_size',width+'x'+height,
        '-framerate',String(fps),'-pixel_format','rgba','-i','pipe:0','-ss',String(first/fps),'-t',String(count/fps),'-i',dir+'/soundtrack.wav',
        '-vf','scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p','-color_range','tv',
        '-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
        '-c:v','libx264','-crf',process.env.CRF||'14','-preset',process.env.SPEED||'medium','-threads','7','-g','120','-force_key_frames',
        [0,...cuts.map(c=>c.time-first/fps).filter(t=>t>0&&t<count/fps)].join(','),
        '-c:a','aac','-b:a','320k','-metadata','title=Open Grand','-metadata','artist=Open Grand',
        '-metadata','comment='+credits,'-movflags','+faststart',out]
      child=spawn('ffmpeg',args,{stdio:['pipe','ignore','inherit']})
      child.stdin.on('error',e=>{failure=e})
      done=once(child,'close')
    }
    for(let offset=0;offset<count;offset+=24){
      const stop=Math.min(count,offset+24)
      await page.evaluate(async({offset,stop,first,bench,starts,fps})=>{
        for(let i=offset;i<stop;i++){
          const t=bench?starts[Math.floor(i/4)%starts.length]+.53+(i%4)/fps:(i+first+.5)/fps
          const c=studio.draw(t)
          const raw=c.getContext('2d').getImageData(0,0,c.width,c.height).data
          const r=await fetch('frame/'+i,{method:'POST',body:new Blob([raw])})
          if(!r.ok)throw Error('Could not send frame '+i)
        }
      },{offset,stop,first,bench,starts:cuts.map(c=>c.time),fps})
      if(failure)throw failure
      assert.equal(seq,stop)
      console.log(stop+'/'+count,((performance.now()-begin)/1000).toFixed(2)+' s', (seq*1000/(performance.now()-begin)).toFixed(2)+' fps')
    }
    if(child){
      child.stdin.end()
      const [code]=await done
      assert.equal(code,0)
      child=null
      writeFileSync(dir+'/'+name+'.json',JSON.stringify({info,count,first,last,cuts:cuts.map(c=>[c.time,c.view]),seconds:(performance.now()-begin)/1000},null,2))
      renameSync(out,'outputs/'+name+'.mp4')
    }
  }
  if(failure)throw failure
  await page.evaluate(()=>studio.dispose())
}finally{
  child?.stdin.destroy()
  child?.kill()
  await browser?.close()
  srv.close()
}
