"""Offline board solve, convergence report, real-time projection and display data."""
import argparse
import base64
import zlib
import json

from plate import ROOT, extract, solve, inside
import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.optimize import linear_sum_assignment


OUT = ROOT/'src/board'
LOG = ROOT/'private/board'
COUNT = 40
DENSE = 108
GRID_MM = 6
MIC = [(1.72,-.42,.95), (1.30,.02,.95)]  # x, z, height above panel (m)
TAU = 2*np.pi


def write_json(path, obj):
    path.write_text(json.dumps(obj, separators=(',',':'), allow_nan=False)+'\n')


def density(f):
    use = (f>=100)&(f<=1000)
    return float(np.polyfit(f[use], np.nonzero(use)[0], 1)[0])


def grid(outline, holes=()):
    lo = np.floor(np.min(outline,axis=0)*100)/100
    hi = np.ceil(np.max(outline,axis=0)*100)/100
    nx, nz = np.ceil((hi-lo)/.02).astype(int)+1
    x, dx = np.linspace(lo[0],hi[0],nx,retstep=True)
    z, dz = np.linspace(lo[1],hi[1],nz,retstep=True)
    pts = np.stack((np.tile(x,nz), np.repeat(z,nx)),axis=1)
    meta = dict(x0=lo[0], z0=lo[1], nx=int(nx), nz=int(nz), dx=float(dx), dz=float(dz))
    return meta, pts, inside(pts,outline,holes)


def field(scene, meta, mask, shapes):
    # Signed int8 with horizontal first differences to compress the smooth lobes.
    full = np.zeros((COUNT,len(mask)),np.int8)
    peaks = np.abs(shapes[:,:COUNT]).max(axis=0)
    # Square-root companding preserves small deflections around nodes.
    unit = shapes[:,:COUNT].T/peaks[:,None]
    full[:,mask] = np.rint(127*np.sign(unit)*np.sqrt(np.abs(unit))).astype(np.int8)
    delta = full.copy()
    delta[:,1:] -= full[:,:-1]
    pack = base64.b64encode(zlib.compress(delta.tobytes(),9)).decode('ascii')
    def path(a):
        return np.round(np.asarray(a),6).tolist()
    write_json(OUT/'map.json',dict(**meta, outline=path(scene['outline']), holes=scene.get('holes',[]),
              ribs=[path(r['path']) for r in scene['ribs']],
              bridges=[path(r['path']) for r in scene['bridges']],
              points=path(scene['points']), peaks=peaks.round(7).tolist(), pack=pack))


def radiation(freq, coords, shapes, dA, mic):
    # Baffled Rayleigh integral, relative to the arrival from the nearest point.
    # Sort nodes into thin isodelay rings first, keeping < 2.1° phase error at 1350 Hz.
    x,z,y = mic
    r = np.sqrt(y*y+(coords[:,0]-x)**2+(coords[:,1]-z)**2)
    bucket = np.rint((r-y)/.0025).astype(int)
    projected = np.zeros((bucket.max()+1,shapes.shape[1]))
    np.add.at(projected, bucket, (dA/r)[:,None]*shapes)
    return np.exp((-1j*TAU*.0025/343)*freq[:,None]*np.arange(len(projected)))@projected


def response(freq, hz, losses):
    w = TAU*freq[:,None]
    return 1/((TAU*hz)**2-w*w+2j*w*losses)


def admittance(hz, contact, losses):
    """Passive driving-point conductance divided by one plate-wide mean."""
    freq = np.arange(24.,1351.,.25)
    H = response(freq,hz,losses)
    # The same bridge coordinate applies and receives force, so the signed
    # shape appears twice. Radiation and microphone transfer are excluded.
    real_y = (1j*TAU*freq[:,None]*H).real @ (contact.T**2)
    reference = real_y[(freq>=100)&(freq<=1000)].mean()
    centres = 30*2**(np.arange(130)/24)
    kernel = np.exp(-.5*(12*np.log2(freq[None,:]/centres[:,None]))**2)
    ratios = ((kernel/kernel.sum(axis=1)[:,None])@real_y)/reference
    if not (np.isfinite(ratios).all() and ratios.min()>0):
        raise ValueError('nonpassive point transfer')
    encoded = np.rint(14*np.log2(ratios.T)+196)
    if encoded.min()<0 or encoded.max()>255:
        raise ValueError('admittance encoding out of range')
    rows = [base64.b64encode(row.tobytes()).decode('ascii') for row in encoded.astype('uint8')]
    write_json(OUT/'admittance.json',rows)
    write_json(LOG/'admittance.json',dict(mean_m_per_Ns=float(reference),
        min=float(ratios.min()),max=float(ratios.max()),
        max_encoding_error_pct=float(100*np.max(np.abs(2**((encoded-196)/14)/ratios.T-1)))))


def sound(hz, contact, coords, shapes, da, stats):
    # Damping ratios, not power decay rates. See docs/board.md.
    losses = TAU*hz*(.010+.008/(1+(hz/140)**2))
    admittance(hz, contact, losses)
    # Complex pressure transfer from each bridge point. Include the full phase
    # in this offline calculation even though the renderer uses real residues.
    freq = np.arange(24.,1351.)
    H = response(freq,hz,losses)
    power = np.zeros((len(freq),88))
    gains = []
    for mic in MIC:
        R = radiation(np.r_[hz[:COUNT],freq], coords, shapes, da, mic)
        gains.append(np.diag(R[:COUNT,:COUNT]))
        pressure = ((-((TAU*freq)**2)[:,None]*H)*R[COUNT:])@contact.T
        power += np.abs(pressure)**2
    # Keep the dominant real stereo axis of each complex residue, orienting
    # it towards the phase at the closest point to avoid an arbitrary sign.
    gains = np.array(gains).T
    angle = .5*np.angle((gains**2).sum(axis=1))
    proj = (gains*np.exp(-1j*angle[:,None])).real
    # Pressure per unit modal velocity carries one frequency factor.
    proj *= hz[:COUNT,None]
    proj /= np.sqrt((proj**2).mean())
    weights = contact[:,:COUNT].T
    weights = weights/np.sqrt((weights**2).mean())
    stats['microphone_gains_max'] = float(np.abs(proj).max())
    stats['weights_max'] = float(np.abs(weights).max())
    stats['gains_rms_per_mic'] = np.sqrt((proj**2).mean(axis=0)).tolist()
    stats['bridge_weight_rms_by_note'] = np.sqrt((weights**2).mean(axis=0)).round(4).tolist()
    stats['impedance_estimate'] = float(1/np.mean(((1j*TAU*freq[:,None]*H)@contact.T**2).real[
        (freq>=200)&(freq<=900),20:60]))
    rows = [dict(hz=round(float(hz[i]),4), loss=round(float(losses[i]),5),
                 left=round(float(proj[i,0]),5), right=round(float(proj[i,1]),5),
                 weights=weights[i].round(5).tolist()) for i in range(COUNT)]
    # Smooth narrow peaks and suppress the broad register trend already
    # represented by the rest of the voicing. Store 24 bins per octave.
    centres = 30*2**(np.arange(130)/24)
    distance = np.log2(freq[None,:]/centres[:,None])
    smooth = np.exp(-.5*(distance/(1/12))**2)
    levels = 10*np.log10((smooth@power)/smooth.sum(axis=1)[:,None])
    delta = levels-gaussian_filter1d(levels,14,axis=0,mode='nearest')
    db = 4*np.tanh(delta/6.)
    write_json(OUT/'modes.json',dict(modes=rows, colour=np.rint(db.T*25).astype(int).tolist()))


def comparison(scene, h_ref, shapes, points):
    report = {}
    for step in [.026, .018, .014, .012, .010, .008, .005]:
        basis, v, h, checks, *_ = solve(scene,step, DENSE)
        comparison_shapes = basis.at(points)@v
        mac = ((shapes.T@comparison_shapes)**2 /
              ((shapes**2).sum(axis=0)[:,None]*(comparison_shapes**2).sum(axis=0)))
        # Match by shape to avoid spuriously treating a crossing as a shape error.
        _, match = linear_sum_assignment(-mac[:COUNT])
        assurance = mac[np.arange(COUNT),match]
        dr = np.abs(h[match]/h_ref[:COUNT]-1)*100
        a = np.linalg.qr(shapes[:,37:39])[0]
        b = np.linalg.qr(comparison_shapes[:,match[37:39]])[0]
        pair = np.linalg.svd(a.T@b,compute_uv=False)**2
        report[str(step)] = dict(checks, density=density(h), match=(match+1).tolist(),
                                 pair_38_39_min_cos2=float(pair.min()),
                                 min_MAC=float(assurance.min()), median_MAC=float(np.median(assurance)),
                                 MAC=assurance.round(6).tolist(), max_pct=float(dr.max()),
                                 median_pct=float(np.median(dr)))
    return report


def generate(audit):
    OUT.mkdir(exist_ok=True)
    LOG.mkdir(parents=True,exist_ok=True)
    scene = extract()
    meta, points, mask = grid(scene['outline'],scene['holes'])
    basis, v, hz, stats, xy, area = solve(scene,GRID_MM/1000,DENSE)
    if hz[-1] < 1350:
        raise ValueError('insufficient modal support')
    stats['density'] = density(hz)
    stats['opening_m2'] = float(area[inside(xy, scene['opening'])].sum())
    lines = np.array([r['path'] for r in scene['ribs']])
    t = lines[0,1]-lines[0,0]
    stats['spacing_m'] = float(np.diff(lines[:,0]@np.array([t[1],-t[0]])/np.linalg.norm(t)).mean())
    shapes = basis.at(points[mask])@v
    contact = basis.at(np.array(scene['points']))@v
    field(scene,meta,mask,shapes)
    sound(hz,contact,points[mask],shapes,meta['dx']*meta['dz'],stats)
    print(json.dumps(stats,indent=2),flush=True)
    write_json(LOG/'spectrum.json',stats)
    if audit:
        checks = comparison(scene,hz,shapes,points[mask])
        sweep = {}
        for bed in [0.,5e7,1e8,1.5e8,2e8,2.5e8,3e8,4e8,1e9]:
            _,_,h,*_ = solve(scene,.018,90,bed=bed)
            sweep[str(bed)] = [float(h[0]),float(h[39]),density(h)]
        _,_,simple,*_ = solve(scene,.018,40,rotation=0.,vertical=1e10,bed=0.)
        _,_,higher,*_ = solve(scene,.014,40,quadrature=4)
        order3 = np.array(checks['0.014']['hz'])[:40]
        audit_data = dict(comparison=checks, rim=sweep, simple_hz=simple.tolist(),
                          quadrature_max_pct=float(100*np.max(np.abs(higher/order3-1))))
        write_json(LOG/'audit.json',audit_data)
        print('Rim sweep',sweep)
        for step, data in checks.items():
            print(step, {k:data[k] for k in ['dof','max_pct','median_pct','min_MAC','median_MAC']})


if __name__=='__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--audit',action='store_true')
    generate(parser.parse_args().audit)
