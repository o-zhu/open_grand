import {muteOutput} from './silent.mjs'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import {zipSync,strToU8} from 'fflate'
import {writeMidi} from 'midi-file'

const out = 'private/score/checks'
await mkdir(out,{recursive:true})
await build({entryPoints:['src/score/score.mjs'],bundle:true,format:'esm',splitting:true,outdir:out,minify:true})
const browser = await chromium.launch({channel:'chrome',headless:true})
try {
  const page = await browser.newPage({reducedMotion:'reduce'})
  await muteOutput(page)
  const unexpected = []
  page.on('pageerror',err=>unexpected.push(err.message))
  page.on('console',m=>{if (m.type()==='warning' || m.type()==='error') console.warn(m.text().slice(0,300))})
  await page.route('**/*',r=>{
    const {origin,pathname} = new URL(r.request().url())
    if (origin==='http://local.test') {
      if (pathname==='/') return r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><body style="margin:0"><div id="host" style="width:100%;height:100vh"></div>'})
      if (/^\/[\w-]+\.js$/.test(pathname)) return r.fulfill({path:out+pathname,contentType:'text/javascript'})
      if (/^\/score\/[\w-]+\.(mxl|musicxml|mid)$/.test(pathname)) return r.fulfill({path:'assets'+pathname})
    }
    unexpected.push(r.request().url())
    return r.abort()
  })
  await page.goto('http://local.test/')
  const ids = await page.evaluate(async()=>{
    window.api = await import('./score.js')
    return api.repertoire.map(s=>s.id)
  })
  // Performed notes and sustain changes are independent of notation cues.
  // MIDI files use a time-proportional piano roll.
  const expected={
    debussy:[1501,266,781],chopin:[604,126,189],zimerman:[14533,2724,0],
    bach:[1845,132,1030],mendelssohn:[1320,194,604],nutcracker:[6053,350,0],smile:[1621,216,0],bells:[194,34,90]
  }
  assert.deepEqual(ids,Object.keys(expected))
  for (const [width,height] of [[1000,240],[360,170]]) {
    await page.setViewportSize({width,height})
    for (const id of ids) {
      const info = await page.evaluate(async id=>{
        window.view?.dispose()
        const score = window.score = await api.loadScore(id)
        window.seek = null
        window.view = await api.mountScore(host,score,t=>window.seek=t)
        const {duration,notes,pedals,cues=[]} = score
        const ordered=cues.every(({time},i)=>time>=(cues[i-1]?.time??0)&&time<=duration)
        const roll=host.querySelector('canvas')
        if(roll){
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
          view.update(notes.at(-1).time)
          const ctx=roll.getContext('2d')
          const pixels=ctx.getImageData(0,0,roll.width,roll.height)
          if(new Set(new Uint32Array(pixels.data.buffer)).size<8)throw Error('Blank piano roll')
        }
        let misses = 0
        for (const c of cues) {
          view.update(c.time)
          const cursor = host.querySelector('rect[opacity=".105"]')
          const head = host.querySelector('.open-grand-playing')
          if (!cursor || !head || Math.abs(cursor.getBBox().x+10.5-head.getBBox().x-head.getBBox().width/2)>16) misses++
        }
        const valid = notes.every((n,i)=>n.time>=0 && n.time>=(notes[i-1]?.time || 0) && n.velocity>=1 && n.velocity<=127 && n.midi>=21 && n.midi<=108 && n.duration>0 && n.time+n.duration<=duration+.001)
        const alternating = pedals.every((p,i)=>p.time>=(pedals[i-1]?.time || 0) && p.down===(i%2===0) && p.time<=duration)
        const repeats = cues.filter((c,i)=>c.index<(cues[i-1]?.index || 0)).length
        const indices = [...new Set(cues.map(c=>c.index))]
        const last = host.querySelector('.open-grand-playing')?.getBoundingClientRect()
        view.update(0)
        return {id,duration,ordered,roll:!!roll,n:notes.length,cues:cues.length,bars:indices.length,pedals:pedals.length,misses,valid,alternating,repeats,lastY:last?.y,pages:host.querySelectorAll('svg').length,opening:notes.slice(0,4).map(n=>n.midi)}
      },id)
      console.log(width,JSON.stringify(info))
      assert.ok(info.valid && info.alternating && info.ordered)
      assert.deepEqual([info.n,info.pedals,info.cues],expected[id],id)
      assert.equal(info.roll,id==='zimerman'||id==='nutcracker'||id==='smile')
      if(!info.roll){
        assert.ok(info.pages>1)
        assert.ok(info.lastY>=0 && info.lastY<height)
      }
      assert.equal(info.repeats,0)
      assert.equal(info.misses,0)
      if (id==='debussy') assert.deepEqual(info.opening,[68,65,80,77])
      await page.screenshot({path:out+'/'+id+'-'+width+'.png'})
      await page.mouse.click(width*.82,height*.5)
      assert.ok(await page.evaluate(()=>seek>0 && seek<score.duration))
    }
  }
  const fixture = `<score-partwise version="4.0"><work><work-title>Two tempi</work-title></work>
    <part-list><score-part id="p"><part-name>Keys</part-name></score-part></part-list>
    <part id="p"><measure number="1"><attributes><divisions>2</divisions></attributes>
    <direction><direction-type><dynamics><p/></dynamics></direction-type><sound tempo="60" damper-pedal="yes"/></direction>
    <note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><tie type="start"/></note>
    <note><chord/><pitch><step>E</step><octave>4</octave></pitch><duration>2</duration></note>
    <direction><direction-type><dynamics><f/></dynamics></direction-type><sound tempo="120"/></direction>
    <note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><tie type="stop"/></note>
    <note><grace/><pitch><step>F</step><octave>4</octave></pitch></note>
    <note><pitch><step>G</step><octave>4</octave></pitch><duration>2</duration></note>
    <sound damper-pedal="no"/>
    <backup><duration>6</duration></backup>
    <note><pitch><step>C</step><octave>3</octave></pitch><duration>6</duration><voice>2</voice></note>
    </measure></part></score-partwise>`
  const mxl = zipSync({
    'META-INF/container.xml':strToU8('<container><rootfiles><rootfile full-path="part/main.xml"/></rootfiles></container>'),
    'wrong.xml':strToU8('<not-a-score/>'),'part/main.xml':strToU8(fixture)
  })
  const imported = await page.evaluate(async({fixture,mxl})=>{
    view.dispose()
    const timewise = fixture.replaceAll('score-partwise','score-timewise')
      .replace('<part id="p"><measure number="1">','<measure number="1"><part id="p">')
      .replace('</measure></part>','</part></measure>')
    const result = []
    for (const f of [new File([fixture],'local.musicxml'),new File([Uint8Array.from(mxl)],'local.mxl'),new File([timewise],'timewise.xml')]) {
      const {title,notes,pedals,duration} = await api.loadScore(f)
      result.push({title,notes,pedals,duration})
    }
    return result
  },{fixture,mxl:[...mxl]})
  assert.deepEqual(imported[0],imported[1])
  assert.deepEqual(imported[0],imported[2])
  const sample = imported[0]
  assert.equal(sample.title,'Two tempi')
  assert.equal(sample.duration,2)
  assert.equal(sample.notes.length,5)
  assert.ok(sample.notes[0].duration>1.4)
  assert.equal(sample.notes.at(-1).time,1.5)
  assert.ok(sample.notes.at(-1).velocity>sample.notes[0].velocity)
  assert.deepEqual(sample.pedals,[{time:0,down:true},{time:2,down:false}])
  const partial=await page.evaluate(async xml=>{
    const f=new File([xml.replace('damper-pedal="yes"','damper-pedal="46.5"')],'depth.musicxml')
    return (await api.loadScore(f)).pedals
  },fixture)
  assert.deepEqual(partial,[{time:0,down:.465},{time:2,down:false}])
  const midi = writeMidi({header:{format:1,ticksPerBeat:480},tracks:[
    [{deltaTime:0,type:'setTempo',microsecondsPerBeat:500000},{deltaTime:480,type:'setTempo',microsecondsPerBeat:1000000},{deltaTime:480,type:'endOfTrack'}],
    [{deltaTime:0,type:'controller',controllerType:64,value:127,channel:0},{deltaTime:0,type:'noteOn',noteNumber:60,velocity:80,channel:0},
     {deltaTime:960,type:'noteOff',noteNumber:60,velocity:0,channel:0},{deltaTime:0,type:'controller',controllerType:64,value:0,channel:0},{deltaTime:0,type:'endOfTrack'}],
  ]})
  const roll = await page.evaluate(async bytes=>{
    const s = await api.loadScore(new File([Uint8Array.from(bytes)],'Tempo.mid'))
    seek = null
    window.view = await api.mountScore(host,s,t=>window.seek=t)
    return s
  },midi)
  assert.equal(roll.notes[0].duration,1.5)
  assert.deepEqual(roll.pedals,[{time:0,down:true},{time:1.5,down:false}])
  await page.locator('canvas').click()
  assert.ok(await page.evaluate(()=>seek>0 && seek<1.5))
  const rejected = await page.evaluate(async()=>{
    view.dispose()
    try { await api.loadScore(new File(['<bad>'],'bad.xml')); return false }
    catch { return host.children.length===0 }
  })
  assert.ok(rejected)
  assert.deepEqual(unexpected,[])
  console.log('MusicXML, compressed MXL, MIDI, viewport and playback checks passed.')
} finally { await browser.close() }
