import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {scale,blows} from '../../src/audio/scale.mjs'
import {concertPreset,plan} from '../../src/audio/sequence.mjs'
import {laboratory} from '../../src/audio/analysis.mjs'
import {Engine} from '../../src/audio/engine.mjs'

export const rate=48000
const wasm=name=>new WebAssembly.Module(readFileSync('src/audio/'+name+'.wasm'))
const module=wasm('mechanism')
const lune={code:wasm('lune'),parameters:readFileSync('src/audio/lune.bin'),blows}
laboratory(module).voicing(concertPreset.voice)

// Use the same score edits and instrument for the plate and the soundtrack.
export function performanceAtSource(piece,arrange=sheet=>sheet){
  assert(/^[a-z0-9_-]+$/.test(piece),'Invalid piece ID')
  const sheet=JSON.parse(readFileSync('private/lab/'+piece+'.json'))
  assert.equal(sheet.id,piece,'Unknown performance')
  return plan(arrange(sheet))
}

export function instrument(song,plate=false){
  // Keep the original study build for the film's signed mode coordinates.
  // No microphone or room output from that build enters the soundtrack.
  const e=new Engine(plate?wasm('physical'):module,scale,rate,undefined,lune)
  e.watch(plate)
  e.apply(concertPreset)
  e.scheduleFrom(song.events,0,null,{64:concertPreset.sustain})
  return e
}
