"""Rebuild the signed plate display. Use --check to compare without writing.

Use the single-thread settings from docs/board.md. This repeats the 6 mm
dynamic solve, never writing to the acoustic tables. The display samples the
splines at 20 mm intervals. Interpolating these samples near a nodal line or
cut edge can be much less accurate than evaluating the splines at a contact.
"""
import argparse
import base64
import json
import subprocess
import zlib

import numpy as np

from generate import COUNT, GRID_MM, MIC, OUT, ROOT, TAU, extract, grid, radiation, solve, write_json

TARGET = OUT / 'live-map.json'
AUDIO = ROOT / 'src/audio'
MODES = 176
SCALE = 256


def check_audio(hz, contact, points, shapes, area):
    """Verify signed drive AND observation against acoustics/radiation.py."""
    rows = json.loads((AUDIO / 'residues.json').read_text())
    per_kg = float(np.mean(contact[:, :COUNT]**2))
    participation = json.loads((AUDIO / 'participation.json').read_text())
    np.testing.assert_equal(round(per_kg, 10), participation['perKg'])
    weights = contact.T / np.sqrt(per_kg)
    # The sign of an eigenvector is arbitrary in the solve. Flipping both
    # projections would preserve the sound but invalidate a signed display
    # driven by the existing engine. Check every component at stored precision.
    gain = -hz[:, None] * np.stack([
        np.diag(radiation(hz, points, shapes, area, mic)) for mic in MIC
    ], axis=1)
    gain /= np.sqrt(np.mean(np.abs(gain[:COUNT])**2))
    loss = TAU*hz*(.010 + .008/(1 + (hz/140)**2))
    for name, value in [('hz', hz), ('loss', loss), ('weights', weights),
                        ('gains', np.hstack((gain.real, gain.imag)))]:
        reference = np.array([row[name] for row in rows])
        np.testing.assert_array_equal(value.round(5), reference, err_msg=name)
        print(name, value.size, 'exact after rounding, max absolute difference', np.max(abs(value-reference)))
    return [row['hz'] for row in rows]


def quantize(shapes, mask, nx):
    # One fixed-point scale for all mass-normalized modes. No peak normalization
    # or microphone weighting. Quantization is the only lossy step.
    values = np.rint(shapes.T * SCALE)
    error = np.linalg.norm(values.T/SCALE-shapes, axis=0) / np.linalg.norm(shapes, axis=0)
    print('Per-mode relative L2 quantization error, median and max', np.median(error), error.max())
    if not np.all(error < .005):
        raise ValueError('excessive grid quantization error')
    full = np.zeros((MODES, mask.size), np.int32)
    full[:, mask] = values
    return full.reshape(MODES, -1, nx)


def encode(delta):
    # Second differences along x, first along z, zero padding at each edge.
    # Store signed low and high bytes separately so the high plane is sparse.
    for axis in (2, 2, 1):
        delta = np.diff(delta, axis=axis, prepend=np.int32(0))
    low = delta.astype(np.int8)
    high = ((delta + 128) >> 8).astype(np.int8)
    np.testing.assert_array_equal(low + high.astype(np.int32)*256, delta)
    return base64.b64encode(zlib.compress(low.tobytes() + high.tobytes(), 9)).decode('ascii')


def check_display(meta, values):
    # Exercise the shipped JS decoder. This checks every quantized sample,
    # including the mask, independently of zlib version and byte packing.
    saved = json.loads(TARGET.read_text())
    np.testing.assert_equal({key: saved[key] for key in meta}, meta)
    script = """
    import {frequencies, liveGrid} from './src/board/live-grid.mjs'
    for (const i of frequencies.keys()) {
      const g=liveGrid(i)
      process.stdout.write(Buffer.from(g.buffer,g.byteOffset,g.byteLength))
    }
    """
    raw = subprocess.check_output(['node', '--input-type=module', '-e', script], cwd=ROOT)
    actual = np.frombuffer(raw, np.float32).reshape(values.shape)
    np.testing.assert_array_equal(actual, values/SCALE)
    print('Verified', actual.size, 'decoded samples in', TARGET)


def generate(check):
    scene = extract()
    meta, points, mask = grid(scene['outline'], scene['holes'])
    field = json.loads((OUT / 'map.json').read_text())
    np.testing.assert_equal({k: field[k] for k in meta}, meta)
    basis, phi, hz, stats, *_ = solve(scene, GRID_MM/1000, MODES)
    print('Maximum eigen-equation residual and mass orthogonality error',
          stats['max_error'], stats['orthogonality'])
    if not (stats['max_error'] < 1e-6 and stats['orthogonality'] < 1e-9):
        raise ValueError('check the plate solve')
    shapes = basis.at(points[mask]) @ phi
    contact = basis.at(np.array(scene['points'])) @ phi
    frequencies = check_audio(hz, contact, points[mask], shapes, meta['dx']*meta['dz'])
    values = quantize(shapes, mask, meta['nx'])
    header = dict(**meta, frequencies=frequencies, scale=SCALE)
    if check:
        check_display(header, values)
    else:
        write_json(TARGET, dict(**header, pack=encode(values)))
        print('Wrote', TARGET, TARGET.stat().st_size, 'bytes')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='verify the existing display table in place')
    generate(parser.parse_args().check)
