"""Audit upper.json and the shipping DSP. No eigensolve or asset writes.

Run with .venv/bin/python tests/upper.py --cache-dir private/board/upper to include
both 848-mode references. Without a cache, run only the standalone checks.
"""
import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
import subprocess
import sys

for var in ('VECLIB_MAXIMUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','OMP_NUM_THREADS'):
    os.environ.setdefault(var,'2')
import numpy as np

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'tools/acoustics'))
from upper import cached,reduce,START,COUNT,POLES

# Use the exact release interface, including initialization and key/ear order.
# Zeroing just the outgoing taps must change the onset after bridge transit
# while leaving the structural state unchanged.
RUNTIME=r"""
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {prepare,interp} from './src/audio/voicing.mjs'
import {scale} from './src/audio/scale.mjs'
import fit from './src/audio/model.json' with {type:'json'}
import data from './src/audio/upper.json' with {type:'json'}
const mod=new WebAssembly.Module(fs.readFileSync('src/audio/physical.wasm'))
const rate=48000, keys=[48,78,104]
function setup(enabled){
  const d=new WebAssembly.Instance(mod,{env:Math}).exports
  const poles=new Set(), taps=new Set()
  prepare({...d,airbornePole(k,f,b){
    assert.equal(f,data.frequency[k])
    assert(Math.abs(b-2*Math.PI*f*.01)<1e-10)
    poles.add(k);d.airbornePole(k,f,b)
  },pressureTap(i,k,...a){
    const m=i+21, f=data.frequency[k]
    const x=[21,54,72,90,100,108], y=[.48,.45,.78,1,1.12,1.22]
    const j=x.findIndex((v,n)=>n>0&&m<=v)
    const key=y[j-1]+(y[j]-y[j-1])*(m-x[j-1])/(x[j]-x[j-1])
    const onset=10**(((fit.attack?interp(m,fit.attack,5):0)+(fit.close?.packet?interp(m,fit.close.packet):0))/20)
    const b=key*.158*(2100/f)**2.15*(2*Math.PI*f*.01)*data.peak[k]*onset/32760
    assert.equal(a.length,4)
    for(let l=0;l<4;l++){
      const ref=data.gain[k][4*i+l]*b
      assert(Math.abs(a[l]-ref)<1e-12*(1+Math.abs(ref)))
    }
    taps.add(k*88+i);d.pressureTap(i,k,...(enabled?a:[0,0,0,0]))
  }},scale,rate,fit)
  assert.equal(poles.size,80);assert.equal(taps.size,88*80)
  d.controls(0,0,.125)
  return {d,out:[0,1].map(i=>new Float32Array(d.memory.buffer,d.output(i),128))}
}
const live=setup(true), muted=setup(false), checks=[]
for(const midi of keys){
  for(const {d} of [live,muted]){d.reset();d.hit(midi-21,2)}
  const flight=Math.round(live.d.diagnostic(midi-21,24)*rate)
  let first=-1,energy=0
  for(let t=0;t<2048;t+=128){
    live.d.render(128);muted.d.render(128)
    for(let j=0;j<176;j++)assert.equal(live.d.boardEnergy(j),muted.d.boardEnergy(j))
    for(let j=0;j<128;j++)for(let ear=0;ear<2;ear++){
      const v=live.out[ear][j]-muted.out[ear][j]
      if(v!==0&&first===-1)first=t+j
      energy+=v*v
    }
  }
  assert(Number.isFinite(energy)&&energy>0&&first>=flight&&first<=flight+2)
  checks.push({midi,flight,first,energy})
}
console.log(JSON.stringify(checks))
"""

def decode(data):
    f=np.asarray(data['frequency'])
    levels=np.asarray(data['peak'])
    x=np.asarray(data['gain'])
    assert f.shape==levels.shape==(POLES,) and np.all(np.isfinite(levels)) and np.all(levels>0)
    assert x.shape==(POLES,88*4) and x.dtype.kind=='i'
    assert np.all(np.max(np.abs(x),axis=1)==32760)
    np.testing.assert_allclose(f,np.geomspace(f[0],f[-1],POLES),atol=.00011,rtol=0)
    last=json.loads((ROOT/'src/audio/residues.json').read_text())[-1]['hz']
    assert last<f[0]<last+20 and 6967<f[-1]<6969
    d=(levels[:,None]*x/32760).reshape(POLES,88,2,2)
    return f,d[...,0]+1j*d[...,1]

def full(cache):
    f,w,c=cache
    return f,w.T[:,:,None]*c[:,None,:]

# Independent transfer calculation. At positive frequencies the analytic
# envelope uses complex poles alone. For real output, include the second
# (conjugate) term in the sampled imaginary component and the voicing gains.
def transfer(model,sampled=False):
    f,d=model
    q=np.geomspace(1900.,7400.,640)[:,None]
    omega=2*np.pi*f
    loss=.01*omega
    weights=d.reshape(len(f),-1)
    if sampled:
        dt=1/48000
        gain=np.interp(np.arange(21,109),[21,54,72,90,100,108],[.48,.45,.78,1,1.12,1.22])
        weights=weights*np.repeat(gain,2)[None,:]
        weights*=((loss*dt)*.158*(2100/f)**2.15)[:,None]
        def branch(sign,v):
            z=np.exp(dt*(-loss+1j*sign*omega))
            assert np.max(abs(z))<1
            return (1/(1-np.exp(-2j*np.pi*q*dt)*z))@v
        h=(branch(1,weights)-branch(-1,weights.conj()))/(2j)
    else:
        kernel=loss/(loss+1j*(2*np.pi*q-omega))
        h=kernel@weights
    return h.reshape(len(q),88,2)

def compare(ref,test):
    error=float(np.linalg.norm(test-ref)/np.linalg.norm(ref))
    db=lambda h:10*np.log10(np.sum(abs(h)**2,axis=2)+1e-18)
    delta=abs(db(test)-db(ref))
    assert np.isfinite(error) and np.isfinite(delta).all()
    return dict(relative_L2=error,abs_dB_p50_p90_p99=np.percentile(delta,[50,90,99]).tolist())

def audit(cache_dir,release):
    coarse,fine=[cached(cache_dir/name) for name in ('upper60.npz','upper50.npz')]
    g,d=reduce(*coarse)
    # Compare to the unquantized solve, allowing one half-step of row
    # quantization and seven-decimal rounding of the peak.
    q=np.stack((d.real,d.imag),axis=-1).reshape(POLES,-1)
    peaks=np.max(abs(q),axis=1)
    np.testing.assert_allclose(g,release[0],rtol=0,atol=.00005001)
    for part in (np.real,np.imag):
        assert np.all(abs(part(release[1])-part(d))<=(peaks[:,None,None]/65520+5.01e-8))
    a,b=full(coarse),full(fine)
    ha,hb,hr,hu=[transfer(v) for v in (a,b,release,(g,d))]
    measures=dict(compression=compare(ha,hr),rounding=compare(hu,hr),
                  grid_only=compare(ha,hb),release_vs_fine=compare(hb,hr),
                  fine_compression=compare(hb,transfer(reduce(*fine))))
    # Same pre-onset pole weighting applied independently to both models.
    sa,sb,sr=[transfer(v,True) for v in (a,b,release)]
    measures.update(sampled_compression=compare(sa,sr),sampled_grid=compare(sa,sb))
    assert measures['compression']['relative_L2']<.035
    assert measures['compression']['abs_dB_p50_p90_p99'][1]<.32
    assert measures['rounding']['relative_L2']<.0005
    assert measures['fine_compression']['relative_L2']<.035
    assert measures['sampled_compression']['relative_L2']<.08
    assert measures['grid_only']['relative_L2']<.4
    diff=100*abs(fine[0]/coarse[0]-1)
    return dict(modes=COUNT-START,band_6mm=coarse[0][[0,-1]].tolist(),band_5mm=fine[0][[0,-1]].tolist(),
                abs_rank_frequency_delta_pct_p50_p90_max=np.percentile(diff,[50,90,100]).tolist(),
                comparisons=measures)

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache-dir',type=Path)
    args=parser.parse_args()
    assets=[ROOT/'src/audio'/name for name in ('upper.json','voicing.mjs','core.c','physical.wasm','model.json','scale.mjs')]
    release=decode(json.loads(assets[0].read_text()))
    runtime=json.loads(subprocess.check_output(['node','--input-type=module','-e',RUNTIME],cwd=ROOT))
    results=dict(poles=POLES,runtime_48kHz=runtime,reference='skipped (supply --cache-dir)')
    if args.cache_dir:
        results['reference']=audit(args.cache_dir,release)
        assets.extend(args.cache_dir/name for name in ('upper60.npz','upper50.npz'))
    results['sha256']={p.name:sha256(p.read_bytes()).hexdigest() for p in assets}
    print(json.dumps(results,indent=2))
