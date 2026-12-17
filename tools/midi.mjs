// Export exactly the event streams that drive the featured Lune II renders.
import {mkdirSync,readFileSync,writeFileSync,copyFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {repertoire} from '../src/score/score.mjs'
import {readMidi} from '../src/score/midi.mjs'
import concerts from '../src/audio/concerts.json' with {type:'json'}

const target='outputs/MIDI'
mkdirSync(target,{recursive:true})
const names={
  pires:'Debussy - Clair de lune - Pires',
  cho:'Chopin - Prelude in E minor - Cho',
  zimerman:'Chopin - Sonata No. 2 - Zimerman',
  bach:'Bach - Prelude and Fugue BWV 847 - Ólafsson',
  wang:'Mendelssohn - Op. 67 No. 2 - Wang'
}
const manifest=[]
for(const {id,performanceID:study,composer,title,catalogue,file} of repertoire){
  if(!concerts[study])continue
  const bytes=file.endsWith('.mid')?readFileSync('assets/score/'+file):
    Buffer.from(JSON.parse(readFileSync('src/score/'+study+'.json')).midi,'base64')
  const sha256=createHash('sha256').update(bytes).digest('hex')
  if(sha256!==concerts[study].midiSha256)throw Error('Unmatched edition '+study)
  const {notes,duration}=readMidi(bytes)
  const name=(names[study]||id)+'.mid'
  writeFileSync(target+'/'+name,bytes)
  manifest.push({composer,title,catalogue,file:name,seconds:duration,notes:notes.length,sha256})
  console.log(name,notes.length,'notes')
}
copyFileSync('assets/score/NOTICE.txt',target+'/NOTICE.txt')
writeFileSync(target+'/studies.json',JSON.stringify(manifest,null,2)+'\n')
