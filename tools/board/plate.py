"""Immersed C² Rayleigh–Ritz model of the ribbed, tapered piano panel. All SI."""
import json
from pathlib import Path
import subprocess

import numpy as np
from scipy.sparse import csr_matrix, diags
from scipy.sparse.linalg import eigsh
from scipy.spatial import cKDTree


ROOT = Path(__file__).resolve().parents[2]
# Boutillon & Ege 2013 Table 1, Sitka panel, in longitudinal-radial axes.
EL, ER, GLR, NU, RHO = 11.5e9, .47e9, .50e9, .30, 392.
# Sugar pine, 12% moisture. USDA Wood Handbook (2010) Tables 5-1 and
# 5-3a: 8.20 GPa in bending, with the suggested 10% correction for shear.
# The bridge uses the Acer estimate from Corradi et al. 2017, Table 2.
RIB = (9.02e9, .124*9.02e9, 400.)
MAPLE = (12.6e9, 1.40e9, 630.)


def extract():
    raw = subprocess.check_output(['node', 'tools/board/extract.mjs'], cwd=ROOT)
    return json.loads(raw)


def section(path, step, *, indices=False):
    """Polyline midpoint quadrature with at most step between samples."""
    a = np.asarray(path[:-1])
    ds = np.diff(path, axis=0)
    length = np.linalg.norm(ds, axis=1)
    n = np.ceil(length/step).astype(int)
    i = np.repeat(np.arange(len(n)), n)
    t = (np.arange(len(i)) - np.repeat(np.cumsum(n)-n, n) + .5)/n[i]
    samples = a[i] + ds[i]*t[:, None], ds[i]/length[i, None], length[i]/n[i]
    return (*samples, i) if indices else samples


def inside(points, outline, holes=()):
    """Even/odd polygon test in x,z. Restrict work to active cross-sections."""
    x, z = points.T
    keep = np.zeros(len(x), bool)
    for (x0,z0), (x1,z1) in zip(outline, np.roll(outline, -1, axis=0)):
        i = np.nonzero((z0 > z) != (z1 > z))[0]
        if len(i):
            keep[i] ^= x[i] < x0+(z[i]-z0)*(x1-x0)/(z1-z0)
    for h in holes:
        keep &= (x-h['x'])**2+(z-h['z'])**2 > h['r']**2
    return keep


def splines(u, order):
    """Cubic cardinal B-splines on the four active translates at each u."""
    t = u-np.floor(u)
    if order == 0:
        return np.stack(((1-t)**3, 4-6*t*t+3*t**3,
                         1+3*t+3*t*t-3*t**3, t**3), axis=1)/6
    if order == 1:
        return np.stack((-(1-t)**2, -4*t+3*t*t, 1+2*t-3*t*t, t*t), axis=1)/2
    if order == 2:
        return np.stack((1-t, -2+3*t, 1-3*t, t), axis=1)
    raise ValueError('unsupported order')


class Basis:
    def __init__(self, outline, step):
        self.step = step
        self.origin = np.min(outline, axis=0)-step
        self.shape = np.ceil((np.max(outline, axis=0)-self.origin)/step).astype(int)+4
        self.n = np.prod(self.shape)

    def at(self, coords, dx=0, dz=0):
        u = (coords-self.origin)/self.step
        x, z = np.floor(u).astype(np.int32).T
        if min(x.min(),z.min()) < 0 or x.max()+3>=self.shape[0] or z.max()+3>=self.shape[1]:
            raise ValueError('outside the basis')
        stride = int(self.shape[1])
        base = x*stride+z
        stencil = np.repeat(np.arange(4, dtype=np.int32),4)*stride + np.tile(np.arange(4,dtype=np.int32),4)
        ix = (base[:,None]+stencil[None,:]).ravel()
        vals = splines(u[:,0], dx)[:,:,None]*splines(u[:,1], dz)[:,None,:]/self.step**(dx+dz)
        return csr_matrix((vals.ravel(), ix, np.arange(0,16*(len(x)+1),16,dtype=np.int32)),
                          shape=(len(x), self.n))

    def area(self, outline, order=3, holes=()):
        # Tensor Gauss integration in every knot cell, clip at the irregular edge.
        y, w = np.polynomial.legendre.leggauss(order)
        def axis(j):
            offsets = (np.arange(1,self.shape[j]-4)[:,None]+(y+1)/2).ravel()
            return self.origin[j]+offsets*self.step, np.tile(w, self.shape[j]-5)*self.step/2
        x, wx = axis(0)
        z, wz = axis(1)
        grid = np.stack((np.repeat(x,len(z)), np.tile(z,len(x))),axis=1)
        keep = inside(grid, outline, holes)
        return grid[keep], (wx[:,None]*wz).ravel()[keep]

    def curvatures(self, coords, tangent):
        # Local material derivatives along and perpendicular to each member.
        xx, xz, zz = self.at(coords,2), self.at(coords,1,1), self.at(coords,0,2)
        u,v = tangent.T
        uu,uv,vv = (diags(np.atleast_1d(t)) if np.ndim(t) else float(t)
                    for t in (u*u,u*v,v*v))
        return (uu*xx + 2*uv*xz + vv*zz, vv*xx - 2*uv*xz + uu*zz,
                uv*(zz-xx)+(uu-vv)*xz)


def gram(phi, d):
    return phi.T @ phi.multiply(d[:,None])


def assemble(scene, step, rotation=2e3, vertical=2e7, bridge_scale=1, rib_scale=1,
             quadrature=3, coupling=1., bed=1e8, uniform=None):
    outline = scene['outline']
    basis = Basis(outline, step)
    xy, area = basis.area(outline, quadrature, scene.get('holes', ()))
    edge, tangents, ds = section(outline+outline[:1], step/5)
    distances = cKDTree(edge)
    def taper(points):
        if uniform is not None:
            return np.full(len(points),uniform)
        return .006+.003*np.sin(np.minimum(1., distances.query(points)[0]/.37)*np.pi/2)

    ribs = scene['ribs']
    rod = np.diff(ribs[0]['path'],axis=0)[0] if ribs else np.array([0.,1.])
    grain = np.array([rod[1],-rod[0]])/np.linalg.norm(rod)
    h = taper(xy)
    d = h**3/12*area
    # Complete the square in the two direct curvatures, preserving D12.
    ll, rr, lr = basis.curvatures(xy, grain)
    nu_rl = NU*ER/EL
    stiffness = (gram(ll+nu_rl*rr, d*EL/(1-NU*nu_rl)) + gram(rr,d*ER) + gram(lr,d*4*GLR))
    del ll, rr, lr
    mass = gram(basis.at(xy), RHO*h*area)
    # Distributed rim restraint. Rotations are about the local tangent.
    normal = diags(-tangents[:,1])*basis.at(edge,1) + diags(tangents[:,0])*basis.at(edge,0,1)
    stiffness += gram(basis.at(edge), ds*vertical) + gram(normal, ds*rotation)
    under_rim = ~inside(xy, scene['opening'])
    if bed:
        stiffness += gram(basis.at(xy[under_rim]), area[under_rim]*bed)
    masses = {'panel': float((RHO*h*area).sum()), 'ribs': 0., 'bridges': 0.}

    for name, material, scale in [('ribs',RIB,rib_scale), ('bridges',MAPLE,bridge_scale)]:
        E, G, density = material
        for item in scene[name]:
            p, u, dl, index = section(item['path'], step/6, indices=True)
            depth = item['height']*scale
            if name=='ribs':
                s = (np.cumsum(dl)-dl/2)/dl.sum()
                # Match the feathered cuts of piano/ribs.mjs. The small
                # radius on each arris is omitted from the beam section.
                r = np.minimum(s,1-s)/min(.195/dl.sum(),.295)
                t = np.clip((r-.21)/.70,0.,1.)
                ramp = .08*np.sin(np.minimum(r,1)*np.pi/2)+.92*t**3*(10+t*(6*t-15))
                depth *= .22+.78*ramp
            w = item['width']
            if 'sections' in item:
                # Follow actual bridge stock through the changes in width,
                # planing height and the abrupt step into the bass tongue.
                w, h_local = np.asarray(item['sections'])[index].T
                depth = h_local*scale
            m = dl*w*depth*density
            masses[name] += float(m.sum())
            mass += gram(basis.at(p), m)
            # Eliminate the neutral-axis shift for an effective adjacent strip.
            # The panel's own centroidal EI is already in the 2D integral.
            panel = taper(p)
            c2 = (u@grain)**2
            Ex = 1/(c2*c2/EL+(1-c2)**2/ER+c2*(1-c2)*(1/GLR-2*NU/EL))
            a, b = E*w*depth, Ex*panel*.105
            ei = a*depth**2/12 + coupling*a*b/(a+b)*((panel+depth)/2)**2
            major, minor = np.maximum(w,depth), np.minimum(w,depth)
            ratio = minor/major
            gj = G*major*minor**3*(1/3-.21*ratio*(1-ratio**4/12))
            ll, _, lr = basis.curvatures(p,u)
            stiffness += gram(ll,ei*dl) + gram(lr,gj*dl)

    # Discard basis functions with numerically negligible support on the plate.
    keep = mass.diagonal() > np.median(mass.diagonal()[mass.diagonal()>0])*1e-6
    def reduce(mat):
        sub = mat.tocsr()[keep][:,keep]
        return ((sub+sub.T)*.5).tocsc()
    return basis, keep, reduce(stiffness), reduce(mass), masses, xy, area


def solve(scene, step=.026, n=90, **params):
    basis, keep, K, M, masses, xy, area = assemble(scene, step, **params)
    eigen, v = eigsh(K, M=M, k=n, sigma=0., which='LM', tol=1e-9,
                     v0=np.random.default_rng(117).standard_normal(K.shape[0]))
    if np.any(eigen<=0):
        raise ValueError('unstable mode')
    hz = np.sqrt(eigen)/(2*np.pi)
    Kv, Mv = K@v, M@v
    relative = np.linalg.norm(Kv - Mv*eigen,axis=0)/np.linalg.norm(Kv,axis=0)
    shape = np.zeros((basis.n,n))
    shape[keep] = v
    # Choose the eigenvector sign by its largest coefficient.
    shape *= np.sign(v[np.abs(v).argmax(axis=0), np.arange(n)])
    stats = dict(hz=hz.round(5).tolist(), step=step, dof=int(keep.sum()),
                 mass_kg=masses, area_m2=float(area.sum()),
                 max_error=float(relative.max()), orthogonality=float(np.abs(v.T@Mv-np.eye(n)).max()))
    return basis, shape, hz, stats, xy, area


if __name__ == '__main__':
    import sys
    _, _, _, stats, _, _ = solve(extract(), *map(float, sys.argv[1:2]))
    print(stats)
