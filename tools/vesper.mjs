// An original D-flat study for the listening comparison. Pitches are
// diatonic in D-flat major, durations are in eighths. + joins a chord.
import {writeFileSync} from 'node:fs'

const bars=[
  ['D2+A2:4 F3+C4:4','F4+A4+D5:3 F5 E5:2 C5:2','p','Dolce, con respiro'],
  ['B1+F2:4 A3+D4:4','F4+A4+C5:2 D5:2 B4:3 A4'],
  ['G1+D2:4 B2+F3:4','D4+F4+A4:3 B4 D5:2 A4:2'],
  ['A1+E2:4 G3+C4:4','G4+B4+E5:2 D5:2 E4+A4+C5:3 -'],
  ['D2 A2 F3 A3 C4 A3 F3 A2','A4+D5+F5:3 A5 F5:2 E5:2','mp','poco animato'],
  ['C2 G2 E3 A3 C4 A3 G3 E3','G4+B4+E5:2 C5:2 A4+C5:3 A4'],
  ['B1 F2 D3 F3 A3 C4 D4 F4','D5+F5:3 A5 B5:2 C6:2'],
  ['A1 E2 B2 C3 G3 E3 C3 B2','G5+B5:3 A5 E5+G5:2 C5:2'],
  ['G1+D2:2 F3 B3 D4:2 A3:2','D5+F5+A5:2 D6 F6 A6 F6 E6 D6','mf','come campane'],
  ['F1+C2:2 A2 E3 A3:2 C4:2','C6+E6:3 A5 C6 E6 F6 A6'],
  ['E1+B1:2 G2 D3 F3 B3 D4 F4','D6+G6+B6:2 A6 F6 D6:2 B5:2'],
  ['A1+E2:2 G3 B3 C4:2 G3:2','C6+E6:2 A6 G6 E6 C6 A5 G5'],
  ['D2+A2:4 F3+C4:4','F5+A5+D6:2 F6 A6 D7:2 A6:2','p','lontano'],
  ['B1+F2:4 D3+A3:4','F6:2 D6:2 F5+A5+C6:3 A5'],
  ['G1+D2:4 A1+E2:4','B4+D5+F5:3 A5 C5+E5:2 B4:2','pp','rit.'],
  ['D1+D2:4 A2+F3:4','D4+F4+A4+D5:8']
]
function staff(line,n,bar){
  let t=0
  const items=line.split(' ').map(token=>{
    const [p,d]=token.split(':')
    return {chord:p.split('+'),len:+d||1}
  })
  const result=items.map(({chord,len},i)=>{
    const beamable=k=>items[k]?.len===1&&items[k].chord[0]!=='-'
    let beam=''
    if(beamable(i)){
      const prev=t%4!==0&&beamable(i-1),next=t%4!==3&&beamable(i+1)
      if(prev||next)beam='<beam number="1">'+(prev?(next?'continue':'end'):'begin')+'</beam>'
    }
    t+=len
    return chord.map(([step,octave],j)=>{
      const pitch=step==='-'?'<rest/>':'<pitch><step>'+step+'</step>'+('BEADG'.includes(step)?'<alter>-1</alter>':'')+'<octave>'+octave+'</octave></pitch>'
      return '<note>'+(j?'<chord/>':'')+pitch+'<duration>'+len+'</duration><voice>'+n+'</voice><type>'+
        ({1:'eighth',2:'quarter',3:'quarter',4:'half',8:'whole'})[len]+'</type>'+(len===3?'<dot/>':'')+
        '<staff>'+n+'</staff>'+(j?'':beam)+'</note>'
    }).join('\n')
  })
  if(t!==8)throw Error('Incomplete measure '+bar+', staff '+n)
  return result.join('\n')
}
const direction=(item,below=false,sound='')=>'<direction placement="'+(below?'below':'above')+'"><direction-type>'+item+'</direction-type><staff>1</staff>'+sound+'</direction>'
const measures=bars.map(([left,right,level,words],i)=>{
  const n=i+1,m=['<measure number="'+n+'">']
  if(!i)m.push('<attributes><divisions>2</divisions><key><fifths>-5</fifths><mode>major</mode></key><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>')
  if(words)m.push(direction('<words font-style="italic">'+words+'</words>',false,!i?'<sound tempo="70"/>':''))
  if(level)m.push(direction('<dynamics><'+level+'/></dynamics>',true))
  if(n===9)m.push(direction('<octave-shift type="down" size="8" number="1"/>'))
  m.push(staff(right,1,n))
  if(n===14)m.push(direction('<octave-shift type="stop" size="8" number="1"/>'))
  m.push('<backup><duration>8</duration></backup>',staff(left,2,n))
  if(n===16)m.push('<barline location="right"><bar-style>light-heavy</bar-style></barline>')
  m.push('</measure>')
  return m.join('\n')
}).join('\n')
writeFileSync('assets/score/vesper-bells.musicxml',`<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
<work><work-title>Vesper Bells</work-title></work>
<identification><creator type="composer">6.3 Astra Original</creator></identification>
<part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
<part id="P1">
${measures}
</part>
</score-partwise>
`)
