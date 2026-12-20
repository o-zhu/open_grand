import {muteOutput} from './silent.mjs'
// Exercise the release through the same controls used on the Piano page.
// Optionally save full-size evidence outside the checkout via PIANO_CAPTURE.
import {chromium,webkit} from 'playwright-core'
import {mkdirSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {server} from '../tools/serve.mjs'
import {field} from '../src/board/field.mjs'

const wk=process.argv.includes('--webkit'),portable=process.argv.includes('--portable')
const full=process.argv.includes('--full'),compat=process.argv.includes('--compat')
const errors=[],checks=[],dest=process.env.PIANO_CAPTURE
const local=server()
let browser
if(dest)mkdirSync(dest,{recursive:true})
function inspectLayout(){
  const issues=[],q=s=>document.querySelector(s)
  const overlap=(a,b)=>a.right>b.left&&a.left<b.right&&a.bottom>b.top&&a.top<b.bottom
  const rects=s=>[...document.querySelectorAll(s)].map(el=>({id:el.id||el.tagName,r:el.getBoundingClientRect()})).filter(a=>a.r.width>0)
  const surface=q('#space').getBoundingClientRect()
  const controls=rects('#camera,#workshop,#coverControl,.toolbar .right button,.fieldSwitch button,#displacement,.fieldHeading,.fieldScale')
  if(!q('#resonance').hidden){
    const c=q('#displacement')
    if(c.width<76||c.height<76)issues.push('Small map')
    for(const el of q('#resonance').querySelectorAll('button,.fieldHeading,.fieldInfo')){
      if(el.scrollWidth>el.clientWidth+2)issues.push('Crowded '+el.className)
    }
  }
  for(const [i,{id,r}] of controls.entries()){
    if(r.left<0||r.right>innerWidth+1||r.top<surface.top-1||r.bottom>surface.bottom+1)issues.push(id+' clipped')
    for(const b of controls.slice(i+1))if(overlap(b.r,r))issues.push([id,b.id])
  }
  const tags=[...document.querySelectorAll('#leaders g')].map(g=>{
    const shape=g.querySelector('path'),box=g.querySelector('rect').getBoundingClientRect(),text=g.querySelector('text')
    return {box,label:text.textContent,start:shape.getPointAtLength(0),end:shape.getPointAtLength(shape.getTotalLength()),
      length:shape.getTotalLength(),ink:text.getBoundingClientRect()}
  })
  const orient=(p,q,r)=>(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x)
  function different(a,b){return orient(a.start,a.end,b.start)*orient(a.start,a.end,b.end)<-1e-4}
  const stage=q('#stage').getBoundingClientRect()
  for(const [i,a] of tags.entries()){
    const {box,ink,label}=a
    if(box.left<stage.left||box.top<stage.top||box.right>stage.right||box.bottom>stage.bottom)issues.push(label+' off screen')
    if(ink.left<box.left-1||ink.right>box.right+1)issues.push(label+' exceeds frame')
    if(a.length>183||a.length<8)issues.push(label+' leader '+a.length)
    for(const {id,r} of controls)if(overlap(r,box))issues.push([label,id])
    for(const b of tags.slice(i+1)){
      if(overlap(box,b.box))issues.push([label,b.label])
      if(different(a,b)&&different(b,a))issues.push([label,b.label,'crossed'])
    }
  }
  return {width:innerWidth,height:innerHeight,pose:q('#space').dataset.pose,labels:tags.length,
    longest:Math.round(Math.max(0,...tags.map(t=>t.length))),issues}
}
function signal(){
  const c=document.getElementById('displacement'),ctx=c.getContext('2d')
  const data=ctx.getImageData(0,0,c.width,c.height).data
  const rest=globalThis.silentFrame??=data
  let signature=0,lit=0,blue=0,change=0
  for(let i=0;i<data.length;i+=28){
    signature=(signature*31+data[i]+data[i+1]*4+data[i+2])>>>0
    change+=Math.max(Math.abs(data[i]-rest[i]),Math.abs(data[i+1]-rest[i+1]),Math.abs(data[i+2]-rest[i+2]))
    if(data[i]>170&&data[i+1]>110&&data[i+2]<175)lit++
    if(data[i+2]>90&&data[i]<90)blue++
  }
  return {signature,lit,blue,width:c.width,height:c.height,change:change*28/data.length}
}
try{
  if(!portable)await new Promise(ok=>local.listen(0,'127.0.0.1',ok))
  const url=portable?pathToFileURL('outputs/Open Grand.html').href:'http://127.0.0.1:'+local.address().port+'/'
  browser=wk?await webkit.launch():await chromium.launch({channel:'chrome'})
  console.log('Piano controls and live soundboard',wk?'WebKit':'Chrome',browser.version(),portable?'offline':'served')
  const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:compat?'reduce':'no-preference'})
  await muteOutput(page)
  if(portable&&wk)page.setDefaultNavigationTimeout(120000)
  if(compat)await page.addInitScript(()=>{
    window.AudioWorkletNode=undefined
    window.Worker=undefined
  })
  const $=s=>page.locator(s),click=s=>$(s).click()
  const settle=async()=>page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok()))))
  const snap=async name=>dest&&page.screenshot({path:dest+'/'+name+'.png'})
  page.on('pageerror',err=>errors.push(err.message))
  page.on('console',msg=>{if(msg.type()==='error'&&!msg.text().includes('404'))errors.push(msg.text().slice(0,300))})
  const locations=new Set(),network=[]
  page.on('request',req=>{
    const url=new URL(req.url())
    if(url.pathname.startsWith('/lune/'))errors.push(url.pathname)
    if(url.protocol==='http:'||url.protocol==='https:')network.push(url.href)
    if(url.protocol!=='data:')locations.add(url.pathname)
  })
  await page.goto(url)
  await page.waitForSelector('body[data-scene=ready]')
  await page.evaluate(()=>document.fonts.ready)
  await settle()
  assert(!await $('#stage').evaluate(c=>c.width<50||c.height<50))
  assert.match(await page.title(),/Open Grand/)
  assert.equal(await $('vite-error-overlay,nextjs-portal,[data-nextjs-dialog-overlay]').count(),0)
  assert(await $('#resonance').isHidden())
  assert.equal(await $('#vibrations').getAttribute('aria-pressed'),'false')
  assert(!locations.has('/field.js'))
  assert(![...locations].some(p=>p.includes('/assets/live-')))
  const check=async(min=0)=>{
    await settle()
    const v=await page.evaluate(inspectLayout)
    checks.push(v)
    if(v.issues.length||v.labels<min){
      console.log('Layout',v)
      await snap('issue-'+v.pose+'-'+v.width)
      if(v.labels<min)v.issues.push('Missing callouts')
    }
    return v
  }
  const resize=async(width,height,min=0)=>{
    await page.setViewportSize({width,height})
    return check(min)
  }
  const camera=async title=>{
    await click('#camera')
    await $('#views').getByRole('button',{name:title,exact:true}).click()
    await page.waitForTimeout(400)
    await settle()
  }
  const widths=[[1440,900],[390,844],[320,700],[667,375]]
  if(full)widths.push([300,650],[320,568],[360,720],[375,812],[425,800],[540,720],[600,860],[768,1024],[834,1194],[568,320],[812,375],[920,490],[1024,768],[1280,720],[1680,1050],[2560,1440])
  for(const [w,h] of widths)await resize(w,h)
  await resize(1440,900)
  await snap('grand')
  await click('#camera');await snap('picker');await click('#camera')
  await click('#deskControl');await page.waitForTimeout(450);await snap('removed')
  await click('#deskControl')
  await click('#vibrations')
  await page.waitForFunction(()=>document.querySelector('#resonance').dataset.mode==='live')
  await check()
  const silent=await page.evaluate(signal)
  await snap('rest')
  await click('#play')
  await page.waitForFunction(()=>document.querySelector('#fieldStatus').innerText==='Envelope'&&!document.querySelector('#replay').disabled)
  if(compat)assert.equal(await $('body').getAttribute('data-audio'),'compatibility')
  if(!portable&&!compat)assert(locations.has('/field.js'))
  await page.waitForTimeout(370)
  const live=await page.evaluate(signal)
  await snap('envelope')
  assert(live.blue>silent.blue+150,'no active field')
  assert(live.change>2)
  await page.waitForTimeout(390)
  assert.notEqual((await page.evaluate(signal)).signature,live.signature)
  await click('#replay')
  await page.waitForFunction(()=>document.querySelector('#fieldStatus').innerText.endsWith('ms'))
  const first=await page.evaluate(signal)
  await page.waitForTimeout(370)
  assert.notEqual((await page.evaluate(signal)).signature,first.signature)
  assert.equal(await $('body').getAttribute('data-playing'),'true')
  assert.equal(await $('body').getAttribute('data-lune'),'physical')
  await snap('replay')
  await click('#envelope')
  const seek=$('#seek')
  await seek.focus();await page.keyboard.press('ArrowRight')
  await page.waitForFunction(()=>!document.body.dataset.seeking&&document.querySelector('#fieldStatus').textContent==='Envelope')
  await resize(390,844);await page.waitForTimeout(380)
  await snap('phone')
  await click('#play')
  await page.waitForFunction(()=>document.querySelector('#fieldStatus').textContent==='At rest')
  await click('#replay');await page.waitForFunction(()=>document.querySelector('#fieldStatus').textContent.endsWith('ms'))
  assert.equal(await $('body').getAttribute('data-playing'),'false')
  for(const [w,h] of widths)await resize(w,h)
  await click('#envelope')
  await resize(1440,900);await settle()
  const paused=await page.evaluate(signal)
  await snap('paused')
  assert.equal(paused.width,silent.width)
  assert.equal(paused.height,silent.height)
  // GPU compositing after resize can round a few channels differently.
  assert(paused.change<.1&&paused.blue===silent.blue,'residual motion at rest')
  const map=$('#displacement')
  await map.focus();await page.keyboard.press('Home')
  assert.equal(await map.getAttribute('aria-valuetext'),'A0')
  await page.keyboard.press('End')
  assert.equal(await map.getAttribute('aria-valuetext'),'C8')
  await page.keyboard.press('ArrowLeft');await page.keyboard.press('Enter')
  assert.equal(await map.getAttribute('aria-valuetext'),'B7')
  await page.waitForFunction(()=>document.querySelector('#fieldStatus').textContent==='Envelope')
  // Verify bridge registration at C4 in upright and horizontal layouts.
  for(const [w,h] of [[1440,900],[540,720]]){
    await resize(w,h)
    const point=await map.evaluate((c,[x,z])=>{
      const w=c.clientWidth,h=c.clientHeight
      const scale=Math.min((Math.max(w,h)-18)/2.13,(Math.min(w,h)-18)/1.43)
      return h>w?{x:w/2+z*scale,y:h/2-(x-1.62)*scale}:{x:w/2+(x-1.62)*scale,y:h/2-z*scale}
    },field.points[60-21])
    await map.click({position:point})
    assert.equal(await map.getAttribute('aria-valuetext'),'C4')
    await page.waitForTimeout(220)
    await snap('bridge-'+w)
    await page.keyboard.press('ArrowRight')
    assert.equal(await map.getAttribute('aria-valuenow'),'61')
  }
  await resize(1440,900)
  assert.equal(await $('body').getAttribute('data-playing'),'false')
  await page.keyboard.down('a')
  await page.waitForFunction(()=>document.querySelector('#fieldStatus').textContent==='Envelope')
  await page.keyboard.up('a')
  await click('nav [data-view=board]')
  await page.waitForSelector('#board canvas')
  assert(await $('#resonance').isHidden())
  await click('nav [data-view=piano]');await page.waitForSelector('#resonance')
  await click('#vibrations')
  assert(await $('#resonance').isHidden())
  assert(portable?network.length===0:network.every(link=>link.startsWith(url)))
  await camera('Pedal linkage');await check(6)
  await snap('pedal-path')
  await click('#labels');await settle();assert.equal(await $('#leaders g').count(),0)
  await click('#labels');await check(6)
  await click('#applyPedal');await page.waitForTimeout(240);await check(6)
  await click('#applyPedal')
  for(const [w,h] of widths)await resize(w,h,3)
  await resize(1440,900,6)
  await click('#vibrations');await check(5)
  if(full){
    for(const [w,h] of widths)await resize(w,h,3)
    await resize(1440,900,5)
  }
  await page.mouse.move(380,300);await page.mouse.down()
  await page.mouse.move(545,371,{steps:5});await page.mouse.up()
  await check(3);await click('#reset');await click('#vibrations');await check(6)
  await camera('Damper levers');await check(6);await snap('levers')
  await camera('Exploded view');await check(7);await snap('exploded')
  await click('nav [data-view=action]');await check(7);await snap('action')
  if(full){
    for(const label of ['Full key','Escapement','Hammer','Damper']){
      await camera(label);await check(3);await snap(label.toLowerCase().replace(' ','-'))
      await resize(390,844,2);await resize(1440,900,3)
    }
  }
  assert.deepEqual(errors,[])
  assert.deepEqual(checks.filter(v=>v.issues.length),[])
  if(portable)assert.deepEqual(network,[])
  console.log({checks:checks.length,longest:Math.max(...checks.map(v=>v.longest)),paused,live,consoleErrors:errors.length})
}finally{
  await browser?.close()
  if(local.listening)local.close()
}
