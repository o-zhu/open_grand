// Offline Ritz solve. Keep this module free of DOM and Web Audio globals.
import solved from './modes.json' with { type: 'json' }
import packed from './admittance.json' with { type: 'json' }
export const modes = solved.modes
const smooth=x => x*x*(3-2*x)
const support=hz=>smooth(Math.min(1,(hz-30)/20,(1200-hz)/250))
export function boardDB(midi, hz) {
  const row=solved.colour[midi-21]
  if (!row || !(hz>30 && hz<1200)) return 0
  const index=24*Math.log2(hz/30), i=Math.floor(index)
  const mix=support(hz)
  return (row[i]+(row[i+1]-row[i])*(index-i)) * mix / 25
}

// Mean-normalized real point mobility, before the host's voicing limit.
// Decode a key lazily. AudioWorklet lacks the window.atob helper.
const digits='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const admittanceRows=[]
function unpack(index) {
  const bytes=packed[index], row=new Uint8Array(130)
  for(let i=0;i<row.length;i++) {
    const p=Math.floor(i*8/6)
    const bitPair=64*digits.indexOf(bytes[p])+digits.indexOf(bytes[p+1])
    row[i]=(bitPair>>(4-2*(i%3)))&255
  }
  admittanceRows[index]=row
  return row
}
export function bridgeAdmittance(midi,hz) {
  if (!Number.isInteger(midi) || midi<21 || midi>108 || !(hz>30 && hz<1200))return 1
  const row=admittanceRows[midi-21]??unpack(midi-21)
  const index=24*Math.log2(hz/30), i=Math.floor(index)
  const mix=support(hz)
  const logRatio=(row[i]-196+(row[i+1]-row[i])*(index-i))/14
  return 2**(mix*logRatio)
}
