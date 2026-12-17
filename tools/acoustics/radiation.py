"""Stereo projections from complex soundboard radiation. No recorded IR."""
import json
from pathlib import Path
import sys
import numpy as np
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'tools/board'))
from generate import extract, grid, solve, DENSE, GRID_MM, TAU, radiation, response, MIC

def generate():
    case=extract()
    meta,points,mask=grid(case['outline'],case['holes'])
    # The first 40 modes also have maps. Higher modes progressively
    # lose accuracy, and are only intended for broadband attack radiation.
    basis,v,hz,_,_,_=solve(case,GRID_MM/1000,176)
    points=points[mask]
    shapes=basis.at(points)@v
    contact=basis.at(np.array(case['points']))@v
    da=meta['dx']*meta['dz']
    loss=TAU*hz*(.010+.008/(1+(hz/140)**2))
    # For modal coordinate (omega*x, v), pressure from acceleration
    # has projections (-Re R, -Im R) times omega. Orientation of the
    # arbitrary real mode cancels between this gain and the drive.
    U=np.stack([np.diag(radiation(hz,points,shapes,da,mic)) for mic in MIC],1)
    V=-hz[:,None]*U
    V/=np.sqrt(np.mean(abs(V[:40])**2))
    massFactor=float(np.mean(contact[:,:40]**2))
    (ROOT/'src/audio/participation.json').write_text(json.dumps(
        {'perKg':round(massFactor,10)},separators=(',',':'))+'\n')
    W=contact.T/np.sqrt(massFactor)
    rows=[dict(hz=round(float(z),5),loss=round(float(loss[i]),5),
          gains=np.r_[V[i].real,V[i].imag].round(5).tolist(),
          weights=W[i].round(5).tolist()) for i,z in enumerate(hz)]
    (ROOT/'src/audio/residues.json').write_text(json.dumps(rows,separators=(',',':'))+'\n')
    print('Dynamic acoustic band',hz[0],hz[-1],'Hz')
    # For steady state the directivity and phase use the same truncated
    # basis as the map's smoothed bridge-admittance data.
    hz,loss=hz[:DENSE],loss[:DENSE]
    shapes,contact=shapes[:,:DENSE],contact[:,:DENSE]
    f=np.arange(24.,1351.)
    mobility=-(TAU*f[:,None])**2*response(f,hz,loss)
    L,R=[(mobility*radiation(f,points,shapes,da,mic))@contact.T for mic in MIC]
    # Retain complex mid-to-side information rather than a recorded filter.
    # |D| <= 1 by Cauchy-Schwarz. A non-resonant floor prevents flipping
    # left-right orientation at the deep cancellations between two modes.
    nodes=30*2**(np.arange(130)/24)
    kernel=np.exp(-.5*(np.log2(f[None,:]/nodes[:,None])*27)**2)
    mid=(L+R)*.5; side=(L-R)*.5
    cross=kernel@(2*side*mid.conj())
    power=kernel@(abs(mid)**2+abs(side)**2)
    D=cross/(power+.12*power.mean(1)[:,None])
    assert np.max(abs(D))<1
    # Pressure phase for the symmetric component. Frequency smoothing
    # is applied to a complex vector, never to a wrapped phase angle.
    M=kernel@mid
    phase=np.angle(M)
    phase=(phase.T*39/np.pi).round().astype(int)+79
    (ROOT/'src/audio/phase.json').write_text(json.dumps(
        [''.join(map(chr,row)) for row in phase],separators=(',',':'))+'\n')
    # Quantized quadratures in printable ASCII, decoded with no DOM or fetch.
    rows=np.stack([D.real,D.imag],axis=2).transpose(1,0,2).reshape(88,-1)
    rows=(rows*44).round().astype(int)+79
    path=ROOT/'src/audio/directivity.json'
    path.write_text(json.dumps([''.join(map(chr,row)) for row in rows],separators=(',',':'))+'\n')
    print('Plate',len(hz),'modes. Median and 95% |D|',np.quantile(abs(D),[.5,.95]),path.stat().st_size,'bytes.')

if __name__=='__main__':generate()
