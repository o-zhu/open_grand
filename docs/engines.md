# Hearing the model

Open **Sound → Sound engine → Physical model**. Play a built-in piece, import
a MIDI file or connect a keyboard with **MIDI input**. The URL parameter
`?engine=physical` selects this mode on load. Add `&vibrations=1` to open
the live soundboard.

For a short experiment, choose **Dry piano**, set **Sustain depth** to zero
and play a chord. Try it again with sustain held and release the keys.
Watch **Live soundboard** as the chord fades. **Slow replay** shows the
signed motion behind the live display. Try switching engines during playback
to hear the same passage with the same timing and controls. A switch keeps
the score position. A paused score stays paused. Held live notes end at
the switch. **Reset sound** restores Lune II · Live. Select Lune II · Studio
or use `?engine=studio` to enable the previous [prepared performances](music.md#what-you-hear).

## Where the sound comes from

| Source | Lune II · Live (default) | Physical model |
| --- | --- | --- |
| Featured performances | Velocity-layered piano samples | Synthesis from score events |
| Other scores, imported MIDI and live keys | Velocity-layered piano samples | Synthesis from hammer strikes |
| Live soundboard | A parallel simulation follows the performance | The simulation producing the sound |
| Action noise | Optional modeled mechanical layer | One of five modeled contributions |

The [score planner](../src/audio/sequence.mjs) converts key velocity and
timing into a key motion, hammer speed at contact and release. Both a
live gesture and a score can hold a key or a pedal. The
[engine](../src/audio/engine.mjs) applies events at sample boundaries.
Pedal controllers 64, 66 and 67 operate sustain, sostenuto and soft pedal.
Turn on **Continuous MIDI pedal** to retain intermediate sustain depths.

With a keyboard connected, **Sound → MIDI touch** controls live Web MIDI
in Lune II · Live and Lune II · Studio. **Balanced** maps velocity 64 to 55
and **Gentle** maps it to 46. Both preserve 1 and 127. **Linear** keeps
each incoming velocity. All three use a dedicated [MIDI sampler](../src/audio/lune-response.mjs).
**Original · bypass** restores the original levels, room and velocities
for new controller notes. Held notes finish on the path where they started.

The MIDI sampler shares the recordings with the score and makes its own
copies of the level tables and room response. It measures the 12–280 ms
attack in stereo, interpolates levels in dB between recorded velocities
and plays the direct sound once. The room fades in from 4 to 8 ms. A
stereo peak limiter on this input alone caps peaks at 0.985 with a 55 ms
release time constant and no look-ahead. Compatibility mode uses a soft
peak curve. The physical model, on-screen piano, computer keys, built-in
pieces, imported files and exports keep their original signal paths.
Pedal controls continue to operate the whole piano.

When you connect a MIDI keyboard, Lune II starts loading its samples.
If you play before they are ready with the score stopped, the physical
model sounds the first phrase immediately. Lune II takes over at a new
attack after you release the keys, sustain and sostenuto. Each MIDI port and
channel owns its held keys. Disconnecting one input or sending All Notes
Off on one channel leaves keys held by another channel sounding.

In the [C solver](../src/audio/core.c), a hammer meets the wires in their
current state. The wires couple through the bridge. The load on the board
depends on damper contact, and raised strings can exchange energy with
the board. The stereo output combines the speaking strings, soundboard,
action, sympathetic strings and duplex segments. **Inside the sound**
lets you listen to these contributions separately. Its demos use 26%
action noise for the full piano and every solo. The main player starts
at 0% and has its own action control. The live vibration
display reads [176 signed modal coordinates](../src/audio/plate-capture.mjs)
from the running solver.

Physical mode bypasses the Lune II bank and concert masters. It still
uses [fitted parameters](../src/audio/model.json) informed by recorded
piano tones. The concert hall includes an adapted measured room response
embedded in the WebAssembly module. Choose **Dry piano** to remove room
reflections. See [credits and license terms](../NOTICE.txt) for the
calibration and acoustic data.

## Timing and export

Live playback waits for the sample bank and room response before setting
its start time. The keys use the output clock, allowing for device latency
and the next display refresh. A missed frame samples the current pose.
A note at time zero includes its key travel before the hammer lands.

Lune II exports use the same local sampler as playback. A long export
renders in sections with enough overlap for a full note and room decay.
A first pass measures the peak for the whole performance so every section
uses the same gain.

The browser normally runs an [AudioWorklet](../src/audio/worklet.mjs).
The compatibility path uses the same event scheduler and solver. On
seeking or resuming, a [worker](../src/audio/seek.mjs) reconstructs up to
about 3.5 seconds of preceding music and transfers the state to the audio
thread. The start aligns to a 128-frame boundary. Older ringing notes are
approximate. A live strike during preparation takes priority and uses the
faster reconstruction from held keys and pedal history. That path also
works when a seek worker is unavailable.

**Export FLAC** and **Sound → Export WAV** render the selected piece once,
regardless of loop or playlist settings. The FLAC worker encodes 24-bit
stereo at 48 kHz from the render before WAV quantization. The bit depth
describes the file. Source precision varies by performance. Both exclude live
overdubs and ignore the listening volume. Physical export keeps manual
sustain and soft pedal settings. Sostenuto follows the score because it
captures keys that are already down. The [WAV worker](../src/audio/export.mjs)
uses one continuous solver at 48 kHz, adds a two-second tail and fades the
last 1.5 seconds. It applies one peak-based gain across both channels
before writing 16-bit stereo PCM. Long scores take more compute time and
temporary storage. Press **Cancel** to stop an export.

## Check the implementation

After installing the project dependencies, run these from the repository root.

```sh
node tests/physical-player.mjs
node tests/seek.mjs
node tests/live-plate.mjs
node tests/listening.mjs
```

The player test blocks recording access during physical playback and
export. It checks live input, transport and engine changes, compares
stereo samples to the solver and checks the worker WAV against the
[offline renderer](../src/audio/offline.mjs). The other tests compare
prepared seeks with direct integration and verify the vibration tap
against the solver's internal state.

After `npm run build`, `node tests/keyboard.mjs` simulates two MIDI inputs
and checks routing, releases, bypass, typing, mouse and imported scores.
Add `--compat` for the fallback. Run `node tests/lune.mjs` in Chrome or add
`--webkit` to verify the original bank stays intact and check the MIDI
sampler's dynamics, room and peaks. Hardware latency and keyboard feel
still require an actual controller.

The shipped `src/audio/physical.wasm` is ready to use. To rebuild it,
use `sh tools/dsp.sh` with a Clang toolchain supporting C23 `#embed`,
WebAssembly SIMD and `wasm-ld`. Set `WASM_CC` to the Clang executable
when it is outside your PATH.
