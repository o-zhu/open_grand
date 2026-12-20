# Lune Physical fit

[One-page PDF](Lune-Physical-fit.pdf) · [PNG](Lune-Physical-fit.png) · [Strike measurements](keys.csv) · [Pedal panel](pedals.csv) · [All gestures](gestures.csv)

**The largest absolute release error was 0.116 dB across 24,648 measured windows.** The test compares the dry stereo output of Lune Physical with the archived desktop Lune II Live player at 48 kHz. The same 88 keys appear in each heatmap. The five rows show MIDI velocities 18, 44, 68, 91 and 115.

## What the numbers measure

- **Attack and held key.** At each velocity we strike each key once and let it ring. We reconstruct Live’s dry gain and 24-to-48 kHz linear interpolation from Chrome’s decoded layers. Lune Physical uses its original score response with the room off. Each signed error is 20 log₁₀ of model RMS divided by Live RMS. The columns cover 0–35 ms (`attack_db`), 35–300 ms (`body_db`), 300–1,000 ms (`late_db`) and the full note (`level_db`). The panels plot absolute attack and held errors.
- **Spectrum.** The cosine similarity compares Hann-windowed magnitude spectra for the first 400 ms. Each bin combines both channels by their Euclidean norm. Other fields give the number of modes, the model peak, the residual level relative to Live and the change in time to reach 10% of the first 200 ms of energy.
- **Pedal release.** On a fresh strike with full sustain, the key rises at 300 ms and the pedal returns to 10% at the specified lift time. We measure the level in the preceding 80 ms (`pre_*_dbfs`). Each engine’s post-lift level is relative to its own pre-lift level. Suffixes 0, 1 and 2 cover 0–40, 40–120 and 120–300 ms after lift. Each `delta` is model minus Live. Every window is retained, with no dB floor. The heatmap shows absolute `delta2` at a 650 ms lift. Statistics above it cover the 355 damped strikes on MIDI 21–91. The 85 strikes on MIDI 92–108 measure natural decay because those keys have no dampers.

Colors begin at their labeled thresholds. The darkest rust bin starts at 0.00012 dB. Percentiles use linear interpolation. The small numbers on the heatmaps describe the fit of integrated levels at calibration points. Equal levels can coexist with differences in waveform, partials, phase or perceived tone. The tests do not measure the concert room or establish an audibility threshold.

## Wider timing check

The [gesture schedule](gestures.mjs) has 8,216 unique combinations of key, velocity and pedal-lift time. Each contributes three level comparisons. The grid includes the 440 cases in the pedal panel. Results below include the open treble.

| Set | Gestures | Windows | Median absolute error | 95th percentile | Maximum |
| --- | ---: | ---: | ---: | ---: | ---: |
| Four lift times | 4,576 | 13,728 | 0.007 dB | 0.040 dB | 0.114 dB |
| Soft upper keys | 1,000 | 3,000 | 0.010 dB | 0.036 dB | 0.087 dB |
| Reserved timings | 2,640 | 7,920 | 0.011 dB | 0.042 dB | 0.116 dB |
| **All** | **8,216** | **24,648** | **0.009 dB** | **0.040 dB** | **0.116 dB** |

The grid uses 420, 650, 880 and 1,250 ms lifts at the five calibration velocities and on both sides of each layer boundary. The soft trials cover ten damped keys at velocities 18 and 31 every 5 ms from 500 to 750 ms, excluding the 650 ms cases already counted. These two sets informed development.

We set aside a schedule of three additional lift times per key and velocity and scored it after freezing the model. A fixed seed selects one time in each of three ranges from 383 to 1,282 ms, excluding multiples of 5 ms. It uses the five calibrated velocities plus 25, 40, 63, 87 and 109. The gestures are new, but the same five source layers underlie both the fit and this check. This tests how well the decay carries over to new gestures on the same piano.

## How the model changed

We estimated additional damped resonances from the residual sound, then fitted the stereo projections to the waveform and the energy in overlapping intervals along the free decay. The solver’s response to damper contact was measured during the fit. A soft strike now reaches rest smoothly according to its own peak. The passive string bed can keep ringing after the damped strings settle. The [runtime](../../src/audio/lune/piano.c) receives physical parameters only. It needs no reference audio, stored level curves over time or knowledge of the next pedal event. See [how the solver works](../engines.md).

## Reproduce from the repository root

Run `npm ci` for the fonts and Playwright. To redraw the figure from the committed CSVs, install Poppler’s `pdftoppm` and run the following in a Python environment. Both files go to `outputs/lune/`.

```sh
python -m pip install numpy reportlab fonttools pypdf
python docs/lune/render.py
```

Verification uses Git, tar, desktop Chrome and about 1.5 GB of temporary space. The reference is [archive/pre-lune-physical at 711e158](https://github.com/o-zhu/open_grand/commit/711e15805afb76b09303a3f09a161b1eca183c76). If the commit is missing from a shallow clone, first run `git fetch origin archive/pre-lune-physical`.

```sh
python -m pip install numpy scipy
python docs/lune/verify.py --extended
```

Omit `--extended` for just the two 440-row tables. The verifier exports Live into temporary storage, runs [the sweep](sweep.mjs) with local routes and compares every column with the committed data. No sound is played. Numerical libraries and decoders may differ. Absolute tolerances are 10⁻⁶ for spectrum and peak and 10⁻⁵ elsewhere. The [regression test](../../tests/lune-decay.mjs) also checks the public solver at 44.1, 48 and 96 kHz against the 48 kHz reference levels without loading the archive.

The table records the original fit run. The [optimized renderer](../performance.md)
keeps the same fitted bank and changes the order in which independent groups
are evaluated. Its WebAssembly SHA-256 is
`0720fbf7c12c9c96bdb63ad58d70a6134160969a23fbe576273379fec40a4ffd`.

| Original verified input | SHA-256 |
|---|---|
| `src/audio/lune.wasm` | `daaf076800b72574dd590b1090846b9bff11e7714286797ab8ee66d354684980` |
| `src/audio/lune.bin` | `522124f032259279bbadd5545e322c77d7acbfbd4ba12592313e212f4cacefa6` |

Lune II Live edited and revoiced recordings from [The bitKlavier Grand](https://bitklavier.com/the-bitklavier-grand/) by Matt Wang, Andrés Villalta and Dan Trueman at Princeton ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). See the [credits and changes](../../NOTICE.txt).
