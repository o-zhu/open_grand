"""Reproduce the Lune fit from the archived Live decoder and the shipped solver."""
import csv
import json
import struct
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from scipy.fft import rfft

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
LIVE = "711e15805afb76b09303a3f09a161b1eca183c76"
TRIALS = {(k, v) for k in range(21, 109) for v in (18, 44, 68, 91, 115)}


def rms(x):
    return np.sqrt(np.mean(x * x, dtype=np.float64))


def delta(x, y):
    return 20 * np.log10(max(1e-12, rms(y)) / max(1e-12, rms(x)))


def spectrum(x):
    window = np.hanning(19200).astype('f')
    return np.linalg.norm(rfft(x[:19200] * window[:, None], axis=0), axis=1)


def rise(x):
    energy = np.cumsum((x[:9600] ** 2).sum(axis=1))
    return np.searchsorted(energy, .1 * energy[-1]) / 48


def held(live, cache):
    layers = json.loads((live / 'assets/lune/layers.json').read_text())
    bank = (ROOT / 'src/audio/lune.bin').read_bytes()
    # 88 Course records, followed by five layers of 88 Strike records.
    stride = 16 + 192 * 24
    assert len(bank) == 88 * 128 * 4 + 440 * stride
    rows = []
    for j, layer in enumerate(layers):
        decoded = np.memmap(cache / f'decoded-{j}', dtype='<f4', mode='r').reshape(-1, 2)
        for i, key in enumerate(layer):
            y = np.fromfile(cache / f'note-{j}-{i}', dtype='<f4').reshape(-1, 2)
            assert len(y) >= 48000 and np.isfinite(y).all() and rms(y) > 0
            # Reconstruct Live's dry 24-to-48 kHz linear interpolation.
            v = key['velocity']
            start = int(np.floor(key['offset'] * 24000 + .5000001))
            gain = .8 * key['gain'] * 10 ** (key['levels'][v - 1] / 20)
            b = decoded[start:start + len(y) // 2 + 2] * gain
            x = np.empty_like(y)
            x[::2] = b[:len(x[::2])]
            x[1::2] = .5 * (b[:len(x)//2] + b[1:len(x)//2+1])
            p, q = spectrum(x), spectrum(y)
            offset = 88 * 128 * 4 + (j * 88 + i) * stride
            modes, = struct.unpack_from('<i', bank, offset)
            rows.append(dict(
                key=i+21, v=v, modes=modes,
                spectrum=np.dot(p, q) / np.linalg.norm(p) / np.linalg.norm(q),
                residual_db=delta(x, x-y), level_db=delta(x, y),
                attack_db=delta(x[:1680], y[:1680]), rise_ms=rise(y)-rise(x),
                body_db=delta(x[1680:14400], y[1680:14400]),
                late_db=delta(x[14400:48000], y[14400:48000]), peak=np.max(abs(y))))
    with (cache / 'keys.csv').open('w', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=rows[0], lineterminator='\n')
        writer.writeheader()
        writer.writerows(rows)


def read(path):
    with path.open() as f:
        rows = list(csv.DictReader(f))
    assert len(rows) == 440
    assert {(int(r['key']), int(r['v'])) for r in rows} == TRIALS
    cols = {field: np.array([float(row[field]) for row in rows]) for field in rows[0]}
    assert all(np.isfinite(c).all() for c in cols.values())
    if 'damped' in cols:
        np.testing.assert_array_equal(cols['damped'], cols['key'] <= 91)
        for i in range(3):
            a, b = cols[f'live{i}'], cols[f'model{i}']
            assert min(a.min(), b.min()) > -70
            np.testing.assert_allclose(cols[f'delta{i}'], b-a, atol=2e-7, rtol=0)
    return cols


def compare(cache, filename):
    old, new = read(HERE / filename), read(cache / filename)
    assert old.keys() == new.keys()
    for field in old:
        tol = 1e-6 if field in ('peak', 'spectrum') else 1e-5
        np.testing.assert_allclose(old[field], new[field], rtol=0, atol=tol, err_msg=field)
    print(filename, 'largest absolute difference', max(abs(new[k]-old[k]).max() for k in old))
    return new


def main():
    with tempfile.TemporaryDirectory() as tmp:
        cache = Path(tmp)
        live = cache / 'live'
        live.mkdir()
        # Export only the modules and bank needed by Live. No worktree switch.
        archive = cache / 'live.tar'
        subprocess.run(['git', 'archive', '-o', archive, LIVE, 'src/action', 'src/audio',
                        'package.json', 'assets/lune/layers.json', 'assets/lune/hall.wav',
                        'assets/lune/keys-*.mp3'], cwd=ROOT, check=True)
        subprocess.run(['tar', '-xf', archive, '-C', live], check=True)
        subprocess.run(['node', HERE / 'sweep.mjs', live, cache], check=True)
        held(live, cache)
        keys = compare(cache, 'keys.csv')
        pedal = compare(cache, 'pedals.csv')
        damped = pedal['damped'] == 1
        print('Absolute dB error, median / 95th percentile / maximum')
        for label, data in [('attack', keys['attack_db']), ('held', keys['late_db']),
                            ('damped', pedal['delta2'][damped]), ('open', pedal['delta2'][~damped])]:
            print(label, np.percentile(abs(data), [50, 95, 100]))
        print('Spectrum median / minimum', np.median(keys['spectrum']), keys['spectrum'].min())


if __name__ == '__main__':
    main()
