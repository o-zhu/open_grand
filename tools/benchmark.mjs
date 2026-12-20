// Repeatable, silent browser measurements. Run identical arguments on
// both revisions and alternate their order. Timings are descriptive.
import {once} from 'node:events'
import {parseArgs} from 'node:util'
import {chromium} from 'playwright-core'
import {muteOutput} from '../tests/silent.mjs'
import {server} from './serve.mjs'

const {values}=parseArgs({options:{
  tabs:{type:'string',default:'0'},seconds:{type:'string',default:'11'},
  views:{type:'string',default:'grand,board,follow,live,exploded,keys,score,action'}
}})
const tabs=Number(values.tabs),seconds=Number(values.seconds)
const routes={grand:'camera=grand',board:'view=board',follow:'view=board',live:'vibrations=1',
  exploded:'camera=exploded',keys:'camera=keys',score:'view=score',action:'view=action'}
const views=values.views.split(',')
if(!Number.isInteger(tabs)||tabs<0||tabs>24||!Number.isInteger(seconds)||seconds<2||seconds>120||
   views.some(v=>!Object.hasOwn(routes,v)))throw Error('Expected 0–24 tabs, 2–120 seconds and known views')

const site=server().listen(0,'127.0.0.1')
await once(site,'listening')
const url='http://127.0.0.1:'+site.address().port+'/?piece=nutcracker&t=423.9&'
const round=x=>Math.round(x*100)/100
let browser
try{
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']})
  const load=await browser.newContext({viewport:{width:1024,height:720}})
  // Controlled active pages are more demanding than ordinary background
  // tabs. Half exercise the CPU, with two of those also drawing a canvas.
  for(let i=0;i<tabs;i++){
    const page=await load.newPage()
    await page.setContent('<canvas width="1024" height="720"></canvas>')
    await page.evaluate(i=>{
      const words=window.reserve=new Uint32Array(4*1024*1024)
      words.fill(13+i)
      if(i%2)return
      let s=i*100+1,count=0
      const ctx=document.querySelector('canvas').getContext('2d')
      setInterval(()=>{
        const end=performance.now()+7
        do{
          for(let j=0;j<4096;j++){
            s=Math.imul(s,1664525)+1013904223|0
            words[s&0x3fffff]^=s
          }
        }while(performance.now()<end)
        count++
        if(i<4){
          ctx.clearRect(0,0,1024,720)
          for(let k=0;k<512;k++)ctx.fillRect(k*2,360+80*Math.sin(k/32+count/10),1.5,50)
        }
      },25)
    },i)
  }
  for(const view of views){
    const page=await browser.newPage({viewport:{width:1680,height:1050},deviceScaleFactor:2})
    await muteOutput(page)
    const cdp=await page.context().newCDPSession(page)
    let contextId
    cdp.on('WebAudio.contextCreated',e=>{contextId=e.context.contextId})
    await cdp.send('WebAudio.enable')
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.addInitScript(()=>{
      const s=window.trial={frames:[]}
      const Worklet=window.AudioWorkletNode
      window.AudioWorkletNode=class extends Worklet{
        constructor(...args){
          super(...args)
          s.audio=this.context
          this.port.addEventListener('message',({data})=>{
            if(data.type==='anchor')s.started=performance.now()
          })
        }
      }
      addEventListener('click',e=>{
        if(e.target.closest('footer #play'))s.clicked=performance.now()
      },true)
      let previous
      function frame(t){
        if(previous&&s.begin)s.frames.push(t-previous)
        previous=t
        requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
    })
    await page.goto(url+routes[view])
    await page.waitForSelector('footer #play:enabled')
    await page.waitForSelector(['board','follow'].includes(view)?'#board #map':'body[data-scene=ready] #stage')
    if(view==='live')await page.waitForSelector('#resonance[data-mode=live]')
    if(view==='follow')await page.locator('#board .follow').click()
    await page.waitForTimeout(300)
    await page.locator('footer #play').click()
    await page.waitForFunction(()=>trial.started||document.body.dataset.audio==='compatibility',null,{timeout:60000})
    if(!await page.evaluate(()=>!!trial.started))throw Error('This benchmark requires an AudioWorklet')
    await page.waitForTimeout(380)
    const initial=await page.evaluate(()=>{
      trial.begin=performance.now()
      return trial.audio.playbackStats?.underrunEvents??null
    })
    const capacity=[],start=Date.now()
    for(let i=1;i<=seconds*4;i++){
      await page.waitForTimeout(Math.max(0,start+i*250-Date.now()))
      const {realtimeData}=await cdp.send('WebAudio.getRealtimeData',{contextId})
      capacity.push(realtimeData.renderCapacity)
    }
    const out=await page.evaluate(()=>{
      const {started,clicked,frames,audio,begin}=trial
      return {start:started-clicked,frames,elapsed:performance.now()-begin,
        count:audio.playbackStats?.underrunEvents??null,rate:audio.sampleRate,mode:document.body.dataset.seekMode}
    })
    const sorted=out.frames.sort((a,b)=>a-b)
    console.log(JSON.stringify({browser:browser.version(),view,tabs,rate:out.rate,mode:out.mode,
      seconds:round(out.elapsed/1000),clickToAnchorMs:round(out.start),
      meanRenderCapacityPercent:round(100*capacity.reduce((a,b)=>a+b,0)/capacity.length),
      fps:round(1000*sorted.length/out.elapsed),frameP99Ms:round(sorted[Math.floor(.99*sorted.length)]),
      framesOver25ms:sorted.filter(x=>x>25).length,initialUnderruns:initial,
      playbackUnderruns:initial===null||out.count===null?null:out.count-initial,errors}))
    if(errors.length||!sorted.length)process.exitCode=1
    await page.close()
  }
}finally{await browser?.close();site.close()}
