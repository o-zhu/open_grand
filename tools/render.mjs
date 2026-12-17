import fs from 'node:fs'
import path from 'node:path'
import {laboratory} from '../src/audio/analysis.mjs'
import {scale} from '../src/audio/scale.mjs'
import {settings,plan} from '../src/audio/sequence.mjs'
import {offline} from '../src/audio/offline.mjs'
const [id='debussy',seconds,output='outputs/'+id+'.wav',from='0',parameters,room,voicing,hall]=process.argv.slice(2)
const profile=parameters&&parameters!=='-'?JSON.parse(fs.readFileSync(parameters)):undefined
const module=new WebAssembly.Module(fs.readFileSync('src/audio/physical.wasm'))
const strike=laboratory(module,profile)
const value={...settings,hall:hall?+hall:settings.hall,mix:room?+room:settings.mix,voice:voicing?+voicing:settings.voice}
strike.voicing(value.voice)
const song=plan(JSON.parse(fs.readFileSync('private/lab/'+id+'.json')))
const duration=+(seconds||song.duration+2-from),offset=+from
const start=performance.now()
const {left:L,right:R,rate,buffer}=offline({module,profile,scale,events:song.events,offset,duration,value})
const wall=(performance.now()-start)*.001
let peak=0,power=0,aboveLiveKnee=0,side=0
for(let f=0;f<L.length;f++){
 const a=Math.max(Math.abs(L[f]),Math.abs(R[f]))
 peak=Math.max(peak,a)
 power+=L[f]*L[f]+R[f]*R[f]
 side+=(L[f]-R[f])**2
 // The offline render is linear even above the player's safety threshold.
 if(a>.90)aboveLiveKnee++
}
if(!Number.isFinite(power)||peak===0||side===0)throw Error('Nonfinite, silent or mono')
console.log(JSON.stringify({id,seconds:L.length/rate,wall,realtime:L.length/rate/wall,peak,rms:Math.sqrt(power/L.length*.5),aboveLiveKnee}))
fs.mkdirSync(path.dirname(path.resolve(output)),{recursive:true})
fs.writeFileSync(output,Buffer.from(buffer))
