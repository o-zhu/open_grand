import {build} from 'esbuild'
import {createHash} from 'node:crypto'
import {repertoire} from '../src/score/score.mjs'
import recordings from '../src/audio/concerts.json' with {type:'json'}
import {cpSync,rmSync,mkdirSync,copyFileSync,existsSync,readFileSync,writeFileSync} from 'node:fs'
rmSync('dist',{recursive:true,force:true});mkdirSync('dist')
const opts={bundle:true,format:'esm',minify:true,target:['safari17','chrome120','firefox121'],legalComments:'eof',charset:'utf8',loader:{'.wasm':'binary'}}
await build({...opts,entryPoints:['src/board/worker.mjs'],outfile:'dist/field.js'})
await build({...opts,entryPoints:{app:'src/app.mjs',methods:'src/methods.mjs',audition:'src/audio/audition.mjs'},splitting:true,outdir:'dist',chunkNames:'assets/[name]-[hash]'})
await build({...opts,entryPoints:['src/audio/worklet.mjs'],outfile:'dist/worklet.js'})
await build({...opts,entryPoints:['src/audio/export.mjs'],outfile:'dist/export.js'})
// Keep the FLAC encoder self-contained for the portable player. Supply
// Emscripten's wasmBinary directly rather than resolving a remote URL.
const codecDir='node_modules/libflacjs/dist/libflac.min.wasm.'
const wasm=readFileSync(codecDir+'wasm').toString('base64')
const loader=readFileSync(codecDir+'js','utf8')
const hook='var Module=Module||{};'
if(!loader.includes(hook))throw Error('Check libFLAC binary embedding')
const codec=loader.replace(hook,hook+'Module.wasmBinary=Uint8Array.from(atob("'+wasm+'"),c=>c.charCodeAt(0));')
await build({...opts,entryPoints:['src/audio/flac.mjs'],banner:{js:codec},outfile:'dist/flac.js'})
for(const f of ['open-grand.jpg','index.html','style.css','mark.svg','grand.svg','grand-32.png','favicon.ico','apple-touch-icon.png','methods.html','methods.css'])if(existsSync('src/'+f))copyFileSync('src/'+f,'dist/'+f)
cpSync('assets/instrument','dist/instrument',{recursive:true,filter:p=>!p.endsWith('.DS_Store')})
mkdirSync('dist/score')
mkdirSync('dist/lune')
copyFileSync('assets/score/NOTICE.txt','dist/score/NOTICE.txt')
const files=['hall.wav','layers.json',...[18,44,68,91,115].map(v=>'keys-'+v+'.mp3')]
for(const [name,n] of [['pires',5],['cho',2]])for(let i=0;i<n;i++)files.push(name+'-'+i+'.bin')
for(const {file,performanceID:id} of repertoire){
  copyFileSync('assets/score/'+file,'dist/score/'+file)
  const r=recordings[id]
  if(!r)continue
  const midi=file.endsWith('.mid')?readFileSync('assets/score/'+file):
    Buffer.from(JSON.parse(readFileSync('src/score/'+id+'.json')).midi,'base64')
  if(createHash('sha256').update(midi).digest('hex')!==r.midiSha256)
    throw Error('The concert audio and MIDI do not match for '+id)
  for(let i=0;i<Math.ceil(r.frames/r.chunk);i++)files.push('recital-'+id+'-'+i+'.bin')
}
for(const file of files)copyFileSync('assets/lune/'+file,'dist/lune/'+file)
copyFileSync('docs/calibration.json','dist/calibration.json')
copyFileSync('src/audio/physical.wasm','dist/physical.wasm')
for(const [file,font,style] of [['serif','eb-garamond','normal'],['italic','eb-garamond','italic'],['sans','outfit','normal']])
  copyFileSync('node_modules/@fontsource/'+font+'/files/'+font+'-latin-400-'+style+'.woff2','dist/'+file+'.woff2')
writeFileSync('dist/style.css','\n'+readFileSync('src/performance-credits.css','utf8'),{flag:'a'})
const licenses=[]
if(existsSync('LICENSE'))licenses.push(readFileSync('LICENSE','utf8'))
licenses.push(readFileSync('NOTICE.txt','utf8'))
const score=readFileSync('dist/score/NOTICE.txt','utf8')
licenses.push(score)
for(const mod of ['three','@fontsource/eb-garamond','@fontsource/outfit','esbuild','meshoptimizer','delaunator','robust-predicates','opensheetmusicdisplay','fflate','midi-file','libflacjs']){
  const l=['LICENSE','LICENSE.txt','LICENSE.md','LICENSE.MD','LICENSE.TXT','LICENSE-MIT'].find(f=>existsSync('node_modules/'+mod+'/'+f))
  if(!l)throw Error('No license found for '+mod)
  licenses.push(mod+'\n'+readFileSync('node_modules/'+mod+'/'+l,'utf8'))
}
// Preserve the webpack companion notice for the browser chunk and
// include it in the offline player's combined notices as well.
const companion='opensheetmusicdisplay.min.js.LICENSE.txt'
copyFileSync('node_modules/opensheetmusicdisplay/build/'+companion,'dist/assets/'+companion)
licenses.push(readFileSync('dist/assets/'+companion,'utf8'))
writeFileSync('dist/licenses.txt',licenses.join('\n\n'))
