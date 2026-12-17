"""Plate benchmarks, fitted panel and bridge geometry, and signed projections."""
import base64
import json
from pathlib import Path
import subprocess
import sys
import zlib

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'tools'/'board'))
from plate import Basis, solve, extract, inside, section, EL, ER, NU, GLR, RHO, RIB, ROOT
from generate import grid as display_grid, response, TAU

a, b, h = 1.30, .8, .008
rectangle = [[0.,0.],[a,0.],[a,b],[0.,b]]
strip = dict(outline=rectangle,opening=rectangle,ribs=[],bridges=[])
basis = Basis(rectangle,.025)
pts = np.array([[.15,.33],[.271,.714],[.682,.34],[1.035,.555]])
grid = np.indices(basis.shape).reshape(2,-1).T
x,z = ((grid-1)*basis.step+basis.origin).T
for order in [(0,0),(1,0),(0,1),(2,0),(1,1),(0,2)]:
    observed = np.asarray(basis.at(pts,*order).sum(axis=1)).ravel()
    np.testing.assert_allclose(observed, float(sum(order)==0), atol=2e-11)
ll, rr, lr = basis.curvatures(pts,np.array([.6,.8]))
# Hessian of 3 x² - 2 xz + 4 z² under a non-axial rotation.
u = 3*x*x-2*x*z+4*z*z
R = np.array([[.6,-.8],[.8,.6]])
H = R.T@np.array([[6.,-2.],[-2.,8.]])@R
for mat, entry in [(ll,H[0,0]),(lr,H[0,1]),(rr,H[1,1])]:
    np.testing.assert_allclose(mat@u, entry, atol=1.e-10)

_,_,freq,stats,*_ = solve(strip,.025,n=12,rotation=0.,vertical=1e10,bed=0.,uniform=h)
D = h**3/(12*(1-NU**2*ER/EL))
q, r = np.meshgrid(np.pi*np.arange(1,14)/a, np.pi*np.arange(1,14)/b)
stiff = D*(EL*q**4+2*NU*ER*(q*r)**2+ER*r**4)+4*GLR*h**3/12*(q*r)**2
reference = np.sort(np.sqrt(stiff.ravel()/(RHO*h))/(2*np.pi))[:12]
error = np.abs(freq/reference-1)
print('Rectangular orthotropic plate, maximum error in first 12 frequencies (%)', 100*error.max())
np.testing.assert_allclose(freq,reference,rtol=2e-4)
assert abs(stats['area_m2']-a*b)<1e-12
assert abs(stats['mass_kg']['panel']-a*b*h*RHO)<1e-11

scene = extract()
outline, holes = scene['outline'], scene['holes']
assert sorted(c['r'] for c in holes)==[.010]*3+[.011]*14
centres = np.array([[c['x'], c['z']] for c in holes])
assert inside(centres,outline).all() and not inside(centres,outline,holes).any()
assert inside(np.array(scene['points']),outline,holes).all()
assert len(scene['ribs'])==17
bass, treble, turn = scene['bridges']
np.testing.assert_allclose([turn['path'][0], turn['path'][-1]],
                           [bass['path'][0], treble['path'][0]], atol=1e-7, rtol=0)
for item in scene['ribs']+scene['bridges']:
    points,_,_ = section(item['path'],.003)
    assert inside(points,outline,holes).all()
    for c in holes:
        assert np.hypot(points[:,0]-c['x'], points[:,1]-c['z']).min()>c['r']+item['width']/2

step = .026
basis,shape,freq,stats,xy,area = solve(scene,step,n=40)
assert stats['max_error']<1e-6 and stats['orthogonality']<1e-9
assert np.all(np.diff(freq)>0) and 40<freq[0]<60 and 590<freq[-1]<760
assert np.all(shape[np.abs(shape).argmax(axis=0),np.arange(len(freq))]>0)
print('Ribbed plate, maximum relative eigen-residual',stats['max_error'])

# Check every bore against the unperforated quadrature, independently of
# inside(). A missing 10 mm hole can be smaller than the edge integration error.
solid,weights = basis.area(outline)
removed = np.zeros(len(solid),bool)
for c in holes:
    cut = np.hypot(solid[:,0]-c['x'],solid[:,1]-c['z'])<=c['r']
    assert cut.any() and not np.any(removed & cut)
    removed |= cut
np.testing.assert_array_equal(xy,solid[~removed])
np.testing.assert_array_equal(area,weights[~removed])
u,v = np.array(outline).T
net = .5*abs(u@np.roll(v,-1)-v@np.roll(u,-1))-np.pi*sum(c['r']**2 for c in holes)
np.testing.assert_allclose(stats['area_m2'],net,rtol=.002)

# Compare the analytic 3D cutting plan with the thin plate at its Gauss
# points. The bottom rises with the crown. Only thickness adds panel mass.
profile = """
import fs from 'node:fs'
import {glue,boardTop,crown,edgeDistance} from './src/instrument/piano/board-plan.mjs'
const points=JSON.parse(fs.readFileSync(0,'utf8'))
console.log(JSON.stringify(points.map(([x,z])=>{
  const d=edgeDistance(x,z), lift=crown(x,z,d)
  return [d,lift,boardTop(x,z)-glue-lift]
})))
"""
result = subprocess.check_output(['node','--input-type=module','-e',profile],
                                 cwd=ROOT,input=json.dumps(xy.tolist()).encode())
edge,lift,thickness = np.array(json.loads(result)).T
np.testing.assert_allclose([lift.min(),lift.max()],[0.,.001],atol=1e-12)
assert np.all(lift[edge<=.078]==0)
np.testing.assert_allclose(thickness,.006+.003*np.sin(np.minimum(1.,edge/.37)*np.pi/2),atol=1e-12)
mass = stats['mass_kg']
# The solver samples the perimeter at step/5, the cutting plan uses exact segments.
np.testing.assert_allclose(mass['panel'],RHO*(thickness@area),rtol=1e-4)
np.testing.assert_allclose(RIB,[9.02e9,.124*9.02e9,400.])

def volume(beam):
    length = np.linalg.norm(np.diff(beam['path'],axis=0),axis=1).sum()
    return beam['width']*beam['height']*length

# The smoothstep part averages 1/2 between .21 and .91 of each runout.
end_mean = .22+.78*(.08*2/np.pi+.92*(.09+.70/2))
def feathered_volume(beam):
    run = min(.195 / np.linalg.norm(np.subtract(*beam['path'])), .295)
    return volume(beam)*(1-2*run*(1-end_mean))
rib_mass = 400*sum(map(feathered_volume,scene['ribs']))
np.testing.assert_allclose(mass['ribs'],rib_mass,rtol=1e-5)
def bridge_volume(beam):
    lengths = np.linalg.norm(np.diff(beam['path'],axis=0),axis=1)
    w,h = np.asarray(beam['sections']).T
    assert len(w)==len(h)==len(lengths) and (h>.002).all()
    np.testing.assert_allclose(np.average(w,weights=lengths),beam['width'])
    np.testing.assert_allclose(np.average(h,weights=lengths),beam['height'])
    return lengths @ (w*h)
bridge_mass = 630*sum(map(bridge_volume,[bass,treble,turn]))
np.testing.assert_allclose(mass['bridges'],bridge_mass,rtol=1e-12)
print('Net plan area (m²)',net,'coarse-grid component masses (kg)',mass)

# The 20 mm display grid can miss a bore. Preserve every circle for the
# plot overlay and verify zero displacement at all excluded grid nodes.
board = ROOT/'src/board'
field = json.loads((board/'map.json').read_text())
meta,points,mask = display_grid(outline,holes)
assert field['holes']==holes and all(field[k]==value for k,value in meta.items())
assert np.any(inside(points,outline) & ~mask)
packed = zlib.decompress(base64.b64decode(field['pack']))
deltas = np.frombuffer(packed,dtype=np.int8).reshape(40,len(mask))
decoded = np.cumsum(deltas,axis=1,dtype=np.int8)
assert not decoded[:,~mask].any()
assert np.all(np.max(np.abs(decoded),axis=1)==127)

# Passive real mobility at a coincident force and velocity probe.
probe_hz = np.array([40.,200.,672.])
losses = np.array([3.5,12.,38.])
omega = TAU*probe_hz
Y = (1j*omega[:,None]*response(probe_hz,probe_hz,losses)).real
np.testing.assert_allclose(np.diag(Y), 1/(2*losses),rtol=1e-12)
assert (Y>0).all()
vectors = np.array([[0.,1.,-2.],[1.,2.,-.3]]).T
np.testing.assert_allclose(Y@((2*vectors)**2),4*(Y@vectors**2))
print('Single-mode resonant velocity/force and passive point-mobility checks passed')
