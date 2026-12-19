# Building the 3D grand

Choose **Exploded view** from the camera menu. The dotted lines show where
parts meet when the instrument is assembled. Choose **Trace sustain** and
move the slider slowly. The pedal rod and lever take up slack before the
short wooden pitman raises the tray. A single key can lift its own damper
farther than the tray. **Damper levers** shows that motion up close.

## Where the parts meet

[The assembly](../src/instrument/piano.mjs) builds a 2.74 m concert grand
from curves, cross sections and solids. Dimensions combine published
observations with estimates. In the assembled instrument, X runs from the
front rail toward the tail, Y points up and Z runs from bass to treble.
World coordinates use metres. The [action linkage](../src/action/linkage.mjs)
uses millimetres.

| To change | Start here | Keep aligned |
| --- | --- | --- |
| Rim and lid | [Case plan](../src/instrument/piano/case-plan.mjs) | The curved rim, lid overhang and catch share the same outline. |
| Plate and soundboard | [Plate seats](../src/instrument/piano/plate-bores.mjs) | Add 31 mm to local plate heights once. Match bolt centres to the holes through the board. |
| Strings and hammers | [Scale](../src/instrument/piano/scale.mjs) and [action placement](../src/instrument/register.mjs) | Each hammer meets the underside of its wire group at the strike fraction used by the [sound model](../src/audio/scale.mjs). |
| Pedals and dampers | [Pedal linkage](../src/instrument/piano/trap-motion.mjs) and [lift curve](../src/action/pedals.mjs) | The 71 dampers cover MIDI 21–91. Full damper lift is 5 mm. |

The 88 keys play 243 speaking wires. The lowest eight keys have one wire
each, the next five have two, and the remaining 75 have three. The lowest
20 keys use copper windings. At runtime the [wire renderer](../src/instrument/wires.mjs)
draws these spans from their endpoints. The [action](../src/instrument/rank.mjs)
reuses moving parts across the keyboard and positions each mechanism
individually. See [From key press to impact](action.md) for timing.

## Frame timing and navigation

The 3D view follows the browser’s animation callbacks. On fast displays,
the [stage](../src/stage.mjs) checks GPU completion before submitting a
third frame. If both earlier frames are still in flight, it skips the
obsolete pose. Each new pose samples the audio clock independently.
The display cadence never sets the audio sample rate. When the piano
and camera are at rest the app stops requesting animation frames.
Input, transport changes, resizing and the pedal mechanism wake it again.

Both graphics profiles use WebGL 2. Windows requests one spatial pass
with browser antialiasing at up to 1.25 device pixels per CSS pixel and
about 2.1 million pixels. It also checks outstanding GPU work at ordinary
refresh rates. Other desktops keep the original display settings.

Orbiting, panning and zooming use the same full geometry, sampling grid
and depth handling as a stationary view. Input never changes the detail
of a bridge, tuning pin or action part. There is no timed switch back
to a higher-quality image when a drag stops.

[The renderer](../src/instrument/stationary.mjs) stores color and depth
for static parts of the piano and the lid reflection. A new projection
rebuilds those layers. Identical projections reuse them while the keys,
strings, dampers and pedals keep moving. Assembly and size changes
invalidate the affected layers. A device with incompatible depth buffers
or insufficient cache space draws the full scene directly throughout.
The two paths can differ at antialiased edges.

Run `node tests/navigation.mjs` to compare the first moved frame with
the released and settled view at the same camera angle. The test uses
both graphics profiles. Add `--webkit` to run it in WebKit.
`node tests/stage-performance.mjs` checks rendering work, pixels and
context recovery. `node tests/idle.mjs` checks sleep and wake.

## Edit and rebuild

Use Node.js 22.22 or later. From the repository root, check the supplied
assets and open the app.

```sh
npm ci
npm run test:geometry
npm run dev
```

Use Ctrl+C to stop the server. Changes to solids, wire paths or parts
that cast shadows need a fresh lighting pass. The [bake](../tools/instrument-bake.sh)
and [clearance check](../tools/instrument-check.sh) require a C++20 compiler,
Embree 4 and oneTBB. Export `EMBREE_PREFIX` and `TBB_PREFIX` as the two
installation roots. Both need a `lib` directory. The Embree root must
also contain `include/embree4/rtcore.h`. Set `CXX` to override `c++`.

```sh
unset REUSE SAMPLES
npm run build:geometry
sh tools/instrument-check.sh
npm run test:geometry
npm run dev
```

The [packer](../tools/instrument-pack.mjs) groups parts by motion and
rounds positions to a 10 µm grid. The [lighting pass](../tools/instrument-light.cpp)
traces 320 directions per general visibility sample. Keep the four
outputs in [assets/instrument](../assets/instrument/) together.

- `grand.bin` carries meshes, motion tags and vertex lighting.
- `light.bin` carries projected shadows, wire lighting and a light volume for the music desk.
- `rank.bin` carries lighting for the moving action, key sticks, rails and frame.
- `motion.bin` holds the earlier simplified indices for geometry checks.
  The interactive stage no longer requests them. Regenerate the fixture
  with [`node tools/motion.mjs`](../tools/motion.mjs) after packing.

The clearance check sweeps 12 poses at four lateral shifts. For a quick
check of the finish, run `node tests/iron-finish.mjs`.
[Seven clear spans](../tests/clear-surfaces.mjs) cover both sides of
the rim, the fallboard and the iron. The test checks height, normals,
material and coverage, then samples the light maps separately to catch
shadows left by an earlier build.
