"""Conform two pieces from the local Lune II bank to the film clock."""

from pathlib import Path
import json
import subprocess

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[2]
TARGET = ROOT / 'private/film/soundtrack.wav'
RATE = 48_000
GAIN_DB = 5.4


def samples(t):
    return round(t * RATE)


def timeline():
    # Use the same edit points and room controls as the renderer and player.
    query = """
    import {duration,tracks} from './tools/film/timeline.mjs'
    import {reflectionDelay,reflectionLevel,concertPreset} from './src/audio/sequence.mjs'
    console.log(JSON.stringify({
      duration,tracks,delay:reflectionDelay,reflection:reflectionLevel(concertPreset.mix)
    }))"""
    return json.loads(subprocess.check_output(
        ['node', '--input-type=module', '-e', query], cwd=ROOT))


def excerpt(name, first, last, delay, level):
    catalog = json.loads((ROOT / 'src/audio/concerts.json').read_text())[name]
    length = catalog['chunk']
    assert 0 <= first - delay < last <= catalog['frames']
    start = (first - delay) // length
    blocks = []
    for i in range(start, (last - 1) // length + 1):
        path = ROOT / 'assets/lune' / f'recital-{name}-{i}.bin'
        audio, rate = sf.read(path, dtype='float32')
        assert rate == RATE and audio.shape == (min(length, catalog['frames'] - i * length), 2)
        blocks.append(audio)
    lead = first - delay - start * length
    dry = np.concatenate(blocks)[lead:lead + delay + last - first]
    return (dry[delay:] + np.float32(level) * dry[:-delay]).astype('float64')


def main():
    edit = timeline()
    mix = np.zeros((samples(edit['duration']), 2))
    for track in edit['tracks']:
        first, last, offset, rise, fall = [
            samples(track[key]) for key in ('start', 'end', 'offset', 'rise', 'fall')]
        y = excerpt(track['edition'], first + offset, last + offset,
                    samples(edit['delay']), edit['reflection'])
        y[:rise] *= np.sin(np.linspace(0, np.pi / 2, rise))[:, None] ** 2
        y[-fall:] *= np.cos(np.linspace(0, np.pi / 2, fall))[:, None] ** 2
        mix[first:last] += y
    mix *= 10 ** (GAIN_DB / 20)
    assert np.isfinite(mix).all() and np.max(np.abs(mix)) < 0.8
    rng = np.random.default_rng(847)
    q = np.rint(mix * 2**23 + rng.random(mix.shape) - rng.random(mix.shape))
    q[[0, -1]] = 0
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    sf.write(TARGET, q.astype(np.int32) << 8, RATE, subtype='PCM_24')
    print(f'{TARGET.relative_to(ROOT)} · {len(q)} stereo frames at {RATE} Hz')


if __name__ == '__main__':
    main()
