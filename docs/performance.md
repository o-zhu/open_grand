# Measuring Open Grand

Measure three things separately. A missed audio deadline can be audible even when the page draws 60 frames per second. A late frame can make a key look early or late even when the music is intact. Loading and seeking can block interaction before either steady-state measurement starts.

## Run the silent browser benchmark

With the [development dependencies](../CONTRIBUTING.md) and desktop Chrome installed, run these commands from the checkout.

```sh
npm run benchmark
node tools/benchmark.mjs --tabs=12
node tools/benchmark.mjs --views=board,follow,live --seconds=30
```

The first command builds the instrument. Subsequent commands use the current `dist/`. Each starts an isolated headless browser and a short-lived loopback server. All audio-capable browser tests install [a zero-gain output](../tests/silent.mjs) before opening the instrument. Meters read upstream of the mute. The browser suite first checks signal and silence on either side of it. This leaves the device clock, exported audio, personal browser profile and system volume alone.

The default run measures 11 seconds in each of eight views of *The Nutcracker Suite*, starting playback at 423.9 seconds. The test uses a 1680 × 1050 viewport at 2×. The extra pages each touch 16 MiB of local data. Half run short CPU bursts and up to two draw a moving canvas. Use fewer tabs on memory-constrained machines. These pages simulate active competition for resources. A minimized or sleeping browser tab will often do less work.

Run alternating orders on each revision with the same Chrome, device, power profile and output route. Keep heavy background work constant. For a revision without this harness, copy `tools/benchmark.mjs` and `tests/silent.mjs` to a separate checkout and run the Node command after building there. Compare one JSON record per view.

| Field | Interpretation |
| --- | --- |
| `clickToAnchorMs` | From Play to receipt of the worklet's start message. Includes first-use audio setup and reconstruction at the requested timestamp. Hardware delay is separate. |
| `meanRenderCapacityPercent` | Mean Chrome audio rendering budget used, sampled every 250 ms. A value approaching 100 leaves little margin. [Chrome profiling guide](https://web.dev/articles/profiling-web-audio-apps-in-chrome) |
| `initialUnderruns` | Device underrun counter through 380 ms after the start message. May include device initialization and silent callbacks. |
| `playbackUnderruns` | Change in the counter during the measured interval. A missing [experimental playback counter](https://developer.mozilla.org/en-US/docs/Web/API/AudioPlaybackStats) is reported as `null`. |
| `fps`, `frameP99Ms`, `framesOver25ms` | Animation callback cadence and the long tail of callback intervals. They cannot establish physical screen presentation or GPU execution time. |
| `mode` | A prepared seek restored the recent history. A direct seek reconstructed held keys and pedals locally. |

## Keep the signal intact

- Keep the live, export and compatibility engines on the [same event clock](../src/audio/transport.mjs). At 48 kHz, a 128-frame block covers 2.67 ms. Keep fitting, long pre-rolls, encoding and file reads outside that interval. [Audio Worklet design](https://developer.chrome.com/blog/audio-worklet-design-pattern)
- The Lune bank stores rate-dependent rotations once. [WebAssembly SIMD](https://v8.dev/features/simd) updates independent modal groups, then accumulates the original order. Preserve the 112 voices, release thresholds, hammer contact, room response and limiter when benchmarking. The mechanical build omits unused microphone paths. The independent full study remains in `physical.wasm`.
- A calibration belongs to one module, fitted model and sample rate. Give each worker a fresh instance. A transient seek snapshot omits the immutable Lune bank already installed at both ends. Never persist it across builds. On machines with at least six logical processors a long seek can prepare two active engines independently. Accept their states together only at the same clock, origin and event index.
- On an ordinary pause the worklet fades the output over seven milliseconds, stops at a render boundary, and keeps the existing strings, room, mechanism and event cursor. Resume from the next sample without a seek worker. A change to a paused score, a live key, new controls or a move to the background discards this state. Test both instant reversal and a long pause.
- After a paused seek or performance with live notes, allow 180 ms for the playhead to settle before preparing one score-only position on a capable desktop. Consume the same work if Play arrives during preparation. Either kind of cue expires after 30 seconds. Preparing a fresh position costs up to one normal seek even if the listener never resumes.
- On capable devices, Follow notes and Live vibrations can use a separate [mechanism worker](../src/audio/display-worker.mjs). Send the same command order and exact block boundaries through a [message channel](https://developer.mozilla.org/en-US/docs/Web/API/MessageChannel). The worklet never waits for the worker. A failed or lagging worker returns the display to local processing. Playback with action noise already enabled stays local. Raising it during a remote visualization wakes the local mechanism from held keys without replaying attacks. The signed field keeps its own history until stop.
- Keep timing on the output clock. The device may report transient zero timestamps at startup. [Output timestamps](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/getOutputTimestamp) and the monotonic cursor need checking on a high-latency route after any clock change.

## Rendering and memory

- The Soundboard background belongs to the full host. Limit the content width separately. Verify both sides of the content boundary above 1560 CSS pixels. Follow notes transfers a reusable pixel array to a worker and presents each new map with its label. Manual changes are synchronous. Test mode stepping, the 88 bridge positions, blocked workers, high-density screens and a phone width.
- Request 3D geometry only for a view that needs it. The case and fixed mechanism use [transferable buffers](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Transferable_objects). The central action stays local. Check the fallback by blocking workers and repeat the first navigation to the piano.
- Pack the original material and light indices in the same vertex record used for picking. The two-row float lookup texture restores the original paint and lighting in the vertex shader. Run `node tests/finishes.mjs` to check every palette entry against the expanded construction data.
- For a fixed camera and two spatial samples, retain unchanged pixels in the existing sample texture. Mark conservative 8 × 8 pixel tiles, including the previous and current hammer silhouettes. The crop includes every changed tile since the last complete result. Camera, projection, lid, lighting, pedal and context changes invalidate reuse. Test motion and rest with identical camera matrices and sample positions. Follow [WebGL guidance](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices) on avoiding blocking queries.
- Live field projection packs only grid points inside the board. Optional WebGPU compute runs in a worker and checks its first nonzero result against SIMD. A slow readback, device loss or rejected result falls back to SIMD. Signed replay stays on the exact path. Measure elapsed transfer and readback time alongside dispatch. [WebGPU timing](https://webgpufundamentals.org/webgpu/lessons/webgpu-timing.html)
- A [hidden page](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API) keeps playing music and advancing the program. Discard stale display packets and release large render targets after five seconds. Only [suspend the audio clock](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/suspend) after the final decay, while paused and with no MIDI input attached. Check in a browser with genuine tab visibility changes. Confirm that a return repaints the current note and the last slow replay still works.
- The portable build indexes inert binary resources and decodes on demand. Keep its network-free tests and the hosted tests together. Run `npm test`, `npm run test:browser` and `npm run test:portable` after changing the transport or packaging. For solver changes rebuild with `npm run build:wasm`, run `npm run test:physics`, and reproduce the [Lune fit](lune/README.md).
