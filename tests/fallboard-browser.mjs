import {muteOutput} from './silent.mjs'
// Use an unmodified build. This test only touches the camera and cover.
import {chromium,webkit} from 'playwright-core'
import {server} from '../tools/serve.mjs'
import {mkdirSync} from 'node:fs'
import {fileURLToPath,pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'

process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const wk=process.argv.includes('--webkit'),file=process.argv.includes('--portable')
const dest='private/qa/fallboard/'+(file?'portable-':'')+(wk?'webkit':'chrome')
mkdirSync(dest,{recursive:true})
const local=server(),errors=[]
let browser
try{
  if(!file)await new Promise(ok=>local.listen(0,'127.0.0.1',ok))
  const url=file?pathToFileURL('outputs/Open Grand.html').href:'http://127.0.0.1:'+local.address().port+'/'
  browser=wk?await webkit.launch():await chromium.launch({channel:'chrome'})
  for(const [width,height] of [[1440,900],[390,844],[320,700],[667,375]]){
    const touch=width<800
    const p=await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch,
      reducedMotion:touch?'reduce':'no-preference'})
    await muteOutput(p)
    p.on('pageerror',e=>errors.push(e.message))
    p.on('console',m=>{if(m.type()==='error'&&!m.text().includes('404'))errors.push(m.text().slice(0,250))})
    const control=p.locator('#coverPosition')
    const click=loc=>touch?loc.tap():loc.click()
    const camera=async name=>{
      await click(p.locator('#camera'))
      await click(p.locator('#views').getByRole('button',{name,exact:true}))
      assert.equal(await p.locator('#shot').innerText(),name)
    }
    const snap=async pose=>{
      await p.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok()))))
      return p.screenshot({path:dest+'/'+width+'-'+pose+'.png'})
    }
    await p.goto(url+'?camera=fallboard&cover=46')
    await p.waitForSelector('body[data-scene=ready] #coverPosition')
    await p.evaluate(()=>document.fonts.ready)
    assert.equal(await control.inputValue(),'46')
    const overlaps=await p.evaluate(()=>{
      const rect=id=>document.querySelector(id).getBoundingClientRect()
      const r=rect('#coverControl')
      const overlap=q=>q.right>r.left&&q.left<r.right&&q.bottom>r.top&&q.top<r.bottom
      return r.left<0||r.right>innerWidth||r.top<rect('#stage').top||
        ['#camera','.toolbar .right'].some(id=>overlap(rect(id)))
    })
    assert(!overlaps,'Cramped fallboard controls at '+width)
    await snap('mid')
    for(const [button,state] of [['coverKeys','Closed'],['uncover','Open']]){
      await click(p.locator('#'+button))
      await p.waitForFunction(v=>document.querySelector('#coverPosition').getAttribute('aria-valuetext')===v,state)
      await snap(state)
    }
    const r=await control.boundingBox(),point={x:r.width*.65,y:r.height*.5}
    if(touch)await control.tap({position:point})
    else await control.click({position:point})
    assert(Math.abs(Number(await control.inputValue())-65)<6)
    await camera('Keyboard')
    assert(!await control.isVisible())
    assert.equal(await control.inputValue(),'0')
    assert.equal(await control.getAttribute('aria-valuetext'),'Open')
    const cover=p.locator('#fallboard')
    await click(cover)
    await p.waitForFunction(()=>document.querySelector('#coverPosition').value==='100')
    assert.equal(await cover.getAttribute('aria-pressed'),'true')
    await camera('Grand view')
    assert.equal(await cover.getAttribute('aria-pressed'),'true')
    await click(cover)
    await p.waitForFunction(()=>document.querySelector('#coverPosition').value==='0')
    const shelf=p.locator('#deskControl'),lid=p.locator('#lidControl')
    assert.equal(await shelf.getAttribute('aria-pressed'),'true')
    await click(shelf)
    await click(lid);await click(lid)
    assert(await shelf.isDisabled())
    await click(lid)
    assert(await shelf.isEnabled())
    assert.equal(await shelf.getAttribute('aria-pressed'),'false')
    await click(shelf)
    assert.equal(await shelf.getAttribute('aria-pressed'),'true')
    await p.close()
    console.log('Swing and reset passed',width,height)
  }
  assert.deepEqual(errors,[])
}finally{
  await browser?.close()
  if(local.listening)local.close()
}
