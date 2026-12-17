// Package the static release as one offline instrument. The two views
// share a file, and a query selects the listening study. No service worker,
// server, bundled reference audio or network access is required.
import {build} from 'esbuild'
import {gzipSync} from 'node:zlib'
import {appendFileSync,readdirSync,readFileSync,writeFileSync,mkdirSync,renameSync} from 'node:fs'
import {extname} from 'node:path'
import {repertoire} from '../src/score/score.mjs'
import assert from 'node:assert/strict'

const read=name=>readFileSync('dist/'+name)
const text=name=>read(name).toString('utf8')
const b64=name=>read(name).toString('base64')
const pack=s=>gzipSync(s,{level:9}).toString('base64')
const js=JSON.stringify
const data=(mime,file)=>'data:'+mime+';base64,'+b64(file)
const music=repertoire.map(p=>'score/'+p.file)
assert.equal(music.length,6)
assert(music.every(f=>/^score\/[\w-]+\.(mxl|musicxml|mid)$/.test(f)))
const art=['grand.bin','light.bin','rank.bin','motion.bin'].map(f=>'instrument/'+f)

const assets=names=>Object.fromEntries(names.map(n=>['./'+n,b64(n)]))
// Only change the app's own resource operations in its entry module. Other
// modules, including the MusicXML library, keep their normal globals.
async function entry(name,files,workers,expected){
  const source=text(name+'.js')
  let reads=0,urls=0
  const code=source.replace(/\bfetch\("(\.\/[^"]+)"/g,(all,key)=>{
    assert(['./physical.wasm','./score/','./instrument/'].includes(key))
    reads++
    return 'instrumentAsset('+js(key)
  }).replace(/\b(new Worker|addModule)\("\.\/([a-z]+\.js)"(,\{type:"module"\})?/g,(all,fn,key,options)=>{
    assert(Object.hasOwn(workers,key))
    assert.equal(!!options,fn==='new Worker')
    urls++
    return fn+'(instrumentModule('+js(key)+')'
  })
  assert.deepEqual([reads,urls],expected,'Check offline resources for '+name)
  const prelude=[
    'const instrumentBank='+js(assets(files))+', instrumentScripts='+js(workers)+', moduleURLs=new Map();',
    'async function instrumentAsset(path){',
    '  if(!Object.hasOwn(instrumentBank,path)) throw Error("Missing piano asset "+path);',
    '  const x=instrumentBank[path];',
    '  if(Uint8Array.fromBase64) return new Response(Uint8Array.fromBase64(x));',
    '  const raw=atob(x), out=new Uint8Array(raw.length);',
    '  for(let i=0;i<out.length;i++)out[i]=raw.charCodeAt(i);',
    '  return new Response(out);',
    '}',
    'function instrumentModule(name){',
    '  if(name==="worklet.js")return instrumentScripts[name];',
    '  if(!moduleURLs.has(name))moduleURLs.set(name,URL.createObjectURL(new Blob([instrumentScripts[name]],{type:"text/javascript"})));',
    '  return moduleURLs.get(name);',
    '}'
  ].join('\n')
  const r=await build({
    stdin:{contents:prelude+'\n'+code,resolveDir:process.cwd()+'/dist',sourcefile:name+'.js'},
    bundle:true,write:false,minify:true,charset:'utf8',target:['safari17','chrome120','firefox121'],
    format:'esm',legalComments:'eof',metafile:true
  })
  assert.equal(r.outputFiles.length,1)
  for(const output of Object.values(r.metafile.outputs))assert.equal(output.imports.length,0)
  return r.outputFiles[0].text.replaceAll(
    'For license information please see opensheetmusicdisplay.min.js.LICENSE.txt',
    'For license information please see licenses.txt in Inside the sound')
}
// Chromium rejects file-origin blob module workers and worklets. Both
// workers are self-contained, so load them as strict classic scripts.
// Use an inline JavaScript URL for the worklet's distinct module loader.
const classic=script=>'(()=>{"use strict";\n'+script+'\n})()'
const app=await entry('app',['physical.wasm',...art,...music],
  {'worklet.js':data('text/javascript','worklet.js'),
    'field.js':classic(text('field.js')),
    'flac.js':classic(text('flac.js')),
    'export.js':classic(text('export.js'))},[3,5])
const audition=await entry('audition',['physical.wasm'],{},[1,0])
const methods=await entry('methods',[],{'audition.js':classic(audition)},[0,1])

const icon=data('image/png','grand-32.png')
const mark=data('image/svg+xml','mark.svg')
const poster=data('image/webp','instrument/poster.webp')
function view(name,code){
  const page=text(name+'.html')
  const styles=[...page.matchAll(/<link rel="stylesheet" href="([\w.-]+)">/g)]
    .map(m=>text(m[1])).join('\n')
    .replace(/url\(\.\/([a-z]+\.woff2)\)/g,(_,f)=>'url('+data('font/woff2',f)+')')
  const body=page.split(/<body[^>]*>/)[1].split('</body>')[0]
    .replace(/<script type="module" src="\.\/\w+\.js"><\/script>/g,'')
    .replaceAll('src="mark.svg"','src="'+mark+'"')
    .replaceAll('src="instrument/poster.webp"','src="'+poster+'"')
    .replaceAll(/href="(?:\.\/)?methods\.html"/g,'href="?inside=1"')
    .replaceAll('href="./"','href="?piece=debussy"')
    .replaceAll('href="./?piece=','href="?piece=')
    .replaceAll('href="./?camera=','href="?camera=')
    .replaceAll('href="./?vibrations=','href="?vibrations=')
    .replaceAll('href="?example=','href="?inside=1&amp;example=')
    .replaceAll(/href="(?:\.\/)?(calibration\.json|score\/NOTICE\.txt|licenses\.txt)"/g,
      (_,file)=>'data-attachment="'+file+'"')
  assert(!/<script\b|src="(?!data:)|href="(?![?#]|https:\/\/)/.test(body),'unexpected document resource')
  return {title:page.match(/<title>([^<]+)<\/title>/)[1],styles,body,code:pack(code)}
}
const pages={piano:view('index',app),inside:view('methods',methods)}
const attachments=['licenses.txt','score/NOTICE.txt','calibration.json']
const texts=Object.fromEntries(attachments.map(file=>[file,[extname(file)==='.json'?'application/json':'text/plain',text(file)]]))

async function launch(){
  const payload=document.getElementById('payload')
  const {pages,texts}=JSON.parse(payload.textContent)
  payload.remove()
  const inside=new URLSearchParams(location.search).has('inside')
  const v=inside?pages.inside:pages.piano
  document.title=v.title
  const sheet=document.createElement('style')
  sheet.textContent=v.styles
  document.head.append(sheet)
  document.querySelector('#startup').remove()
  if(!inside)document.body.dataset.view='piano'
  const pianoFiles=new Map(Array.from(document.querySelectorAll('script[id^="lune-"]'),el=>[el.id,el]))
  document.body.innerHTML=v.body
  for(const link of document.querySelectorAll('[data-attachment]')){
    const name=link.dataset.attachment,[type,content]=texts[name]
    link.href=URL.createObjectURL(new Blob([content],{type:type+';charset=utf-8'}))
    link.download=name.split('/').pop()
  }
  const decode=str=>{
    if(Uint8Array.fromBase64)return Uint8Array.fromBase64(str)
    const raw=atob(str), out=new Uint8Array(raw.length)
    for(let i=0;i<out.length;i++)out[i]=raw.charCodeAt(i)
    return out
  }
  globalThis.luneRead=async name=>{
    const el=pianoFiles.get('lune-'+name)
    if(!el)throw Error('Missing Lune II audio asset')
    return decode(el.textContent).buffer
  }
  const packed=new Blob([decode(v.code)])
  const script=new Response(packed.stream().pipeThrough(new DecompressionStream('gzip')))
  const tag=document.createElement('script')
  tag.type='module'
  tag.src=URL.createObjectURL(new Blob([await script.arrayBuffer()],{type:'text/javascript'}))
  await new Promise((resolve,reject)=>{
    tag.onload=resolve
    tag.onerror=()=>reject(Error('The embedded instrument could not load.'))
    document.head.append(tag)
  })
  URL.revokeObjectURL(tag.src)
}
const html='<!doctype html>\n<html lang="en"><head><meta charset="utf-8">'+
  '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'+
  '<meta name="theme-color" content="#14110f"><title>Open Grand · A concert grand in motion</title>'+
  '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; base-uri \'none\'; form-action \'none\'; script-src \'unsafe-inline\' \'wasm-unsafe-eval\' blob: data:; worker-src blob:; style-src \'unsafe-inline\'; img-src data: blob:; font-src data:; connect-src blob: data:">'+
  '<link rel="icon" href="'+icon+'"><style id="startup">body{background:#14110f;color:#f0ce91;font:24px Georgia;display:grid;place-items:center;min-height:95vh}</style></head>'+
  '<body><p>Opening Open Grand…</p><script type="application/json" id="payload">'+
  js({pages,texts}).replaceAll('<','\\u003c')+'</script>'
const footer='<script>('+launch.toString()+')().catch(e=>{console.error(e);document.body.textContent="Please open Open Grand in a recent desktop browser with WebAssembly and Web Audio."})</script></body></html>\n'
mkdirSync('outputs',{recursive:true})
const out='outputs/Open Grand.html'
// Keep each FLAC segment in its own inert element. Writing the long
// performance one segment at a time also keeps the build below V8's
// maximum string length.
const tmp=out+'.tmp'
writeFileSync(tmp,html)
let bytes=Buffer.byteLength(html)
for(const name of readdirSync('dist/lune').sort()){
  const raw='<script type="application/octet-stream" id="lune-'+name+'">'+b64('lune/'+name)+'</script>'
  appendFileSync(tmp,raw)
  bytes+=Buffer.byteLength(raw)
}
appendFileSync(tmp,footer)
renameSync(tmp,out)
console.log(out,bytes+Buffer.byteLength(footer),'bytes')
