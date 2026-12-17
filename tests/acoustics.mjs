import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {makeDSP,voicing} from '../src/audio/voicing.mjs'
import {scale,blows} from '../src/audio/scale.mjs'
import model from '../src/audio/model.json' with {type:'json'}

const module=new WebAssembly.Module(readFileSync(new URL('../src/audio/physical.wasm',import.meta.url)))
const sim=(refine=1)=>makeDSP(module,scale,48000,model,0,refine).d
const d=sim(),refined=sim(4)
const r=(d,i,k)=>d.diagnostic(i,k)
const summary=a=>{
  a.sort((x,y)=>x-y)
  const q=p=>+a[Math.floor(p*(a.length-1))].toPrecision(6)
  return {min:q(0),median:q(.5),p95:q(.95),max:q(1)}
}
const norm=[],loss=[],returned=[],ms=[],forces=[],durationErrorUs=[],forceRelative=[],speedAbsolute=[]
const bonds=scale.map(c=>voicing(c,model))
const tension=bonds.reduce((s,b)=>s+b.count*b.tension,0)
assert.equal(bonds.reduce((s,b)=>s+b.count,0),243)
assert.ok(bonds.every((b,i)=>b.B>0&&b.tension>0&&b.power>1&&b.K>0&&b.hz>(bonds[i-1]?.hz||0)))
let multiple=0, negative=0
for(const soft of [0,1]){
  d.pedal(67,soft);refined.pedal(67,soft)
  for(let i=0;i<88;i++){
    const a=k=>r(d,i,k),b=k=>r(refined,i,k)
    for(let v=1;v<=127;v++){
      d.probe(i,blows[v])
      const gross=a(3)
      const balance=(a(15)+a(14)+a(30)+a(4)-gross)/gross
      assert.ok(Number.isFinite(balance)&&a(2)>0&&a(1)>0&&a(5)>=1&&a(0)>0&&a(17)<.019,
        JSON.stringify({i,v,soft,balance,t:a(0),r:a(1),force:a(2),impacts:a(5),age:a(17)}))
      if(a(4)<0)negative++
      norm.push(Math.abs(balance));loss.push(a(4)/gross);returned.push(a(15)/gross)
      forces.push(a(2));ms.push(a(0)*1e3)
      if(a(5)>1)multiple++
      if([1,8,31,64,92,110,127].includes(v)){
        refined.probe(i,blows[v])
        durationErrorUs.push(Math.abs(a(0)-b(0))*1e6)
        forceRelative.push(Math.abs(a(2)/b(2)-1))
        speedAbsolute.push(Math.abs(a(1)-b(1)))
      }
    }
  }
}
console.log(JSON.stringify({count:norm.length,multiple,negative,sumOfWireTensionsN:tension,
  timeMs:summary(ms),forceN:summary(forces),netFeltFraction:summary(loss),remainingHammerFraction:summary(returned),relativeEnergyBalanceError:summary(norm),
  quadrupledSubsteps:{count:durationErrorUs.length,durationErrorUs:summary(durationErrorUs),relativeForceError:summary(forceRelative),reboundAbsMps:summary(speedAbsolute)}
},null,2))
assert.ok(Math.max(...norm)<.0001)
assert.ok(negative===0)
assert.ok(summary(forceRelative).p95<.02&&summary(durationErrorUs).p95<50)
