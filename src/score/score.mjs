import { unzipSync } from 'fflate'
import { readMidi } from './midi.mjs'
import { readXml } from './xml.mjs'
import { perform } from './performance.mjs'
import { mountRoll } from './roll.mjs'

import pires from './pires.json' with { type: 'json' }
import cho from './cho.json' with { type: 'json' }

import bach from './bach.json' with { type: 'json' }
import wang from './wang.json' with { type: 'json' }

// Each edition embeds the approved MIDI verbatim for offline playback.
// Cues map zero-based XML measures and quarter offsets to the first
// attack in score order. Tied positions interpolate between attacks.
const editions = { pires, cho, bach, wang }
function performanceTrack({midi,cues}) {
  const bytes = Uint8Array.from(atob(midi), ch=>ch.charCodeAt(0))
  const {notes,pedals,continuousPedals,duration} = readMidi(bytes)
  return {notes,pedals,continuousPedals,duration,cues:cues.map(([index,q,time])=>({index,q,time}))}
}

const studies = [
  { id:'debussy', performanceID:'pires', title:'Clair de lune', composer:'Claude Debussy', catalogue:'Suite bergamasque, L. 75 · III', file:'debussy-clair-de-lune.mxl' },
  { id:'chopin', performanceID:'cho', title:'Prelude in E minor', composer:'Frédéric Chopin', catalogue:'Op. 28, No. 4', file:'chopin-prelude-op28-4.mxl' },
  { id:'zimerman', performanceID:'zimerman', title:'Piano Sonata No. 2', composer:'Frédéric Chopin', catalogue:'B-flat minor, Op. 35 · I–IV', file:'zimerman-op35.mid' },
  { id:'bach', performanceID:'bach', title:'Prelude & Fugue in C minor', composer:'J. S. Bach', catalogue:'WTC I · BWV 847', file:'bach-bwv847.musicxml' },
  { id:'mendelssohn', performanceID:'wang', title:'Song Without Words', menuTitle:'Song Without Words · Op. 67 No. 2', composer:'Felix Mendelssohn', catalogue:'F-sharp minor, Op. 67 No. 2', file:'mendelssohn-op67-2.musicxml' },
  { id:'nutcracker', performanceID:'son', title:'The Nutcracker Suite', composer:'P. I. Tchaikovsky', catalogue:'Three dances · arr. Mikhail Pletnev', file:'tchaikovsky-nutcracker.mid' },
  { id:'smile', performanceID:'kusuma', title:'Die With A Smile', composer:'Lady Gaga & Bruno Mars', catalogue:'Piano arrangement by Riyandi Kusuma', file:'die-with-a-smile.mid' },
]
const finale = { id:'bells', title:'Vesper Bells', composer:'6.3 Astra Original', catalogue:'Étude in D-flat major', file:'vesper-bells.musicxml' }

// Vesper Bells closes the program even when the listener adds a local file.
export function playlist(imported) {
  return imported ? [...studies, imported, finale] : [...studies, finale]
}
export const repertoire = playlist()

const maxSize = 16 * 1024 * 1024
function xmlDocument(bytes) {
  const encoding = bytes[0] === 255 ? 'utf-16le' : bytes[0] === 254 ? 'utf-16be' : 'utf-8'
  const text = new TextDecoder(encoding).decode(bytes)
  if (/<!ENTITY\b/i.test(text)) throw new Error('Please export MusicXML without XML entities.')
  const xml = new DOMParser().parseFromString(text, 'application/xml')
  if (xml.querySelector('parsererror')) throw new Error('Could not read the XML. Try exporting as MusicXML again.')
  return xml
}
function unpack(bytes) {
  let total = 0, count = 0
  const entries = unzipSync(bytes, {filter: file => {
    if (++count > 512) throw new Error('Too many archive entries.')
    if (!/\.(?:musicxml|xml)$/i.test(file.name)) return false
    total += file.originalSize
    if (!file.originalSize || total > maxSize) throw new Error('Archive too large.')
    return true
  }})
  const manifest = entries['META-INF/container.xml']
  const name = manifest && xmlDocument(manifest).querySelector('rootfile')?.getAttribute('full-path')
  const score = entries[name] || entries[Object.keys(entries).find(n=>!n.startsWith('META-INF/'))]
  if (!score) throw new Error('MusicXML missing from archive.')
  return score
}

async function sourceFile(preset){
  const response=await fetch('./score/'+preset.file)
  if(!response.ok)throw Error('Could not load '+preset.title+'.')
  return response.blob()
}
function notationSource(bytes){
  if(bytes[0]!==80||bytes[1]!==75)return xmlDocument(bytes)
  let data
  try { data = unpack(bytes) }
  catch { throw new Error('Could not unpack this MXL. Try an uncompressed MusicXML export.') }
  return xmlDocument(data)
}

export async function loadScore(fileOrId, deferNotation=false) {
  const preset = typeof fileOrId === 'string' ? repertoire.find(item=>item.id === fileOrId) : null
  const edition = editions[preset?.performanceID]
  // These four editions already contain the exact performance and cues.
  // On the player, wait for Score before opening the engraving source.
  if(deferNotation && edition){
    return {...preset,...performanceTrack(edition),loadXML:async()=>{
      const file=await sourceFile(preset)
      if(!file.size||file.size>maxSize)throw Error('Invalid score size.')
      return notationSource(new Uint8Array(await file.arrayBuffer()))
    }}
  }
  let file = fileOrId
  if (typeof file === 'string') {
    if (!preset) throw new Error('Unknown score.')
    file = await sourceFile(preset)
  }
  if (!file?.size || file.size > maxSize) throw new Error('Choose a MusicXML or MIDI file up to 16 MB.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const fallback = file.name?.replace(/\.[^.]*$/, '') || 'Untitled'
  let score
  if (bytes[0] === 77 && bytes[1] === 84 && bytes[2] === 104 && bytes[3] === 100) {
    score = { ...readMidi(bytes, fallback), ...preset }
  } else {
    const xml = notationSource(bytes)
    if(edition)score = {...preset,xml,...performanceTrack(edition)}
    else {
      const music = readXml(xml)
      score = { title:music.title || fallback, composer:music.composer || 'MusicXML', ...preset, xml, ...perform(music, preset?.id) }
    }
  }
  if (!score.notes.length) throw new Error('No playable piano notes found between A0 and C8.')
  if (!Number.isFinite(score.duration) || score.duration > 14400) throw new Error('Please choose a piece under four hours.')
  return score
}

export async function mountScore(element, score, onSeek = ()=>{}, current = ()=>true) {
  if (score.loadXML || score.xml && score.xml.getElementsByTagName('note').length <= 7000) {
    try {
      const [{mountNotation},xml]=await Promise.all([import('./notation.mjs'),score.xml??score.loadXML()])
      if(!current())return null
      return await mountNotation(element, {...score,xml}, onSeek)
    } catch (err) {
      if(!current())return null
      console.warn('Using piano roll for this engraving.', err)
    }
  }
  return mountRoll(element, score, onSeek)
}
