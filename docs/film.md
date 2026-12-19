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

The [soundtrack](../tools/film/soundtrack.mjs) plays both scores through
[Lune Physical](../src/audio/lune.mjs) with the player’s concert preset.
Each performance runs from its first note, including the prelude before
Bach’s fugue. The mix keeps the instrument’s room return and joins the
two excerpts with a raised-cosine crossfade. Slow changes in gain follow
whole phrases. The mixer applies no compression or limiting.

For the closing title, [the film score](../tools/film/timeline.mjs) holds
the fugue’s C3, C5 and E-flat 5 until 110.750 seconds on the score clock.
The instrument plays the chord and its release in the same pass as the
rest of the fugue. The keys, dampers and board follow those extended notes.
The player’s full score keeps its original timing.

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
node tools/film/soundtrack.mjs
npm run film:proof
WIDTH=1280 SAMPLES=3 node tools/film/render.mjs still 2.35 24.31 44.42 57.72
```

Look in `private/film/` for the 48 JPEG proofs, PNG stills, vibration
tables and the 48 kHz, 24-bit stereo mix, `soundtrack-physical.wav`.
The mix uses a fixed dither seed. To generate just the soundtrack,
run `npm run scores` and `node tools/film/soundtrack.mjs` after installing
dependencies. An optional output path lets you audition a separate mix.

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

Lune Physical synthesizes the piano from the score and pedal events.
The fugue score is adapted from [Kyle Rother, University of Cape Town](https://hdl.handle.net/11427/13106)
under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Changes include timing, articulation, dynamics, pedaling and the held
final chord.

Debussy’s score follows the [Noctave CC0 edition](https://noctavepiano.com/en/sheet-music/debussy-clair-de-lune/)
after Keith OHara and the Mutopia Project. The reference performances
guide the MIDI studies.

The original launch film used a different soundtrack. Its
[archived credits](https://github.com/o-zhu/open_grand/blob/archive/pre-lune-physical/docs/film.md#film-credits)
identify the piano samples and room measurements used in that edition.

[Full credits](../NOTICE.txt) · [Score editions](../assets/score/NOTICE.txt)
