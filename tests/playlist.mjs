import {muteOutput} from './silent.mjs'
// Exercise true audio-clock endings without waiting through entire pieces.
import assert from 'node:assert/strict'
import {chromium,webkit} from 'playwright-core'
import {once} from 'node:events'
import {server} from '../tools/serve.mjs'
const site=server().listen(0,'127.0.0.1')
await once(site,'listening')
const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch({channel:'chrome'})
try{
  const p=await browser.newPage({viewport:{width:1440,height:900}})
  await muteOutput(p)
  p.setDefaultTimeout(18000)
  const errors=[]
  p.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/lune/'))errors.push(r.url())})
  p.on('pageerror',e=>errors.push(e.message))
  const url='http://127.0.0.1:'+site.address().port+'/'
  const click=id=>p.click('#'+id)
  const title=()=>p.innerText('#title')
  const end=async()=>p.evaluate(()=>{
    const s=document.querySelector('#seek')
    s.value=Number(s.max)-.65
    s.dispatchEvent(new Event('input',{bubbles:true}))
  })
  const beginning=()=>p.waitForFunction(()=>{
    const t=+document.querySelector('#seek').value
    return document.body.dataset.playing==='true'&&t>.09&&t<5
  })
  await p.goto(url)
  await p.waitForSelector('#play:enabled')
  assert.equal(await p.getAttribute('#loop','aria-pressed'),'false')
  await end()
  await click('play')
  await p.waitForFunction(()=>+document.querySelector('#seek').value>=+document.querySelector('#seek').max-.01)
  const release=Date.now()
  await beginning()
  assert(Date.now()-release>=2800,'The piano needs time to ring before the next piece')
  assert.equal(await p.getAttribute('body','data-lune'),'physical')
  assert.equal(await title(),'Prelude in E minor')
  await click('loop')
  assert.equal(await p.getAttribute('#loop','aria-pressed'),'true')
  await end()
  await beginning()
  assert.equal(await title(),'Prelude in E minor')
  await click('play')
  await end()
  await p.waitForTimeout(800)
  assert.equal(await p.getAttribute('body','data-playing'),'false')
  assert.equal(await title(),'Prelude in E minor')
  await click('loop')
  await p.goto(url+'?piece=nutcracker&t=215&view=score')
  await p.waitForSelector('#sheet canvas')
  assert.equal(await title(),'The Nutcracker Suite')
  assert.equal(+await p.inputValue('#seek'),215)
  await click('library')
  const items=p.locator('#pieces button')
  assert.match(await items.nth(-3).innerText(),/Yeol Eum Son/)
  assert.match(await items.nth(-2).innerText(),/Riyandi Kusuma/)
  assert.match(await items.last().innerText(),/Vesper Bells/)
  await click('library')
  await p.setInputFiles('#file','assets/score/zimerman-op35.mid')
  await p.waitForFunction(()=>document.querySelector('#title').textContent!=='The Nutcracker Suite')
  await click('library')
  assert.match(await items.nth(-4).innerText(),/Yeol Eum Son/)
  assert.match(await items.nth(-3).innerText(),/Riyandi Kusuma/)
  assert.match(await items.last().innerText(),/Vesper Bells/)
  await p.goto(url+'?piece=smile&view=score')
  await p.waitForSelector('#sheet canvas')
  assert.equal(await title(),'Die With A Smile')
  await end()
  await click('play')
  await beginning()
  assert.equal(await title(),'Vesper Bells')
  await click('play')
  // Old links must still open the right score, without a legacy player.
  await p.goto(url+'?piece=bells&engine=studio')
  assert.equal(await p.textContent('output#engine'),'Lune Physical')
  await p.waitForSelector('#play:enabled')
  assert.equal(await title(),'Vesper Bells')
  await end()
  await click('play')
  await p.waitForSelector('body[data-playing=false] #play[aria-label=Play]')
  assert.equal(await title(),'Vesper Bells')
  assert(+await p.inputValue('#seek')>10)
  await click('loop')
  await click('play')
  await beginning()
  await end()
  await beginning()
  assert.equal(await title(),'Vesper Bells')
  await click('play')
  for(const [width,height] of [[1440,900],[1024,750],[768,990],[390,844],[320,640],[844,390],[568,320],[375,300]]){
    await p.setViewportSize({width,height})
    const dims=await p.evaluate(()=>['library','previous','play','next','loop','seek','import','flac'].map(id=>{
      const {x,y,width,height}=document.getElementById(id).getBoundingClientRect()
      return {id,x,y,width,height}
    }))
    for(const d of dims)assert(d.x>=0&&d.x+d.width<=width+1&&d.width>=22&&d.height>=22,JSON.stringify([width,d]))
    if(process.env.CAPTURE)await p.locator('footer').screenshot({path:'private/midi/footer-'+width+'.png'})
  }
  assert.deepEqual(errors,[])
  console.log('Auto-advance, loop, pause, final stop and 8 layouts passed')
}finally{await browser.close();site.close()}
