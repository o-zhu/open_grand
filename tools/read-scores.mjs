// Run the same MusicXML reader in a DOM. Do not mirror user scores to disk.
import {build} from 'esbuild'
import {scale,blows} from '../src/audio/scale.mjs'
import {chromium} from 'playwright-core'
import fs from 'node:fs'
const dir='private/lab'
fs.mkdirSync(dir,{recursive:true})
for(const [name,data] of Object.entries({scale,blows}))fs.writeFileSync(dir+'/'+name+'.json',JSON.stringify(data))
await build({entryPoints:['src/score/score.mjs'],bundle:true,format:'esm',splitting:true,outdir:dir})
const browser=await chromium.launch({channel:'chrome',headless:true})
try {
 const page=await browser.newPage()
 await page.route('**/*',r=>{
   const p=new URL(r.request().url()).pathname
   if(p==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'})
   if(p.endsWith('.js') && !p.includes('..'))return r.fulfill({contentType:'text/javascript',path:dir+p})
   if(/^\/score\/[\w.-]+$/.test(p))return r.fulfill({path:'assets'+p})
   return r.abort()
 })
 await page.goto('http://local.test/')
 const scores=await page.evaluate(async()=>{
   const s=await import('./score.js')
   return await Promise.all(s.repertoire.map(async({id})=>{
     const {duration,notes,pedals}=await s.loadScore(id);return {id,duration,notes,pedals}
   }))
 })
 for(const s of scores)fs.writeFileSync(dir+'/'+s.id+'.json',JSON.stringify(s))
}finally{await browser.close()}
