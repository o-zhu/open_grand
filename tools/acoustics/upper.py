"""High-band pressure from the ribbed panel and a complex pole reduction.

The board's first 176 modal coordinates are integrated separately at run
time. Use this response only for the shorter-wavelength onset at the bridge.
No sampled pressure, recording, FFT or excitation is stored in the browser.
"""
import argparse
from contextlib import nullcontext
from pathlib import Path
import json
import os
import sys

# Limit BLAS before NumPy loads, including Accelerate which is not detected
# by every threadpoolctl version. Importing this module leaves the host alone.
if __name__=='__main__':
    for name in ('VECLIB_MAXIMUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','OMP_NUM_THREADS'):
        os.environ.setdefault(name,'2')
import numpy as np
from scipy.sparse import csr_matrix
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'tools/board'))
from generate import extract, solve, GRID_MM, MIC, TAU, inside

START,COUNT,POLES=176,1024,80

def cached(path):
    """Load only the bridge and microphone projections, never the eigenvectors."""
    with np.load(path,allow_pickle=False) as data:
        f,W,C=(data[k] for k in ('f','W','C'))
    n=COUNT-START
    if (f.shape!=(n,) or W.shape!=(88,n) or C.shape!=(n,2) or
            not all(np.isfinite(a).all() for a in (f,W,C)) or
            f[0]<=0 or not np.all(np.diff(f)>0)):
        raise ValueError(f'Invalid upper-band projection in {path}')
    return f,W,C

def field(scene,step,spacing):
    basis,v,f,stats,_,_=solve(scene,step,COUNT)
    outline=scene['outline']
    lo=np.min(outline,axis=0)
    hi=np.max(outline,axis=0)
    nx,nz=np.ceil((hi-lo)/spacing).astype(int)
    dx,dz=(hi-lo)/[nx,nz]
    points=np.stack(np.meshgrid(lo[0]+dx*(np.arange(nx)+.5),lo[1]+dz*(np.arange(nz)+.5)),axis=2).reshape(-1,2)
    points=points[inside(points,outline,scene.get('holes',()))]
    A=basis.at(points)
    W=basis.at(np.array(scene['points']))@v
    # Far-field pressure observation at two microphones. Compute only
    # the diagonal (frequency of each mode at its own pole). Keep the
    # geometric phase, and subtract the shortest vertical transit.
    C=np.zeros((len(f),2),dtype=complex)
    for j,(x,z,y) in enumerate(MIC):
        r=np.sqrt(y*y+(points[:,0]-x)**2+(points[:,1]-z)**2)
        # Combine equal-path patches in rings of width 0.15 mm.
        k=np.rint((r-y)/.00015).astype(int)
        group=csr_matrix((dx*dz/r,(k,np.arange(len(k)))))
        Y=(group@A)@v
        ds=np.arange(len(Y))*.00015
        for start in range(0,len(f),32):
            p=slice(start,start+32)
            R=np.exp((-1j*TAU/343)*ds[:,None]*f[None,p])
            C[p,j]=-f[p]*np.sum(R*Y[:,p],axis=0)
    C/=np.sqrt(np.mean(abs(C[:40])**2))
    W/=np.sqrt(np.mean(W[:,:40]**2))
    print('DOF',stats['dof'],'max equation residual',stats['max_error'],'quadrature points',len(points),flush=True)
    return f[START:],W[:,START:],C[START:]

def reduce(f,W,C):
    # Each mode contributes Im{c b exp[(-b+i*w)t]} at the receiver.
    # Project onto a common complex basis by analytic integration over
    # t=0..infinity. Because the conjugate term is omitted, the problem
    # optimizes the analytic positive-frequency response. Each retained
    # pole has independent complex residues for all 88 bridge contacts.
    g=np.geomspace(f[0],f[-1],POLES)
    def gram(x,y):
        a,b=x[:,None],y[None,:]
        return .01*a*.01*b/(.01*(a+b)+1j*(a-b))
    G=gram(g,g)
    X=np.linalg.solve(G+.00015*np.diag(G.diagonal()),gram(g,f))
    D=np.einsum('jm,ml,mr->jlr',X,W.T,C,optimize=True)
    return g,D

def check(f,W,C,g,D):
    q=np.geomspace(1900.,7400.,640)
    def response(a):
        b=.01*a
        return b[None,:]/(b[None,:]+1j*(q[:,None]-a[None,:]))
    ref=np.stack([(response(f)*C[:,k])@W.T for k in range(2)],0)
    approx=np.einsum('qm,mlr->rql',response(g),D,optimize=True)
    err=np.linalg.norm(approx-ref)/np.linalg.norm(ref)
    power=lambda x:10*np.log10(np.sum(abs(x)**2,0)+1e-18)
    a=np.percentile(abs(power(approx)-power(ref)),[50,90,99])
    print('Complex relative L2, stereo level error in dB (median, p90, p99)',err,a,flush=True)
    return err,a
def save(f,W,C,path):
    g,D=reduce(f,W,C)
    u=np.stack((D.real,D.imag),axis=3).reshape(POLES,-1)
    peak=np.max(abs(u),1)
    rows=np.rint(32760*u/peak[:,None]).astype(int)
    arr=dict(frequency=g.round(4).tolist(),peak=peak.round(7).tolist(),gain=rows.tolist())
    z=(np.array(arr['gain'])*np.array(arr['peak'])[:,None]/32760).reshape((POLES,88,2,2))
    err,a=check(f,W,C,np.array(arr['frequency']),z[...,0]+1j*z[...,1])
    assert err<.06 and a[1]<.6
    path.write_text(json.dumps(arr,separators=(',',':'))+'\n')
    print(len(f),'modes',f[0],f[-1],'Hz, reduced to',POLES,'poles')

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    source=parser.add_mutually_exclusive_group()
    source.add_argument('--cache-dir',type=Path,help='save upper60.npz and optionally upper50.npz after solving')
    source.add_argument('--from-cache',type=Path,help='read an existing cache directory without solving')
    grid=parser.add_mutually_exclusive_group()
    grid.add_argument('--with-5mm',action='store_true',help='also compare a 5 mm reduction to the 6 mm projection')
    grid.add_argument('--with-10mm',action='store_true',help='also compare the older 10 mm grid')
    parser.add_argument('--output',type=Path,default=ROOT/'src/audio/upper.json')
    args=parser.parse_args()
    try:
        from threadpoolctl import threadpool_limits
    except ImportError:
        limits=nullcontext()
    else:
        limits=threadpool_limits(2)
    with limits:
        scene=None if args.from_cache else extract()
        def source_at(mm):
            name=f'upper{10*mm}.npz'
            if args.from_cache:
                return cached(args.from_cache/name)
            f,W,C=field(scene,mm/1000,.008)
            if args.cache_dir:
                args.cache_dir.mkdir(parents=True,exist_ok=True)
                np.savez(args.cache_dir/name,f=f,W=W,C=C)
            return f,W,C
        data=source_at(GRID_MM)
        args.output.parent.mkdir(parents=True,exist_ok=True)
        save(*data,args.output)
        if args.with_5mm or args.with_10mm:
            mm=5 if args.with_5mm else 10
            print(f'{mm} mm unquantized reduction against the {GRID_MM} mm full upper band')
            check(*data,*reduce(*source_at(mm)))

if __name__=='__main__':
    main()
