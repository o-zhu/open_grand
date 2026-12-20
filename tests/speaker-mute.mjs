// Check both sides of the test-only mute before any playback tests run.
import assert from 'node:assert/strict'
import {chromium,webkit} from 'playwright-core'
import {muteOutput} from './silent.mjs'

for(const type of [chromium,webkit]){
  const browser=await type.launch(type===chromium?{channel:'chrome',args:['--mute-audio']}:{})
  try{
    const page=await browser.newPage()
    await muteOutput(page)
    await page.goto('data:text/html,<button>Check mute</button>')
    await page.evaluate(()=>document.querySelector('button').onclick=async()=>{
      const context=new AudioContext()
      try{
        const mute=context.destination
        if(!(mute instanceof GainNode)||mute.gain.value!==0)throw Error('Test audio is not muted')
        const before=context.createAnalyser(),after=context.createAnalyser()
        const source=context.createOscillator()
        source.connect(before).connect(mute)
        mute.connect(after)
        await context.resume()
        source.start()
        await new Promise(resolve=>setTimeout(resolve,400))
        function peak(meter){
          const data=new Float32Array(meter.fftSize)
          meter.getFloatTimeDomainData(data)
          return Math.max(...data.map(Math.abs))
        }
        window.signal={before:peak(before),after:peak(after),seconds:context.currentTime}
      }catch(error){window.signal={error:String(error)}}
      finally{await context.close()}
    })
    await page.click('button')
    await page.waitForFunction(()=>window.signal,null,{timeout:7000})
    const signal=await page.evaluate(()=>window.signal)
    console.log(type.name(),signal)
    assert(signal.before>.5&&signal.after===0&&signal.seconds>0)
  }finally{await browser.close()}
}
