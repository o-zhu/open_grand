import {muteOutput} from './silent.mjs'
// Exercise a prebuilt site. Serve only the existing dist on loopback.
import assert from 'node:assert/strict'
import {access,mkdir} from 'node:fs/promises'
import {chromium} from 'playwright-core'
import {server} from '../tools/serve.mjs'

await access(new URL('../dist/app.css',import.meta.url))
// An already running local build can also be audited without writing frames.
const port=Number(process.env.OPEN_GRAND_TEST_PORT||0)
assert.ok(Number.isInteger(port)&&port>=0&&port<65536)
const out='private/action/browser'
if(!port)await mkdir(out,{recursive:true})
const browser=await chromium.launch({headless:true,channel:'chrome',args:[
  '--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required'
]})
const site=port?null:server()
if(site)await new Promise(resolve=>site.listen(0,'127.0.0.1',resolve))
const origin='http://127.0.0.1:'+(port||site.address().port)
const issues=[]
let checked=0
try{
  const page=await browser.newPage({viewport:{width:1366,height:850}})
  await muteOutput(page)
  page.setDefaultTimeout(12000)
  page.on('pageerror',e=>issues.push(e.message))
  page.on('console',m=>{if(m.type()==='error')issues.push(m.text())})
  page.on('response',r=>{if(r.status()>=400)issues.push([r.status(),r.url()])})
  // Observe the actual events sent to the worklet. Keep sound processing intact.
  await page.addInitScript(()=>{
    const post=MessagePort.prototype.postMessage
    window.gestures=[]
    MessagePort.prototype.postMessage=function(message,...args){
      if(message?.type==='live')window.gestures.push(structuredClone(message.events))
      return post.call(this,message,...args)
    }
  })
  await page.goto(origin)
  await page.waitForFunction(()=>document.body.dataset.scene&&!document.getElementById('play').disabled)
  assert.notEqual(await page.getAttribute('body','data-scene'),'fallback')
  const view=async id=>page.click('nav [data-view='+id+']')
  const waitFor=async (id,value)=>page.waitForFunction(([id,value])=>document.getElementById(id).textContent.includes(value),[id,value])
  const range=async (id,val)=>page.locator('#'+id).evaluate((el,val)=>{
    el.value=val
    el.dispatchEvent(new Event('input',{bubbles:true}))
  },val)
  const enter=async n=>{
    await page.fill('#newtons',String(n))
    await page.press('#newtons','Enter')
    assert.equal(+await page.inputValue('#peakForce'),n)
  }
  // The default 10% lift is sent when the graph opens and before a
  // single strike. Validate these controllers separately from key events.
  const events=async()=>{
    const sent=await page.evaluate(()=>window.gestures.flat())
    const pedals=sent.filter(e=>e[1]===3)
    assert(pedals.length>=1)
    for(const event of pedals)assert.deepEqual(event,[0,3,64,.1])
    return sent.filter(e=>e[1]!==3)
  }
  const capture=async name=>{if(!port)await page.screenshot({path:out+'/force-'+name+'.png'})}
  async function signal(key,unit,peak=false){
    const cursor=await page.inputValue('#forceScrub')
    await page.selectOption('#signal',key)
    assert.equal(await page.inputValue('#forceScrub'),cursor)
    if(peak)await page.click('#forceMax')
    const value=await page.textContent('#force')
    assert.ok(value.endsWith(' '+unit)&&Number.isFinite(parseFloat(value)),key+' '+value)
    const graph=await page.getAttribute('#forceOutline','d')
    assert.ok(graph.startsWith('M')&&!/NaN|Infinity/.test(graph))
    assert.ok((await page.getAttribute('#forceScrub','aria-valuetext')).endsWith(value))
    return parseFloat(value)
  }
  async function inspectLedger(bypass=false){
    // All channels share the same cursor. Allow only displayed rounding
    // (one decimal on incoming mJ and total N, two on component values).
    const total=await signal('force','N',true)
    const incoming=parseFloat(await page.textContent('#energy'))
    const first=await signal('wire1','N')
    assert.equal(await page.isDisabled('#forceMax'),bypass)
    if(bypass){
      assert.equal(first,0)
      assert.match(await page.textContent('#felt'),/cleared/i)
    }else assert.ok(first>0)
    const second=await signal('wire2','N'),third=await signal('wire3','N')
    assert.ok(second>0&&third>0&&Math.abs(first+second+third-total)<.066)
    const strings=await signal('strings','mJ'),hammer=await signal('hammer','mJ')
    const shaft=await signal('shaft','µJ'),work=await signal('work','mJ')
    assert.ok(strings>0&&hammer>=0&&shaft>0&&work>0)
    assert.ok(Math.abs(strings+hammer+shaft*.001+work-incoming)<.066)
    const bend=await signal('bend','µm',true)
    assert.ok(Math.abs(bend)>1&&Math.abs(bend)<180)
    const twist=await signal('twist','mrad',true)
    assert.ok(Math.abs(twist)>0&&Math.abs(twist)<150)
    assert.equal(await signal('force','N',true),total)
    return {total,first,twist,incoming}
  }
  async function layout(width,height){
    await page.setViewportSize({width,height})
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
    const defects=await page.evaluate(()=>{
      const box=k=>document.getElementById(k).getBoundingClientRect()
      const defects=[]
      const keys=['driveMode','peakForce','newtons','rise','strike','pitch','travel','impact','velocity','slow']
      const visible=keys.filter(k=>box(k).width)
      if(document.body.scrollWidth>innerWidth)defects.push('horizontal overflow')
      if(box('space').height<100)defects.push('insufficient scene height')
      for(const k of visible){
        const r=box(k)
        if(r.left<0||r.right>innerWidth||r.top<box('actionTools').top-1||r.bottom>box('actionTools').bottom+1)defects.push(k+' clipped')
        for(const j of visible.slice(visible.indexOf(k)+1)){
          const b=box(j)
          if(Math.min(r.right,b.right)-Math.max(r.left,b.left)>1&&Math.min(r.bottom,b.bottom)-Math.max(r.top,b.top)>1)defects.push(k+' overlaps '+j)
        }
      }
      return defects
    })
    assert.deepEqual(defects,[],width+'×'+height+' '+defects.join(', '))
    checked++
  }
  await view('action')
  assert.equal(await page.inputValue('#driveMode'),'touch')
  assert.ok(await page.isVisible('#velocity'))
  await layout(1366,850)
  await page.selectOption('#driveMode','force')
  await page.selectOption('#slow','1')
  await waitFor('mechanics','2.42 m/s')
  assert.equal(await page.inputValue('#newtons'),'5.00')
  assert.equal(await page.inputValue('#rise'),'60')
  assert.equal(await page.isVisible('#velocity'),false)
  await capture('ready')
  await page.click('#strike')
  await page.waitForFunction(()=>window.gestures.flat().some(e=>e[1]===1))
  assert.equal(await page.getAttribute('body','data-audio'),'worklet')
  const initial=await events()
  assert.equal(initial.length,3)
  const [pickup,hit,up]=initial
  assert.deepEqual([pickup[1],hit[1],up[1]],[0,1,2])
  assert.ok(pickup[0]>0&&pickup[0]<hit[0]&&up[0]>hit[0])
  assert.equal(hit[2],60)
  assert.ok(Math.abs(hit[0]-.06472)<.0001&&Math.abs(hit[3]-2.415)<.001)
  assert.ok(Math.abs(hit[4]-.001844)<.00001)
  await page.waitForFunction(()=>document.querySelector('#travel').value==='1000')
  await waitFor('phase','Rest')
  for(const [n,label] of [[.2,'Below threshold'],[.5,'Key stalls'],[.55,'Falls short']]){
    await enter(n)
    await waitFor('phase',label)
    await page.click('#strike')
    await page.waitForFunction(()=>document.querySelector('#travel').value==='1000')
    await waitFor('mechanics','0.0 mm dip')
    assert.deepEqual(await events(),initial)
  }
  await page.click('#impact')
  await waitFor('toast','falls')
  assert.ok(!await page.isVisible('#impactPanel'))
  await waitFor('mechanics','1.04 mm short')
  await capture('miss')
  await range('travel',1000)
  await waitFor('mechanics','0.0 mm dip')
  await enter(5)
  await page.click('#impact')
  await page.waitForSelector('#impactPanel')
  await waitFor('energy','25.1 mJ')
  assert.equal(await page.isVisible('#toast'),false)
  const peak=await page.textContent('#force')
  const outline=await page.getAttribute('#forceOutline','d')
  assert.ok(parseFloat(peak)>10&&outline.length>100)
  const centered=await inspectLedger()
  // A very light but real strike must still produce a finite graph. Avoid
  // interpreting rounded display values as zero force or zero energy.
  await page.selectOption('#pitch','25')
  await range('rise',10)
  await enter(.60)
  await waitFor('currentNote','C♯1')
  assert.ok(await page.isVisible('#impactPanel'))
  assert.ok(+await page.getAttribute('#forceScrub','max')>0)
  assert.ok(await page.isEnabled('#forceMax'))
  await page.click('#forceMax')
  const quietPeak=await signal('force','mN',true)
  assert.ok(quietPeak>0&&quietPeak<.5)
  assert.match(await page.textContent('#energy'),/µJ$/)
  assert.ok(await signal('hammer','µJ',true)>0)
  await signal('force','mN',true)
  const quietGraph=await page.getAttribute('#forceOutline','d')
  assert.ok(quietGraph.startsWith('M')&&!/NaN|Infinity/.test(quietGraph))
  await enter(5)
  await range('rise',60)
  await page.selectOption('#pitch','60')
  await waitFor('energy','25.1 mJ')
  await range('forceScrub',0)
  assert.notEqual(await page.textContent('#force'),peak)
  await page.click('#forceMax')
  assert.equal(await page.textContent('#force'),peak)
  await page.click('#forcePlay')
  await waitFor('forcePlay','Pause')
  const replay=(await events()).at(-2)
  assert.equal(replay[0],0)
  assert.deepEqual(replay.slice(1),hit.slice(1))
  await page.click('#forcePlay')
  await range('rise',120)
  await waitFor('mechanics','2.03 m/s')
  assert.notEqual(await page.getAttribute('#forceOutline','d'),outline)
  await range('rise',60)
  await waitFor('mechanics','2.42 m/s')
  await page.click('#forceMax')
  for(const [w,h] of [[1366,850],[1024,768],[768,920],[390,844],[320,568],[844,390],[568,320]]){
    await layout(w,h)
    if([1366,390,568].includes(w))await capture('impact-'+w)
  }
  await layout(390,844)
  await page.click('#forceClose')
  await page.click('#sound')
  await page.click('#sustain')
  await page.keyboard.press('Escape')
  await waitFor('mechanics','2.49 m/s')
  await page.click('#sound')
  await page.click('#sustain')
  await page.click('#soft')
  await page.keyboard.press('Escape')
  await page.click('#impact')
  // The same incoming energy now reaches different felt and wires.
  await waitFor('mechanics','2.42 m/s')
  await waitFor('energy','25.1 mJ')
  const shifted=await page.getAttribute('#forceOutline','d')
  assert.notEqual(shifted,outline)
  assert.equal(await page.inputValue('#stopType'),'factory')
  const traditional=await inspectLedger(true)
  assert.ok(Math.abs(traditional.twist)>Math.abs(centered.twist))
  await page.click('#sound')
  await page.selectOption('#stopType','concert')
  await page.keyboard.press('Escape')
  await waitFor('energy','25.1 mJ')
  assert.notEqual(await page.getAttribute('#forceOutline','d'),shifted)
  const concert=await inspectLedger()
  assert.ok(Math.abs(concert.twist)>Math.abs(centered.twist))
  assert.equal(concert.incoming,traditional.incoming)
  assert.equal(concert.incoming,centered.incoming)
  await signal('wire3','N')
  await page.selectOption('#pitch','29')
  assert.equal(await page.inputValue('#signal'),'force')
  assert.ok(await page.isDisabled('#signal option[value=wire3]'))
  assert.ok(await signal('wire2','N',true)>0)
  await page.selectOption('#pitch','21')
  await waitFor('currentNote','A0')
  assert.equal(await page.inputValue('#signal'),'force')
  assert.ok(await page.isDisabled('#signal option[value=wire2]'))
  assert.ok(await page.isDisabled('#signal option[value=wire3]'))
  assert.ok(await signal('wire1','N',true)>0)
  await signal('force','N')
  await page.selectOption('#driveMode','touch')
  await waitFor('mechanics','ms contact')
  await page.click('#forceClose')
  assert.ok(await page.isVisible('#velocity'))
  await layout(390,844)
  await page.focus('#stage')
  await page.keyboard.down('a')
  await waitFor('currentNote','C4')
  await page.keyboard.up('a')
  await page.click('#play')
  await page.waitForFunction(()=>document.body.dataset.playing==='true')
  await page.click('#play')
  await view('piano')
  await page.close()

  const phone=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
  await muteOutput(phone)
  phone.on('pageerror',e=>issues.push(e.message))
  phone.setDefaultTimeout(12000)
  await phone.goto(origin)
  await phone.waitForFunction(()=>document.body.dataset.scene&&!document.querySelector('#play').disabled)
  await phone.tap('nav [data-view=action]')
  await phone.selectOption('#driveMode','force')
  await phone.tap('#impact')
  await phone.waitForSelector('#impactPanel')
  await phone.tap('#forceScrub')
  await phone.tap('#forceMax')
  await phone.tap('#forcePlay')
  await phone.waitForFunction(()=>document.querySelector('#forcePlay').textContent==='Pause')
  await phone.tap('#forceClose')
  await phone.tap('#peakForce')
  assert.ok(+await phone.inputValue('#newtons')>7)
  await phone.tap('#rise')
  assert.ok(+await phone.inputValue('#rise')>90)
  await phone.tap('#strike')
  await phone.waitForFunction(()=>+document.querySelector('#travel').value>0)
  if(!port)await phone.screenshot({path:out+'/force-phone.png'})
  await phone.close()
  assert.deepEqual(issues,[])
  console.log('Force, impact ledger, Touch, live keyboard and score passed.',{checked,centered,traditional,concert})
}finally{
  await browser.close()
  site?.close()
}
