import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {mkdirSync} from 'node:fs'

const root=fileURLToPath(new URL('../',import.meta.url))
process.chdir(root)
mkdirSync('private/qa',{recursive:true})
const geometry=['geometry','damper','damper-row','bass-dampers','casting','ribs','optics','finishes',
  'construction --packed','cabinet','legs','lid --packed','music-desk --packed','harp --packed','agraffes',
  'hammerbanks','keymortises --packed','front-gap','trapwork','lyre','check-wire','bass-web',
  'diagonal','tail-casting','capo-casting --packed','plate-plan','plate-shell --packed',
  'iron-finish','iron-joins','hitch-seat','waist --packed','fallboard --packed']
const groups={
  geometry,
  core:['action','physical-player','lune-decay','action-contact','crown',...geometry,
    'board','live-grid','live-projection','live-plate','force','force-pedal','playback','listening','backcheck','seek','transport','observation'],
  physics:['acoustics','ledger --fem','winding.py','upper.py','polarization','exchange','half-pedal','felt-load','hall','damper4','click4','forte','hall4','concert-room','stereo'],
  browser:['speaker-mute','score','keyboard','lune','lune --webkit','sync','sync --webkit','playlist','flac','playlist --webkit','flac --webkit','action-browser','instrument','fallboard-browser','trapwork --gpu','force-browser','chords','onsets','identity','site','methods-browser','live',
    'explore --full','explore --compat','site --webkit','methods-browser --webkit','live --webkit','explore --webkit','stage-performance',
    'retained-render','retained-render --webkit','entrypoints','entrypoints --webkit','plot-worker','plot-worker --webkit',
    'navigation','navigation --webkit','idle','idle --webkit'],
  portable:['site','methods-browser','live','explore'].flatMap(name=>[name+' --portable',name+' --portable --webkit']),
  velocity:['warm','scoring','stage','dry','muted'].flatMap(room=>[0,1,2].map(stop=>'response '+room+' '+stop)),
  concert:['headroom','chords']
}
const group=process.argv[2]
if(!Object.hasOwn(groups,group))throw Error('Unknown test group')
if(group==='concert')process.env.FULL_AUDIO='1'
for(const entry of groups[group]){
  const [name,...options]=entry.split(' ')
  console.log('\nRunning '+entry)
  const python=name.endsWith('.py')
  const executable=python?(process.env.PYTHON||'.venv/bin/python'):process.execPath
  const result=spawnSync(executable,['tests/'+name+(python?'':'.mjs'),...options],{stdio:'inherit'})
  if(result.error)throw result.error
  if(result.status!==0)process.exit(result.status||1)
}
console.log('\nPassed '+group)
