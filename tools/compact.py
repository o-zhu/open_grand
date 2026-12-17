"""Write smaller 48 kHz FLACs for size-constrained static hosting.

Inputs stay intact. Copy the output over the corresponding files of a separate
checkout, then run npm run build there. Every encoded channel is read back.
"""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from io import BytesIO
from pathlib import Path
import json

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[1]
AUDIO = ROOT / 'assets/lune'
OUT = ROOT / 'private/compact'


def reduce(task):
    files, bits = task
    seed = int(sha256(files[0].name.encode()).hexdigest()[:15], 16)
    rng = np.random.default_rng(seed)
    blob = b''.join(p.read_bytes() for p in files)
    x, rate = sf.read(BytesIO(blob), dtype='float32')
    assert rate == 48_000 and x.shape[1] == 2
    # First-difference triangular dither. Store the result in a 24-bit
    # container with zero low bits so FLAC can compress them efficiently.
    scale = 2. ** (bits - 1)
    for k in range(0, len(x), rate * 5):
        z = x[k:k + rate * 5]
        d = rng.uniform(-.5, .5, (len(z) + 1, 2))
        z[:] = np.rint(z * scale + d[1:] - d[:-1]) / scale
    assert np.max(abs(x)) < 1
    stream = BytesIO()
    sf.write(stream, x, rate, format='FLAC', subtype='PCM_24', compression_level=1.)
    stream.seek(0)
    decoded, r = sf.read(stream, dtype='float32')
    assert r == rate and np.array_equal(x, decoded)
    data = stream.getvalue()
    for i, p in enumerate(files):
        (OUT / 'assets/lune' / p.name).write_bytes(
            data[i * len(data) // len(files):(i + 1) * len(data) // len(files)])
    return len(data)


def main():
    catalog = json.loads((ROOT / 'src/audio/concerts.json').read_text())
    (OUT / 'assets/lune').mkdir(parents=True, exist_ok=True)
    (OUT / 'src/audio').mkdir(parents=True, exist_ok=True)
    total = 0
    with ThreadPoolExecutor(3) as pool:
        for name in ['alternate', *catalog]:
            depth = 20 if name in ('alternate', 'zimerman') else 21
            if name in catalog:
                catalog[name]['bits'] = depth
                summary = OUT / 'assets/lune' / ('recital-' + name + '.json')
                summary.write_text(json.dumps(catalog[name], indent=2) + '\n')
                blocks = [[p] for p in sorted(AUDIO.glob('recital-' + name + '-*.bin'))]
            else:
                # Each alternate recording is one FLAC split across files.
                blocks = [sorted(AUDIO.glob(k + '-*.bin')) for k in ('pires', 'cho')]
            assert blocks and all(blocks)
            size = sum(pool.map(reduce, [(row, depth) for row in blocks]))
            total += size
            print(f'{name} · {depth} bits · {size / 2**20:.2f} MiB', flush=True)
    (OUT / 'src/audio/concerts.json').write_text(json.dumps(catalog, indent=2) + '\n')
    print(f'{total / 2**20:.2f} MiB of audio in {OUT.relative_to(ROOT)}')


if __name__ == '__main__':
    main()
