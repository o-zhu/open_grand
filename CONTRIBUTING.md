# Working on Open Grand

## Get a running piano

Use Node.js 22.22 or later and npm. Run `npm ci`, then `npm run dev`.
The default address is [127.0.0.1:4859](http://127.0.0.1:4859/).
`PORT=4860 npm start` serves an existing build on a different port.
After an edit, rerun `npm run build` and reload the page.

Keep changes in source. The build replaces `dist/`, generated previews
live in `outputs/` and the tools use `private/` as disposable working space.
All three directories stay out of Git. The website is static and uses
relative asset paths. Preserve `.wasm` as `application/wasm` and serve
JavaScript with its usual MIME type. Native MIDI needs permission and
a browser that supports Web MIDI on a secure origin or localhost.

## Pick a starting point

* [App and controls](src/app.mjs) switch views, manage the transport and
  route gestures to [the audio graph](src/audio/player.mjs). A change
  here can affect both live notes and playback after a seek.
* [The stage](src/stage.mjs) chooses cameras and the 3D assemblies.
  [Instrument](docs/instrument.md) covers mesh regeneration and lighting.
  [Action](docs/action.md) covers the key, hammer and damper linkage.
* [The scheduler](src/audio/sequence.mjs) is shared by the instrument
  and [film](docs/film.md). Score times represent string attacks. Moving
  the start of a key press changes preparation time.
* [Lune Physical](src/audio/lune/piano.c) synthesizes the playable piano.
  See [the solver](docs/engines.md) and [fit checks](docs/lune/).
* [The mechanical solver](src/audio/core.c) powers the force and soundboard studies. Start with
  [the acoustic model](docs/acoustics.md) and [the board](docs/board.md)
  before changing constants or rebuilding coefficients.
* [Music](docs/music.md) explains how to add another piece.
  Include the source, terms and modifications for each new asset.

## Checks

Run `npm test` from a clean install. It uses the prebuilt WebAssembly,
packed mesh and tables. Further checks are grouped by what changed.

| Command | Scope | Additional tools |
| --- | --- | --- |
| `npm run test:geometry` | Geometry subset, clear surfaces and mechanical constraints | None |
| `npm run test:browser` | Rebuild, play, seek, import, export and inspect multiple layouts | Google Chrome and Playwright WebKit |
| `npm run benchmark` | [Silent playback and graphics timings](docs/performance.md) with optional local load | Google Chrome |
| `npm run test:portable` | Exercise the single HTML through `file:` in both browsers | Same browsers, about 20 MiB for output |
| `npm run test:physics` | Numerical checks including isolated contributions and modal projections | Python, Clang with WebAssembly SIMD and C23 `#embed` support, `wasm-ld` |
| `npm run test:concert` | Headroom stress cases and full performance renders | Google Chrome for score extraction, substantial CPU time |
| `npm run test:velocity` | Extended pass over 88 keys, 127 velocities, five room settings and three shift positions | Substantial CPU time |

For the browser groups, install desktop Chrome and run
`npx playwright-core install webkit` for the revision in the lockfile.
Allow time for the first WebKit load of the offline page. Run groups
one at a time when they write to the same build directory.

Use `await muteOutput(page)` from [the test helper](tests/silent.mjs) before
navigating any page that can generate audio. Headless WebKit can use the
speakers. Record or meter signals upstream of the test page's final gain.

For numerical work on a Unix-like system, use a Python 3.12 environment.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
export PYTHON="$PWD/.venv/bin/python"
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
export VECLIB_MAXIMUM_THREADS=1 MKL_NUM_THREADS=1
npm run test:physics
```

Set `WASM_CC` to a compatible Clang binary if the system compiler lacks
the WebAssembly target. `npm run build:lune` uses Zig 0.14.1
to rebuild the instrument and mechanics modules. Set `ZIG` to the compiler
path if needed. `npm run build:wasm` also rebuilds the study and projector.
`npm run build:geometry` needs Embree 4 and oneTBB as described in the
[instrument guide](docs/instrument.md). Both are optional for web work.

For one fast velocity check, run `node tests/response.mjs warm 0 60 60`.
Use `OPEN_GRAND_RATE` for 44100, 48000 or 96000 Hz. Include the register,
velocity, pedals, sample rate, engine and a minimal reproducible score in
an audio bug report. Avoid uploading recordings you cannot share.

## Static hosting

Run `npm ci && npm run build` and deploy only `dist/`.
The browser loads the fitted instrument, geometry and selected score.
There are no performance streams or separate hosting encodes to prepare.
Keep `.wasm` and `.bin` files intact when copying a build.

## Sending changes

Explain what someone can see or hear, how to reproduce it and which
checks you ran. For rendering changes, compare a still from the same
camera. For audio changes, use the same MIDI passage and matched playback
gain. Describe any audible tradeoff and distinguish an internal regression
test from a comparison with a recorded piano.
