// Use the shipped MP3s, room and Web Audio graph. Run after npm run build.
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {build} from 'esbuild'
import {chromium,webkit} from 'playwright-core'
import {server} from '../tools/serve.mjs'
import {midiVelocity} from '../src/audio/midi-input.mjs'

for(const touch of ['balanced','gentle','linear','original']){
  const curve=Array.from({length:128},(_,i)=>midiVelocity(i,touch))
  assert.deepEqual([curve[0],curve[1],curve[127]],[0,1,127])
  assert(curve.every((v,i)=>v<=i&&(!i||v>=curve[i-1])))
  assert.equal(curve[64],{balanced:55,gentle:46,linear:64,original:64}[touch])
}
const bundle=await build({stdin:{resolveDir:process.cwd(),contents:`
  export {loadBank} from './src/audio/lune-assets.mjs'
  export {midiBank,MidiSampler} from './src/audio/lune-response.mjs'
  export {playerGain,HIT,UP} from './src/audio/sequence.mjs'
  export {strike} from './src/action/action.mjs'
`},bundle:true,format:'iife',globalName:'piano',write:false})
const site=server().listen(0,'127.0.0.1')
await once(site,'listening')
const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch({channel:'chrome'})
try{
  for(const width of [1280,390]){
    const p=await browser.newPage({viewport:{width,height:800}})
    await p.route('**/test.html',r=>r.fulfill({contentType:'text/html',body:'<title>Piano</title>'}))
    await p.goto('http://127.0.0.1:'+site.address().port+'/test.html')
    await p.addScriptTag({content:bundle.outputFiles[0].text})
    const result=await p.evaluate(async()=>{
      const {loadBank,midiBank,MidiSampler,playerGain,strike,HIT,UP}=piano
      const raw=await loadBank()
      const levels=bank=>JSON.stringify(bank.layers.map(l=>l.keys))
      const before=levels(raw)
      const hall=Array.from({length:raw.ir.numberOfChannels},(_,i)=>raw.ir.getChannelData(i).slice())
      const bank=midiBank(new OfflineAudioContext(2,1,48000),raw)
      if(raw!==await loadBank()||levels(raw)!==before||hall.some((channel,i)=>{
        const original=raw.ir.getChannelData(i)
        return channel.some((v,j)=>v!==original[j])
      }))throw Error('MIDI preparation modified the original bank')
      if(bank.layers.some((layer,i)=>layer.buffer!==raw.layers[i].buffer))
        throw Error('MIDI duplicated a recording')
      // Evaluate every step in the sampled attack envelope, including
      // changes of layer and the two extreme voicing settings.
      let min=Infinity,max=-Infinity
      for(let key=0;key<88;key++){
        const anchors=bank.layers.map(({buffer,keys})=>{
          const k=keys[key],start=Math.round((k.offset+.012)*buffer.sampleRate)
          const end=Math.round((k.offset+.280)*buffer.sampleRate)
          let e=0
          for(let ch=0;ch<2;ch++){
            const x=buffer.getChannelData(ch)
            for(let i=start;i<end;i++)e+=x[i]**2
          }
          return {k,db:10*Math.log10(e*k.gain**2/(2*(end-start)))}
        })
        for(const shift of [-22,0,22]){
          let last
          for(let v=1;v<=127;v++){
            const dist=({k})=>Math.abs(k.velocity-v-shift)
            const a=anchors.reduce((a,b)=>dist(a)<=dist(b)?a:b)
            const level=a.db+a.k.levels[v-1]
            if(last!==undefined){min=Math.min(min,level-last);max=Math.max(max,level-last)}
            last=level
          }
        }
      }
      // Identical simultaneous source and room tests without device latency.
      async function render(notes,mix,volume,guard=false){
        const c=new OfflineAudioContext(2,48000,48000)
        let dest=c.destination
        if(guard){
          await c.audioWorklet.addModule('./worklet.js')
          dest=new AudioWorkletNode(c,'midi-output',{outputChannelCount:[2]})
          dest.connect(c.destination)
        }
        const s=new MidiSampler(c,dest,bank)
        s.adjust({mix,gain:playerGain(volume)})
        s.live(notes.flatMap(([k,v,t])=>[[t,HIT,k,strike(k,v).speed],[t+.7,UP,k,0]]).sort((a,b)=>a[0]-b[0]))
        const b=await c.startRendering()
        return [b.getChannelData(0),b.getChannelData(1)]
      }
      const peak=pair=>Math.max(...pair.map(x=>x.reduce((m,v)=>Math.max(m,Math.abs(v)),0)))
      const note=[[60,85,0]]
      const dry=await render(note,0,76),wet=await render(note,1,76)
      const diff=wet.map((x,k)=>x.map((v,i)=>v-dry[k][i]))
      const roll=Array.from({length:30},(_,i)=>[36+i,120,i*.025])
      const normal=await render(roll,1,76)
      const loud=await render(roll,1,100)
      const canGuard=!!new OfflineAudioContext(2,1,48000).audioWorklet
      const guarded=canGuard?await render(roll,1,100,true):null
      return {layers:bank.layers.length,min,max,direct:peak(dry.map(x=>x.slice(0,192))),
        early:peak(diff.map(x=>x.slice(0,192))),room:peak(diff),peak:peak(normal),
        loud:peak(loud),guarded:guarded&&peak(guarded)}
    })
    console.log(width,result)
    assert.equal(result.layers,width>760?5:3)
    assert(result.min>0&&result.max<.75,'uneven velocity response')
    assert(result.direct>1e-4&&result.early<1e-6&&result.room>1e-4,'direct attack and room')
    assert(result.peak>.2&&result.peak<1,'nominal chord overload')
    assert(result.loud>1,'stress case must drive the guard')
    if(result.guarded!==null)assert(result.guarded>.98&&result.guarded<.986)
    await p.close()
  }
}finally{await browser.close();site.close()}
