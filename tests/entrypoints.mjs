// Change tabs and cameras while the previous view is still loading.
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {chromium,webkit} from 'playwright-core'
import {server} from '../tools/serve.mjs'
import {muteOutput} from './silent.mjs'

const site=server().listen(0,'127.0.0.1')
await once(site,'listening')
const url='http://127.0.0.1:'+site.address().port+'/'
const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch({channel:'chrome',args:['--mute-audio']})
try{
  const page=await browser.newPage({viewport:{width:1720,height:940},reducedMotion:'reduce'})
  await muteOutput(page)
  const paths=[],errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>paths.push(new URL(r.url()).pathname))
  const tab=v=>page.click('nav [data-view='+v+']')
  const ready=pose=>page.waitForSelector('body[data-scene=ready] #space[data-pose='+pose+'] #stage')
  const assembled=()=>paths.some(p=>p==='/assembly.js'||p.startsWith('/instrument/')&&p.endsWith('.bin'))
  const notation=()=>paths.filter(p=>p.startsWith('/score/')||p.startsWith('/assets/notation-'))
  await page.goto(url+'?view=board&piece=bach')
  await page.waitForSelector('#board #map')
  await page.waitForSelector('#play:enabled')
  assert(!assembled())
  assert(!paths.some(p=>p.startsWith('/assets/stage-')))
  assert.equal(notation().length,0)
  const backdrop=await page.locator('#board #map').evaluate(map=>{
    const root=map.getRootNode()
    return [getComputedStyle(root.host).backgroundImage,getComputedStyle(root.querySelector('.layout')).backgroundImage]
  })
  assert.match(backdrop[0],/radial-gradient/)
  assert.equal(backdrop[1],'none')
  // A fast return to Soundboard while the stage module is still in
  // flight should leave the grand unbuilt. Action can use the module.
  const stage='**/assets/stage-*.js'
  const gate=Promise.withResolvers()
  await page.route(stage,async route=>{
    await gate.promise
    await route.continue()
  })
  const response=page.waitForResponse(stage)
  try{
    await Promise.all([page.waitForRequest(stage),tab('piano')])
    await tab('board')
  }finally{gate.resolve()}
  await (await response).finished()
  await tab('action')
  await ready('side')
  assert(!assembled())
  await page.unroute(stage)
  await page.goto(url+'?view=action&piece=bach')
  await ready('side')
  assert(!assembled())
  assert.equal(notation().length,0)
  // Simulate a restricted host. The page must still assemble locally.
  await page.evaluate(()=>{
    const worker=window.Worker
    window.Worker=class extends worker{
      constructor(path,...args){
        if(String(path).endsWith('assembly.js'))throw Error('blocked for test')
        super(path,...args)
      }
    }
  })
  let resume
  const wait=new Promise(done=>{resume=done})
  await page.route('**/instrument/grand.bin',async route=>{await wait;await route.continue()})
  await tab('piano')
  await page.waitForSelector('body[data-scene=loading]')
  await tab('action')
  await ready('side')
  await tab('piano')
  await page.click('#camera')
  await page.getByRole('button',{name:'Keyboard',exact:true}).click()
  resume()
  await ready('keys')
  assert.equal(paths.filter(p=>p==='/instrument/grand.bin').length,1)
  assert.equal(await page.textContent('#shot'),'Keyboard')
  assert.equal(notation().length,0)
  await tab('score')
  await page.waitForSelector('#sheet .open-grand-playing')
  const first=await page.locator('#sheet [role=region]').elementHandle()
  const count=notation().length
  await tab('piano');await tab('score')
  await page.waitForSelector('#sheet .open-grand-playing')
  assert(await first.evaluate(e=>e===document.querySelector('#sheet [role=region]')))
  assert.equal(notation().length,count)
  assert.deepEqual(errors,[])
  console.log('Deferred Soundboard, Action, camera, score and worker fallback passed',browser.version())
}finally{await browser.close();site.close()}
