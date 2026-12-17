"""Small-deflection shank modes about the instant of contact.

The pivot is a pin. The first transverse mode is the rotation that
already drives the rigid action. Higher modes carry separate energy.
The crown and shaft use the same dimensions as the Three.js model.
"""
import json,subprocess
from pathlib import Path
import numpy as np
from scipy.linalg import eigh
root=Path(__file__).resolve().parents[2]
rho,E,G=720.,13.5e9,1.06e9
r0,r1=.00272,.00248
L=.130
def parameters():
    js="""
    import {scale} from './src/audio/scale.mjs'
    import {voicing} from './src/audio/voicing.mjs'
    import {headScale} from './src/action/shift.mjs'
    console.log(JSON.stringify(scale.map(p=>[voicing(p).mass,headScale(p.midi)])))
    """
    return json.loads(subprocess.check_output(['node','--input-type=module','-e',js],cwd=root))
def solve(crownmass,width,n=36):
    # Hermite bending elements with a consistent mass matrix and
    # two-node torsion elements on the same tapered shaft centreline.
    h=L/n
    M=np.zeros((2*n+2,)*2)
    K=M.copy()
    J=np.zeros((n+1,)*2)
    D=J.copy()
    for i in range(n):
        r=r0+(r1-r0)*(i+.5)/n
        A=np.pi*r*r
        I=A*r*r/4
        a=slice(2*i,2*i+4)
        b=slice(i,i+2)
        M[a,a]+=rho*A*h/420*np.array([
            [156,22*h,54,-13*h],[22*h,4*h*h,13*h,-3*h*h],
            [54,13*h,156,-22*h],[-13*h,-3*h*h,-22*h,4*h*h]])
        K[a,a]+=E*I/h**3*np.array([
            [12,6*h,-12,6*h],[6*h,4*h*h,-6*h,2*h*h],
            [-12,-6*h,12,-6*h],[6*h,2*h*h,-6*h,4*h*h]])
        J[b,b]+=rho*2*I*h/6*np.array([[2,1],[1,2]])
        D[b,b]+=G*2*I/h*np.array([[1,-1],[-1,1]])
    # Tip-to-pivot effective mass equals the action's. The wooden
    # moulding projects either side of the shaft. The thicker pad of
    # wool on top dominates the rotary inertia. The squared radii
    # about each tip axis are engineering estimates.
    about_z=.0250**2
    about_x=.0242**2+(.01071*width)**2/12
    free=np.column_stack((np.linspace(0,1,n+1),np.full(n+1,1/L))).ravel()
    tip=(crownmass-free@M@free)/(1+about_z/L**2)
    assert tip>0
    M[-2,-2]+=tip
    M[-1,-1]+=tip*about_z
    J[-1,-1]+=tip*about_x
    lam,U=eigh(K[1:,1:],M[1:,1:])
    nu,R=eigh(D[1:,1:],J[1:,1:])
    assert abs(lam[0])<100 and abs(U[-2,0]**2*crownmass-1)<2.e-5
    # The projection sign may be chosen positive: input and
    # observation use the same collocated coefficient.
    modes=np.column_stack((np.sqrt(lam[1:4])/(2*np.pi),abs(U[-2,1:4])))
    return np.vstack((modes,[np.sqrt(nu[0])/(2*np.pi),abs(R[-1,0])]))
if __name__=='__main__':
    inputs=parameters()
    out=np.array([solve(*p) for p in inputs])
    coarse=np.array([solve(*p,n=18) for p in inputs])
    print('maximum relative frequency change, 18 to 36 elements',np.max(abs(coarse[:,:,0]/out[:,:,0]-1)))
    print('maximum relative magnitude change',np.max(abs(coarse[:,:,1]/out[:,:,1]-1)))
    for i in [0,39,87]:print(i+21,out[i].round(4).T)
    (root/'src/audio/shank.json').write_text(json.dumps(out.round(7).tolist(),separators=(',',':'))+'\n')
