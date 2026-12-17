# Making the Open Grand film

The player and the film share the [instrument builder](../src/instrument/scene.mjs),
[score planner](../src/audio/sequence.mjs), [action](../src/action/action.mjs)
and [soundboard painter](../src/board/live-paint.mjs). The film adds a
studio lighting rig, orbital cameras, a virtual lens and titles.
Each frame is drawn from a three-dimensional scene. The render runs
offline so the camera can take several exposures per frame.

## What to watch

| Film time | Event |
| --- | --- |
| 0:00 | Debussy’s *Clair de lune* begins as the plate lifts and the action slides forward. |
| 0:05.55 | Follow the pairs of notes on the keys, then circle the open lid. |
| 0:11.95 | Tilt over the iron plate and travel across the strings. |
| 0:18.60 | Look up at the ribs beneath the case. |
| 0:22.10 | The spruce panel turns into the light. Watch the gold lobes divide and fade. |
| 0:30 | The first C of Bach’s fugue enters over the fading Debussy chord. |
| 0:33.10 | Follow the hammers and dampers as the second voice enters. |
| 0:39 | The instrument and the moving soundboard appear side by side. |
| 0:44.60 | Orbit the separated instrument as it comes back together. |
| 0:55.53 | C and E-flat ring through the closing title. |

## One clock for each performance

[The edit](../tools/film/timeline.mjs) runs for 59.9 seconds at 60 frames
per second. Add 0.300 seconds to the film clock to get Debussy’s source
time. The first attack falls about 235 ms into the film. Bach’s fugue
begins at 82.964 seconds in the combined Prelude and Fugue. Its first
attack falls at exactly 30 seconds in the film, so the second offset
is 52.964 seconds.

The Lune II renders meet in a short raised-cosine overlap. Slow changes
in gain across phrases let the opening stay quiet and give the first
statement of the fugue room to grow. The mix keeps the tempo and the
dynamics within each attack. No compressor or limiter is applied at this
stage.

The film ends on a C-minor arrival early in the fugue. For the title,
the instrument holds the existing C3, C5 and E-flat 5 to 110.750 seconds
on the score clock. The [five-second closing take](../tools/film/cadence.flac)
comes from the same concert instrument, including the room return. It
begins at 108 seconds, just before the three attacks. The mixer checks
the phase match before blending the overlapping lead-in. The longer
releases are confined to the film. The full pieces in the player keep
their original timing.

[Performance](../tools/film/perform.mjs) evaluates the action at each
exposure time. [Fields](../tools/film/fields.mjs) runs the physical engine
from the beginning of each piece so all earlier resonances are present.
The film uses the [live board](board.md) with a 24 ms moving window. At
selected attacks, it blends in a short hold of the instantaneous
displacement magnitude from that same passage. This lets the viewer see
the nodal lines between moving regions of wood. The [map](../tools/film/board.mjs)
uses a common scale over the board, with a separate peak for each held
exposure. A 26 ms rise time softens sudden increases in display brightness
after a rest. All points share the same gain, so the nodal lines stay in
place.

## Render your own version

Use the [development setup](../CONTRIBUTING.md), installed Chrome with
hardware WebGL 2 and a recent FFmpeg build with libx264 and AAC. Run
these commands in the repository root. Plan on a few hundred MiB of
temporary files and several minutes to render on a capable GPU.

```sh
npm ci
npm run film:prepare
.venv/bin/python tools/film/soundtrack.py
npm run film:proof
WIDTH=1280 SAMPLES=3 node tools/film/render.mjs still 2.35 24.31 44.42 57.72
```

Look in `private/film/` for the 48 JPEG proofs, PNG stills, vibration
tables and 48 kHz, 24-bit mix. The [soundtrack script](../tools/film/soundtrack.py)
reassembles the checked-in concert blocks, applies the final room
return and crossfades to the held release. The 24-bit mix uses a fixed
dither seed.

```sh
WIDTH=3840 SAMPLES=11 SS=1.375 CRF=13 npm run film
sh tools/film/exports.sh

ASPECT=portrait WIDTH=2160 SAMPLES=13 SS=1.55 CRF=13 npm run film
ASPECT=portrait sh tools/film/exports.sh 'outputs/Open Grand - Portrait.mp4'
```

The 3,594 frames stream to FFmpeg through a temporary loopback server.
Final files are in `outputs/film/`. The [portrait version](../tools/film/portrait.mjs)
changes the camera projection, title layout and board placement to fit 4:5.
To check a passage cheaply, set `FIRST` and `LAST` to the first frame and
exclusive last frame. Use a unique `LABEL` to keep a test render separate.
Set `CLEAN=1` to omit the title overlay. Camera bearings, lenses, cuts
and timing curves are in [cameras.mjs](../tools/film/cameras.mjs).

## Film credits

Open Grand renders Claude Debussy’s *Clair de lune* and the fugue from
J. S. Bach’s Prelude and Fugue in C minor, BWV 847. The MIDI studies
take phrasing cues from [Maria João Pires](https://www.youtube.com/watch?v=Ch2mrPm1JnM)
and [Víkingur Ólafsson](https://www.youtube.com/watch?v=CGVL5j6BEKs).

Piano samples adapted from [The bitKlavier Grand](https://bitklavier.com/the-bitklavier-grand/),
performed by Matt Wang, recorded by Andrés Villalta and produced by
Dan Trueman at Princeton in 2021. Room response adapted from
[Detmold University of Music, Set C](https://doi.org/10.5281/zenodo.4116247).
Fugue score adapted from [Kyle Rother, University of Cape Town](https://hdl.handle.net/11427/13106).
These source materials use [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Changes include voicing, velocity selection, decay shaping, stereo
processing, room decoding, timing and pedal reconstruction. The final
chord in the closing take uses extended key durations.

Debussy’s score follows the [Noctave CC0 edition](https://noctavepiano.com/en/sheet-music/debussy-clair-de-lune/)
after Keith OHara and the Mutopia Project. The reference performances
guide the MIDI studies. The piano supplies all of the audio.

[Full credits](../NOTICE.txt) · [Score editions](../assets/score/NOTICE.txt)
