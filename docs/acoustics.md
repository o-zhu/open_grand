# From hammer contact to stereo sound

This page covers the mechanical study in **Inside the sound**.
See [Lune Physical](engines.md) for the playable instrument and
[the all-key report](lune/) for its calibration measurements.

In **Inside the sound**, choose **A♭4 · repeats**, **Dry piano** and
**Sustain → Off**. Listen to **Full piano**, then **String tone** and
**Open strings**. Repeat with **Full** sustain. Keep the touch fixed.
The last key releases at one second and the pedal returns at 2.5 seconds.
Listen across those two moments to separate the effects of key release
and damper contact.

## Following the vibration

1. **Contact.** The [action](action.md) sets the hammer in flight.
   [Voicing](../src/audio/voicing.mjs) interpolates initial hammer mass
   and felt parameters from Table III of
   [Chabassier, Chaigne and Joly](https://perso.ensta.fr/~touze/PDF/Batwoman/chabassier-jasa.pdf).
   The [solver](../src/audio/core.c) tracks compression against each
   moving wire. Felt stiffens under load. In the treble, relaxation
   makes the force depend on recent compression, a phenomenon studied
   by [Stulov](https://doi.org/10.1121/1.411912). Three bending modes and
   one torsional mode let the [shank](../tools/acoustics/shank.py) flex.
2. **Speaking strings.** The [scale](../src/audio/scale.mjs) has 243
   wires. Each vibrates vertically and sideways. Stiffness raises the
   upper partials above exact multiples of the fundamental. On the lowest
   20 keys the [winding calculation](../src/audio/winding.mjs) joins a
   heavier middle section to two bare ends. Slight tuning differences
   and a shared bridge load help explain the changing beat and decay
   of a unison. See [Weinreich on coupled strings](https://www.speech.kth.se/music/5_lectures/weinreic/mistuned.html).
3. **Bridge and dampers.** Struck wires share an equivalent bridge load.
   The [bridge table](../src/board/board.mjs) describes how readily
   the wood moves under a force at each contact, relative to the mean
   across the board from 100 to 1,000 Hz.
   Resting dampers add resistance to the [board](board.md). With the
   dampers clear, selected resonances of unstruck strings below about
   1,952 Hz exchange energy with the board. Higher sympathetic resonances
   and short lengths beyond the speaking wire receive one-way excitation.
   [Lehtonen and colleagues](https://pubmed.ncbi.nlm.nih.gov/17927438/)
   give experimental context for the pedal comparison.
4. **Radiation.** The [radiation model](../tools/acoustics/radiation.py)
   sums the waves from patches of the panel at two virtual microphones,
   allowing for differences in travel time. It tracks 176 board modes
   individually and reduces the next 848 to
   [80 resonators](../tools/acoustics/upper.py) for the
   high-frequency attack. These add pressure without a corresponding
   field on the live map.

## Interpreting the listening study

The [five solos](../src/audio/listening.mjs) observe the same strike.
**String tone** includes the smoother effect of the board. **Soundboard**
gives its response without the exchange with other open strings.
**Open strings** includes the change those strings make to that response.
**Action** isolates the mechanism and **Duplex** the short wire sections.
Try A5 for the latter. The [player on this page](../src/methods.mjs)
adjusts each audition's volume. Use the displayed dB value to compare
the original stereo RMS over 3.5 seconds against the full piano.

The [calibration table](calibration.json) covers 30 pitches at 16
strengths. Two layers per pitch were reserved from the numerical fit.
For those 60 strikes at the rim microphone, median tuning error fell
from 3.05 to 1.31 cents. Median late-decay error fell from 5.01 to
3.43 dB, but its 90th percentile was still 19.84 dB. Late decay measures
the change in level between 1.6 and 3.6 seconds. Compare
`sets.combined.baselineNear` with `sets.combined.near`.

Design and listening drew on reserved examples too. The chord targets
constructed from separate recordings cannot test interaction during a
real chord. These comparisons describe agreement with recorded signals.
Establishing listener preference would require a controlled listening
test. Establishing physical accuracy would require measurements of the
same instrument. The [methods page](../src/methods.html) and
[data credits](../NOTICE.txt) give the provenance.

## Quick checks

Run from the repository root after `npm ci`.

```sh
node tests/acoustics.mjs
node tests/listening.mjs
```

The [contact test](../tests/acoustics.mjs) checks energy balance for
22,352 strikes and repeats a subset with four times as many substeps.
The [listening test](../tests/listening.mjs) adds the five unscaled
solos and compares both channels with the full render. See
[validation](validation.md) for experiments separating motion from
radiated pressure.

With NumPy and SciPy, `python tests/upper.py` checks the
[80 resonators](../tests/upper.py) and their onset timing without a
fresh solve. It skips the comparison against all 848 modes unless you
supply a projection cache.

## Regenerating acoustic tables

The normal build uses the checked-in tables. For optional regeneration,
use the [single-thread settings](board.md#optional-numerical-work) in a
Python environment with NumPy and SciPy. Leave `threadpoolctl` out of
that environment because the upper-band script requests two threads
when it finds that package.

* `python tools/acoustics/shank.py` replaces [shank.json](../src/audio/shank.json)
  and reports the change from 18 to 36 elements.
* `python tools/acoustics/radiation.py` solves 176 modes and replaces
  [residues](../src/audio/residues.json), [participation](../src/audio/participation.json),
  [phase](../src/audio/phase.json) and [directivity](../src/audio/directivity.json).
  Check the signed live grid against these tables afterward.
* `python tools/acoustics/upper.py` performs a much larger 1,024-mode
  solve. Use `--output` with a separate filename to compare a candidate
  with [upper.json](../src/audio/upper.json) before replacing it.

These scripts regenerate mechanical and radiation coefficients. The
[fitted profile](../src/audio/model.json) and historical calibration
results are separate inputs to the release.
