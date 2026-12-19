# Reading the soundboard

Open **Soundboard** and choose a mode. Find a bridge point near a line
where the color changes sign, then one near the peak of a lobe. The
**Bridge displacement** bars show how strongly the same force at each
point would excite that mode. Playing those keys also changes the pitch,
so a small bar can still produce a loud note through other modes.

The board follows the same strikes and pedals as [Lune Physical](engines.md).
Its separate mechanical simulation preserves the spatial mode shapes
needed by the display. It runs while you watch the board or enable action
noise. Opening the display mid-phrase initializes the ringing keys from
the current instrument state.

## Three ways to see motion

| View | What the colors show |
| --- | --- |
| [Soundboard](../src/board/display.mjs) | One of the first 40 bending patterns, each scaled to its own peak. **Follow notes** uses smoothed modal energy when available and otherwise estimates it from the notes. |
| [Live soundboard](../src/board/live.mjs) | The root mean square (RMS) of the combined displacement over a 24 ms window. The whole board shares a scale that adapts to the music. |
| **Slow replay** | A captured slice at 1/160 speed. Gold and blue show opposite directions of motion. |

The [live grid](../src/board/live-grid.mjs) preserves the signs and
relative sizes of 176 mass-normalized shapes on a common scale. Each
shape occupies 106 × 72 points spaced 20 mm apart. At 48 kHz the
[mechanical solver](../src/audio/core.c) supplies 8,000
sets of signed coordinates per second. Each coordinate `q` stores modal
displacement times angular frequency. The [projector](../src/board/projection.mjs)
reconstructs the field at each grid point using

```text
u(x,z,t) = Σᵢ φᵢ(x,z) qᵢ(t) / (2π fᵢ)
```

The sum comes **before** squaring for RMS. Two equal, opposite contributions
cancel. Under load the [display](../src/board/history.mjs) can sample fewer
instants across the window while retaining all 176 modes. Color gives a
relative displacement estimate. It cannot tell you the sound pressure at
the listener or the travel of the wood in micrometers.

## One attack at a time

[![Three snapshots of the moving soundboard. Blue troughs separate four gold lobes in the first image and five in the last.](images/attacks.jpg)](https://open-grand.zhuou557737.chatgpt.site/?piece=bach&t=169&vibrations=1)

The first image catches a C5 in Bach’s fugue at **2:50.334875**, about
49 ms after the hammer struck. Four patches of wood move strongly, with
quiet bands between them. Just a third of a second later, at **2:50.671250**,
the pattern has shifted. At right, the opening of Debussy’s *Clair de lune*
at **0:11.403500** produces five distinct lobes.

These stills use the absolute value of a single displacement sample,
`|u|`, scaled to the peak within each image. Each patch can contain
contributions from many modes. Averaging over 24 ms softens the narrow
bands. That is why the [player](https://open-grand.zhuou557737.chatgpt.site/?piece=bach&t=169&vibrations=1)
usually shows broader areas of motion. For a closer look, capture an
attack with **Slow replay**. Its two colors also reveal the direction.

[![The live envelope view of the soundboard beside the concert grand](images/live.jpg)](https://open-grand.zhuou557737.chatgpt.site/?piece=bach&t=151&vibrations=1)

### Make a still

With the [development setup](../CONTRIBUTING.md) and Chrome installed,
run the commands below in the repository root. The times refer to the
whole performances. In particular, Bach’s clock includes the prelude.

```sh
npm run scores
node tools/film/snapshot.mjs bach 170.334875
node tools/film/snapshot.mjs bach 170.671250
node tools/film/snapshot.mjs debussy 11.403500
```

The [snapshot tool](../tools/film/snapshot.mjs) writes a 2400 × 3072
portrait, a transparent version and a 3600 × 2460 transparent landscape
to `outputs/board/`. Replace the piece and time to explore another
attack. The [sampler](../tools/film/plate-samples.mjs) runs the score
from the beginning to preserve the phases of earlier notes. It rounds
the requested time to the nearest 1/8000 second.

For the first C5 picture the SHA-256 of the 7,632 displacement magnitudes
as little-endian Float32 values is
`0cd01993b23f9f19a262694a5f287ad3491dc23a088854e43011023df68b4be8`.
The checksum covers the raw magnitudes, so comparisons are independent
of palette, anti-aliasing and PNG compression.

## From the spruce panel to the grid

The [geometry extractor](../tools/board/extract.mjs) reads the outline,
holes, rim opening, 17 ribs, two bridges and 88 contact points from the
instrument. The [plate solver](../tools/board/plate.py) models a panel
that tapers from 9 mm to 6 mm at the edge. Its stiffness differs along
and across the grain. The spruce constants come from Table 1 of
[Boutillon and Ege](https://ppi-lms.polytechnique.fr/xavier.boutillon/Annexes/Boutillon2013.pdf).
The ribs and bridge stock add mass, bending stiffness and torsional
stiffness. Distributed springs approximate the rim support.

A Rayleigh–Ritz calculation with cubic splines at 6 mm spacing solves
`K φ = ω² M φ` with unit modal mass. The predicted frequencies depend
on the assumed materials and support. Mode 1 in the shipped
[audio table](../src/audio/residues.json) is 44.53 Hz and mode 176 is
1,951.62 Hz. The solver evaluates the splines directly at the bridge.
Interpolating the display grid can miss a node or a cut
edge. Use the audio table for drive coefficients.

The [generator](../tools/board/generate.py) assumes a damping ratio
`ζ = 0.010 + 0.008 / (1 + (f/140)²)` for frequency `f` in hertz.
The stored `loss = 2π f ζ` has units of inverse seconds. For an isolated
mode the amplitude envelope falls as `exp(−loss × t)` and the energy
envelope as `exp(−2 × loss × t)`. A played note also involves
continuing excitation and energy exchange with the [strings](acoustics.md).

## Check the shipped tables

From the repository root after `npm ci`, run these without a browser or a
new solve.

```sh
node tests/board.mjs
node tests/live-grid.mjs
node tests/live-plate.mjs
```

They check [geometry and contacts](../tests/board.mjs),
[signed shapes and microphone projections](../tests/live-grid.mjs), and
[state capture, cancellation and unchanged audio](../tests/live-plate.mjs).

## Optional numerical work

Use a Python environment with NumPy and SciPy. Set these limits in the
same shell before starting Python. The [coarse check](../tests/board.py)
compares a rectangle with an analytical solution and checks the ribbed
panel at 26 mm spacing.

```sh
export VECLIB_MAXIMUM_THREADS=1 OPENBLAS_NUM_THREADS=1
export MKL_NUM_THREADS=1 OMP_NUM_THREADS=1
python tests/board.py
```

The following commands each run a much larger solve. Choose one according
to the change under study.

* `python tools/board/live.py --check` compares a fresh solve with the
  audio tables and the decoded live grid without replacing them.
* `python tools/board/live.py` replaces only
  [live-map.json](../src/board/live-map.json). Both forms of the
  [live generator](../tools/board/live.py) check signed bridge weights and
  stereo gains. Flipping both signs can preserve the audio while reversing
  the motion against an older grid.
* `python tools/board/generate.py` solves 108 modes and replaces
  [map.json](../src/board/map.json), [modes.json](../src/board/modes.json)
  and [admittance.json](../src/board/admittance.json). Adding `--audit`
  also compares grid spacings, rim restraint and integration accuracy.
  A geometry change also calls for reviewing the
  [acoustic tables](acoustics.md#regenerating-acoustic-tables).
