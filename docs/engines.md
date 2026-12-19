# Lune Physical

Open Grand uses one instrument for built-in scores, imported music, live
keys and file exports. Older links with `?engine=studio` or
`?engine=physical` open the same piano. The
[archive before Lune Physical](https://github.com/o-zhu/open_grand/tree/archive/pre-lune-physical)
preserves Lune II Live, Lune II Studio and the former selectable Physical
model, with their code, assets and controls.

For an experiment, choose **Sound → Dry piano**, set **Sustain depth** to
zero and play a chord. Try again with sustain held, release the keys and
then lift the pedal. Turn on **Live soundboard** to see the bridge excite
the board. **Reset sound** restores the concert preset, including 10%
sustain depth and 100% reflections.

## How a strike becomes sound

The [solver](../src/audio/lune/piano.c) advances damped mechanical modes
in WebAssembly. Each mode with damped frequency *f* and loss *q* obeys

```text
x″ + 2q x′ + ((2πf)² + q²)x = 0
```

At each step the two state coordinates rotate through 2πf / sample rate
and shrink by exp(−q / sample rate). A faster opposing mode transfers the
hammer impulse into each ringing mode. The left and right microphone
projections can differ in amplitude and phase. Neighboring modes beat
against each other. Faster losses let the attack change color as it fades.

The [parameters](../src/audio/lune.bin) identify the combined response
of strings, bridge and soundboard from the earlier desktop Lune II Live
instrument. They are a reduced physical description. The same sound can
admit more than one set of mechanical parameters. The file contains
88 tuning and gain tables, 5 × 88 strike descriptions and a packed table
of 125,119 modes. One strike excites 195–512 modes. Each little-endian
`Strike` header contains a starting index, mode count, contact rate,
flight and lifetime. Each `Mode` has a frequency, positive loss and four
stereo projection coefficients. Within a strike, modes are ordered by
loss. The final group of four may include silent padding. The solver
retires groups as their motion dies away.

The [bridge](../src/audio/lune/bridge.h) exchanges energy with 88 additional
string coordinates through a passive scattering junction. Unstruck strings
ring longer with the dampers lifted. The coupling is deliberately weak.
The archived reference includes body resonance in each strike and cannot
determine this coupling independently. The [concert space](../src/audio/lune/room/room.h)
uses path delays, damped modes and a scattering network. Its delay lines
start empty. **Concert hall**, **Scoring hall** and **Recital stage** mix
in progressively less of this same room. **Dry piano** bypasses it.

The [fit report](lune/) covers all 88 keys at the five calibrated velocities.
It includes the data, reproduction commands and separate statistics for
damped and undamped strings. The [credits](../NOTICE.txt) identify the
Princeton piano and Detmold room sources used in calibration.

## Touch and pedals

The [score planner](../src/audio/sequence.mjs) works back from each intended
onset to start the key and hammer. The [engine](../src/audio/engine.mjs)
applies events at the requested audio frame. Hammer speed selects the
nearest calibrated touch. There are five mode sets per key centered at
MIDI velocities 18, 44, 68, 91 and 115 and a gain for each velocity 1–127.
Voicing shifts the choice of mode set with per-key level compensation.
It takes effect on the next strike.

**MIDI touch** affects the connected controller only. **Balanced** maps
velocity 64 to 55 and **Gentle** maps it to 46. Both preserve 1 and 127.
**Linear** keeps the incoming velocity. These modes interpolate modeled
attack levels in dB across voicing boundaries and allow extra headroom.
**Original** uses the score response and the incoming velocity. The
controller, on-screen keyboard and score share the same room and pedals.
A stereo peak guard acts above 0.90 during playback.

- **Sustain, CC64.** A released string stays free at half depth or above.
  Below half depth the added decay time constant for MIDI key *m* is
  `(0.022 + 0.062 × ((92 − m) / 71)²) × (1 + 5 × depth)` seconds.
  As motion approaches rest, a short smooth taper ends the strike.
  Its threshold depends on the strike’s own peak motion. The coupled
  string bed and room keep ringing independently. Keys 92–108 have no
  dampers. Turn on **Continuous MIDI pedal** to retain intermediate
  sustain values in scores.
- **Sostenuto, CC66.** Press the pedal to hold keys already down.
- **Soft, CC67.** The traditional stop reduces effective impact velocity
  by up to 17%. On three-wire notes the short concert shift keeps the
  third wire in contact. Its reduced attenuation is a modeling estimate.

A repeated strike damps the previous motion of the same key with a 42 ms
time constant. A release already in progress follows its initial damping
curve. This limits how closely the simulation can follow rapid repedaling.

## Motion and the listening study

The [mechanical model](acoustics.md) still supplies the action, felt-force
experiment, optional mechanical noise and [176 soundboard coordinates](board.md).
The player loads `mechanism.wasm`, compiled without the measured room.
During normal listening the second audio-rate solve sleeps until a board
display or action noise needs it. Opening the display mid-phrase starts it
from the ringing keys. It does not feed back into the fitted piano tone.

[Inside the sound](https://open-grand.zhuou557737.chatgpt.site/methods.html)
lets you hear the mechanical model on its own. **Full piano** combines
the five parts of one simulated strike in `physical.wasm`, with action
noise set to 26%. In this study, **Concert hall** adds a measured room
response from Detmold. **Dry piano** and **Before fitting** bypass it.

The [study’s calibration table](acoustics.md#interpreting-the-listening-study)
compares the mechanical model with microphone recordings. The
[Lune Physical report](lune/) compares the main piano with the archived
Lune II Live player, with room effects off in both.

## Timing, seeking and export

An [AudioWorklet](../src/audio/worklet.mjs) or the compatibility callback
runs the same solver. The keys follow the output clock with an allowance
for device latency. A dropped display frame skips to the current pose.

On seek or resume a [worker](../src/audio/seek.mjs) integrates up to eight
seconds of preceding music. It transfers the mechanical and acoustic
state to the player at a 128-frame boundary. Earlier ringing notes are
approximate. A new strike during preparation takes priority and uses
the faster reconstruction from held keys and pedal history. This also
works if a seek worker is unavailable.

**Export FLAC** and **Sound → Export WAV** render the selected piece
once, excluding playlist repeats, live overdubs and listening volume.
Manual sustain and soft settings carry over. Sostenuto follows the score.
The [offline renderer](../src/audio/offline.mjs) keeps one continuous
instrument at 48 kHz, allows five seconds for decay and fades the last
12 ms. It applies one peak-based gain to both channels before encoding
24-bit stereo FLAC or 16-bit stereo WAV. Long scores require more time
and temporary storage. Press **Cancel** to stop an export.

## Check the build

Use `npm ci` and `npm run build`. Rebuilding the shipped instrument is
optional. With Zig 0.14.1 on the path, run `npm run build:lune` before
building. The last two tests below need desktop Chrome.

```sh
node tests/physical-player.mjs
node tests/lune-decay.mjs
node tests/seek.mjs
node tests/live-plate.mjs
node tests/listening.mjs
node tests/lune.mjs
node tests/live.mjs
```
