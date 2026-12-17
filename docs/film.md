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
| 0:00 | The plate rises and the action slides forward. The hammers keep playing Debussy. |
| 0:05 | Follow the glints on the keys into a full-lid orbit. |
| 0:14 | Tilt over the plate, then travel across the bridge and strings. |
| 0:21 | Pass below the piano to see the ribs. The spruce panel lifts into view. |
| 0:25 | The vibration map appears on the wood as the right hand descends. |
| 0:30.55 | Bach’s C meets Debussy’s A-flat bass. Follow the keys, hammers and dampers. |
| 0:39 | The live map shows the sprung board responding to the three voices. |
| 0:44 | Orbit the separated instrument as it comes back together. |
| 0:54.70 | The C-major ending rings through the title card. |

[The edit](../tools/film/timeline.mjs) runs for 59.9 seconds at 60 frames
per second. Source time is film time plus 141.270 seconds for Debussy and
121.097 seconds for Bach. The stereo Lune II renders meet in a short
raised-cosine overlap, with a single +5.4 dB gain across the whole film.
There is no tempo change or loudness automation.

[Performance](../tools/film/perform.mjs) evaluates the action at each
exposure time. [Fields](../tools/film/fields.mjs) runs the physical engine
from the beginning of each piece to include preceding resonance. Every
frame uses the previous 24 ms of motion. The [color map](../tools/film/board.mjs)
uses a shared, adapting scale across the whole board. It shows relative
modeled displacement. The two musical clocks change over at the first
Bach attack, while Debussy’s audio tail fades out.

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
WIDTH=1280 SAMPLES=3 node tools/film/render.mjs still 2.4 27.9 41.7 56.8
```

Look in `private/film/` for the 48 JPEG proofs, PNG stills, vibration
tables and 48 kHz, 24-bit mix. The [soundtrack script](../tools/film/soundtrack.py)
reassembles the checked-in concert blocks and applies the last room
return. Separate quantization of those blocks can change the lowest
bits relative to a mix made directly from the continuous masters.

```sh
WIDTH=3840 SAMPLES=7 SS=1.25 CRF=13 npm run film
sh tools/film/exports.sh

ASPECT=portrait WIDTH=2160 SAMPLES=11 SS=1.55 CRF=13 npm run film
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
processing, room decoding, timing and pedal reconstruction.
[Full credits](../NOTICE.txt) · [Score editions](../assets/score/NOTICE.txt)
