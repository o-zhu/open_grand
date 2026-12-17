"""Independent variational check of the closed-form wound string modes."""
from pathlib import Path
import json
import subprocess

import numpy as np
from scipy.linalg import eigh
from threadpoolctl import threadpool_limits

root=Path(__file__).resolve().parents[1]
def sample():
    script="""
    import {section,woundModes} from './src/audio/winding.mjs'
    import {voicing} from './src/audio/voicing.mjs'
    import {scale} from './src/audio/scale.mjs'
    import model from './src/audio/model.json' with {type:'json'}
    const cases=[]
    for(const p of scale.slice(0,20)){
      const {B}=voicing(p,model)
      const {front,back,ratio:r,stiffness:c}=p.jacket
      const a=front/p.length,d=back/p.length
      const modes=woundModes(p,B)
      const k=modes[0].q,k16=modes[15].q
      const s=modes[15].ratio**2
      const b=(s*k*k-k16*k16)/(k16**4-s*k**4)
      const solve=(r,c)=>modes.map((_,i)=>section(i+1,b,r,c,a,d))
      cases.push({p,B,b,a,d,r,c,modes,exact:solve(r,c),bare:solve(1,1)})
    }
    console.log(JSON.stringify(cases))
    """
    return json.loads(subprocess.check_output(['node','--input-type=module','-e',script],cwd=root))

# The variational model uses the same interval, density and rigidity, but
# a single global sine basis. Neither the interface equations nor the
# closed form mass integrals in winding.mjs enter this calculation.
def variational(size,m,a,d,b,r,c,at):
    n=np.arange(1,size+1,dtype=float)
    k=np.pi*n
    diff=n[:,None]-n
    add=n[:,None]+n
    def end(t):
        return t*(np.sinc(t*diff)-np.sinc(t*add))
    g=end(a)+(-1)**diff*end(d)
    M=np.eye(size)+(r-1)*g
    K=np.diag(k**2*(1+b*k**2))+b*(c-1)*g*k[:,None]**2*k**2
    w,v=eigh(K,M,subset_by_index=(0,m-1))
    # Fix the sign by the displacement near the first support.
    v*=np.sign(np.sin(.001*k)@v)
    return np.sqrt(w),np.sin(at*k)@v

def main():
    cases=sample()
    errors=[]
    flat=0.
    assert len(cases)==20
    with threadpool_limits(1):
        for C in cases:
            k=np.pi*np.arange(1,113)
            get=lambda group,key:np.array([row[key] for row in C[group]])
            p=C['p']
            b=C['b']
            assert b>0
            assert np.max(abs(1-get('bare','norm')))<1.e-10
            assert np.max(abs(get('bare','phase')))<1.e-10
            assert np.max(abs(get('bare','force')/k/(1+b*k*k)-1))<1.e-10
            flat=max(flat,np.max(abs(get('bare','omega')/(k*np.sqrt(1+b*k*k))-1)))
            target=16*np.sqrt((1+256*C['B'])/(1+C['B']))
            assert abs(get('modes','ratio')[15]/target-1)<1e-10
            assert np.all(np.diff(get('modes','ratio'))>0)
            assert np.all(get('modes','shear')>0)
            w=get('exact','omega')
            y=get('modes','norm')*np.sin(p['at']*get('modes','q')+get('modes','phase'))
            assert np.max(abs(w/w[0]-get('modes','ratio')))<1.e-7
            row=[]
            for size in [260,520]:
                freq,amplitude=variational(size,len(w),C['a'],C['d'],b,C['r'],C['c'],p['at'])
                row += [np.max(abs(1200*np.log2(freq/w))),np.max(abs(amplitude-y)),np.median(abs(amplitude-y))]
            errors.append(row)
    peak=np.max(errors,axis=0)
    print(json.dumps(dict(modes=len(cases)*112,uniform=float(flat),maxCents=peak[::3].tolist(),
                          maxShape=peak[1::3].tolist(),worstMedianShape=peak[2::3].tolist())))
    assert flat<1.e-10
    assert peak[3]<.06 and peak[4]<.002 and peak[5]<.0004
    assert peak[3]<peak[0] and peak[4]<peak[1]

if __name__=='__main__':
    main()
