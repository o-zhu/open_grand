"""Conform two pieces from the local Lune II bank to the film clock."""

from pathlib import Path
import json
import subprocess

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[2]
TARGET = ROOT / 'private/film/soundtrack.wav'
RATE = 48_000


def samples(t):
    return round(t * RATE)


def timeline():
    # Use the same edit points and room controls as the renderer and player.
    query = """
    import {duration,tracks,cadence} from './tools/film/timeline.mjs'
    import {reflectionDelay,reflectionLevel,concertPreset} from './src/audio/sequence.mjs'
    console.log(JSON.stringify({
      duration,tracks,cadence,delay:reflectionDelay,reflection:reflectionLevel(concertPreset.mix)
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


def level_curve(t, points):
    # Slow changes in level across complete phrases.
    # No compressor, limiter or response to instantaneous amplitude.
    db = np.full(len(t), points[0][1], dtype=np.float64)
    for (a, before), (b, after) in zip(points, points[1:]):
        u = np.clip((t - a) / (b - a), 0, 1)
        db += (after - before) * (.5 - .5 * np.cos(np.pi * u))
    return 10 ** (db / 20)


def close_chord(audio, lo, cadence):
    # The last C-minor attack is left free to ring for the film's end
    # title. The short, stereo Lune II pickup is the same instrument and
    # processing chain, including its own delayed room return.
    tail, rate = sf.read(ROOT / 'tools/film/cadence.flac')
    assert rate == RATE and tail.shape == (5 * rate, 2)
    at = samples(cadence['start']) - lo
    n = len(audio) - at
    cross = samples(.31)
    assert 0 < at and cross < n <= len(tail)
    # The lead-in is phase aligned. Check the sound before its splice.
    corr = np.corrcoef(audio[at:at + cross].ravel(), tail[:cross].ravel())[0, 1]
    assert corr > .9999, corr
    a = np.sin(np.linspace(0, np.pi / 2, cross))[:, None] ** 2
    audio[at:at + cross] += a * (tail[:cross] - audio[at:at + cross])
    audio[at + cross:] = tail[cross:n]


def main():
    edit = timeline()
    mix = np.zeros((samples(edit['duration']), 2))
    for track in edit['tracks']:
        first, last, offset, rise, fall = [
            samples(track[key]) for key in ('start', 'end', 'offset', 'rise', 'fall')]
        y = excerpt(track['edition'], first + offset, last + offset,
                    samples(edit['delay']), edit['reflection'])
        if track['piece'] == 'bach':
            close_chord(y, first + offset, edit['cadence'])
        t = np.arange(first, last) / RATE
        y *= level_curve(t, track['levels'])[:, None]
        y[:rise] *= np.sin(np.linspace(0, np.pi / 2, rise))[:, None] ** 2
        y[-fall:] *= np.cos(np.linspace(0, np.pi / 2, fall))[:, None] ** 2
        mix[first:last] += y
    assert np.isfinite(mix).all() and np.max(np.abs(mix)) < 0.8
    rng = np.random.default_rng(847)
    q = np.rint(mix * 2**23 + rng.random(mix.shape) - rng.random(mix.shape))
    q[[0, -1]] = 0
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    sf.write(TARGET, q.astype(np.int32) << 8, RATE, subtype='PCM_24')
    print(f'{TARGET.relative_to(ROOT)} · {len(q)} stereo frames at {RATE} Hz')


if __name__ == '__main__':
    main()
