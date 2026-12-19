# Lune Physical fit

[One-page PDF](Lune-Physical-fit.pdf) · [PNG](Lune-Physical-fit.png) · [Held strikes](keys.csv) · [Pedal trials](pedals.csv)

The target is desktop Lune II Live, the sampler used for calibration. Each panel covers all 88 keys at the five calibration velocities (18, 44, 68, 91, 115). These dry, 48 kHz stereo measurements describe fit at those points. They cannot establish perceptual equivalence or predict performance between velocities.

## Read the figure

- **Attack and held key** use one fresh strike per key and velocity. The reference reconstructs Live’s dry gain and 24-to-48 kHz linear interpolation from Chrome’s decoded layers. The solver uses its original score response with the room off. The signed fields `attack_db` (0–35 ms), `body_db` (35–300 ms), `late_db` (300–1,000 ms) and `level_db` (full note) are 20 log₁₀ of model RMS divided by Live RMS. The chart uses absolute attack and late errors.
- **Spectrum** is the cosine similarity of the first 400 ms of Hann-windowed magnitude spectra. Each bin combines the channels by their Euclidean norm. The other columns give mode count, model peak, residual RMS in dB relative to Live, and the shift in time to 10% of the first 200 ms of energy.
- **Pedal release** uses a separate strike with full sustain. The key rises at 300 ms and both engines return to 10% sustain at 650 ms. Live runs in a fresh Chrome OfflineAudioContext. Each engine’s post-lift level is relative to its own preceding 80 ms (`pre_*_dbfs`). Suffixes 0, 1 and 2 cover 0–40, 40–120 and 120–300 ms after lift. Each `delta` is model minus Live. The chart plots absolute `delta2`. No trial reached the −70 dB ratio floor.
- The release statistics cover MIDI 21–91 (355 damped trials). The 85 undamped controls on MIDI 92–108 show natural decay. Relative errors can be large in very quiet tails. All cells are retained. Colors start at the labeled thresholds, with the last bin covering ≥1 dB. Percentiles use linear interpolation.

## Reproduce from the repository root

Run `npm ci` for the fonts and Playwright. To redraw the figure from the two CSVs, install Poppler’s `pdftoppm` and run the following in a Python environment. Both files go to `outputs/lune/`.

```sh
python -m pip install numpy reportlab fonttools pypdf
python docs/lune/render.py
```

To verify every CSV field, use Git, tar, desktop Chrome and about 1.5 GB of temporary space. The reference is [archive/pre-lune-physical at 711e158](https://github.com/o-zhu/open_grand/commit/711e15805afb76b09303a3f09a161b1eca183c76). If the commit is missing from a shallow clone, first run `git fetch origin archive/pre-lune-physical`.

```sh
python -m pip install numpy scipy
python docs/lune/verify.py
```

The verifier exports the required Live files to a temporary directory, runs [the sweep](sweep.mjs) with local routes and compares the results with both CSVs. It leaves the checkout untouched. No sound is played. Chrome 159.0.8154.108 and Node 22.22.2 reproduced every value exactly. Other decoders or numerical libraries may differ. Absolute tolerances are 10⁻⁶ for spectrum and peak and 10⁻⁵ elsewhere.

| Verified input | SHA-256 |
|---|---|
| `src/audio/lune.wasm` | `e5509127074831a83f4c29d131e747868cb95871de7882914213118cd76d0845` |
| `src/audio/lune.bin` | `fabebb9431bfce018d07ae6ce5451ebdc8082d58df3c01050f1dc0b435a9905a` |

Lune II Live edited and revoiced recordings from [The bitKlavier Grand](https://bitklavier.com/the-bitklavier-grand/) by Matt Wang, Andrés Villalta and Dan Trueman at Princeton ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). See the [credits and changes](../../NOTICE.txt).
