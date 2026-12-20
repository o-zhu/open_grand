// Export exactly the event streams that drive the featured performances.
import {mkdirSync,readFileSync,writeFileSync,copyFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {repertoire} from '../src/score/score.mjs'
import {readMidi} from '../src/score/midi.mjs'
import studies from '../src/score/studies.json' with {type:'json'}

const target='outputs/MIDI'
mkdirSync(target,{recursive:true})
const names={
  pires:'Debussy - Clair de lune - Pires',
  cho:'Chopin - Prelude in E minor - Cho',
  zimerman:'Chopin - Sonata No. 2 - Zimerman',
  bach:'Bach - Prelude and Fugue BWV 847 - Ólafsson',
  wang:'Mendelssohn - Op. 67 No. 2 - Wang',
  son:'Tchaikovsky - The Nutcracker Suite - Son',
  kusuma:'Lady Gaga & Bruno Mars - Die With A Smile - Kusuma'
}
const manifest=[]
for(const {id,performanceID:study,composer,title,catalogue,file} of repertoire){
  if(!study)continue
  const bytes=file.endsWith('.mid')?readFileSync('assets/score/'+file):
    Buffer.from(JSON.parse(readFileSync('src/score/'+study+'.json')).midi,'base64')
  const sha256=createHash('sha256').update(bytes).digest('hex')
  if(sha256!==studies[study])throw Error('Unmatched edition '+study)
  const {notes,duration}=readMidi(bytes)
  const name=(names[study]||id)+'.mid'
  writeFileSync(target+'/'+name,bytes)
  manifest.push({composer,title,catalogue,file:name,seconds:duration,notes:notes.length,sha256})
  console.log(name,notes.length,'notes')
}
copyFileSync('assets/score/NOTICE.txt',target+'/NOTICE.txt')
writeFileSync(target+'/studies.json',JSON.stringify(manifest,null,2)+'\n')
