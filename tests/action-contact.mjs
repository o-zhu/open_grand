// Exercise the mechanical trajectory against the actual isolated-string solve.
// Never pass a *live* performance DSP here, since probe resets the note.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {strike,stateAt,setContactModel} from '../src/action/action.mjs'
import {check,blow} from '../src/action/linkage.mjs'
import {makeDSP} from '../src/audio/voicing.mjs'
import {scale,blows} from '../src/audio/scale.mjs'

const wasm=new WebAssembly.Module(readFileSync(new URL('../src/audio/physical.wasm',import.meta.url)))
const model=JSON.parse(readFileSync(new URL('../src/audio/model.json',import.meta.url)))
const {d}=makeDSP(wasm,scale,48000,model)
let count=0,multiple=0,shortest=Infinity,longest=0,worstError=0
setContactModel((midi,v)=>{
  const i=midi-21
  d.probe(i,blows[v])
  const contact=d.diagnostic(i,0),rebound=d.diagnostic(i,1)
  if(d.diagnostic(i,5)>1)multiple++
  assert.ok(contact>0&&Number.isFinite(contact))
  assert.ok(rebound>=0&&Number.isFinite(rebound))
  shortest=Math.min(shortest,contact)
  longest=Math.max(longest,contact)
  count++
  return {contact,rebound}
})
try{
  for(let m=21;m<=108;m++)for(const v of [1,8,31,64,92,110,127]){
    const p=strike(m,v)
    assert.equal(stateAt(m,v,p.delay+.5*p.contact).phase,'Contact')
    const elapsed=p.caught-p.contact-p.delay
    const distance=p.rebound*elapsed+.5*9.80665*elapsed**2
    worstError=Math.max(worstError,Math.abs(distance*1000-check))
    assert.ok(Math.abs((1-stateAt(m,v,p.caught).hammer)*blow-check)<1e-7)
    assert.equal(stateAt(m,v,p.caught+.2,0).phase,'Rest')
  }
}finally{
  setContactModel(null)
}
assert.equal(count,616)
assert.ok(worstError<1e-7)
console.log('Isolated DSP → action checks passed', {count,multiple,shortest,longest,worstErrorMm:worstError})
