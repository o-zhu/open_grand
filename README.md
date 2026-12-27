# Open Grand

[![Open Grand. Physically simulated concert grand. The action, plate and soundboard float above a black concert grand.](src/open-grand.jpg)](https://open-grand.zhuou557737.chatgpt.site/)

**[Play the piano](https://open-grand.zhuou557737.chatgpt.site/)** · [Explore the mechanism](https://open-grand.zhuou557737.chatgpt.site/?camera=exploded&piece=debussy&t=0) · [Watch Bach move the soundboard](https://open-grand.zhuou557737.chatgpt.site/?piece=bach&t=90&vibrations=1) · [Listen to a single note in layers](https://open-grand.zhuou557737.chatgpt.site/methods.html)

Open Grand is a playable concert grand for the browser. Follow one note from a fingertip to a felt hammer, through a bank of 243 strings and across a ribbed spruce soundboard. The mechanism keeps playing as you pull it apart.

**[Download the offline piano](https://github.com/o-zhu/open_grand/releases/latest/download/Open-Grand.html)** · [AU, VST3 and standalone for Mac](https://github.com/o-zhu/open_grand/releases/latest/download/Open-Grand-macOS-arm64.zip) · [Release notes and checksums](https://github.com/o-zhu/open_grand/releases/latest)

Open the single HTML file in a desktop browser to play all seven scores offline. For an Apple silicon Mac with macOS 12 or later, the [native edition](https://github.com/o-zhu/open_grand/tree/main/plugin) brings the same full-rate Lune Physical engine to your audio host. Check the installation notes for the current build.

**[Windows x64 · VST3 and standalone](https://github.com/o-zhu/open_grand/releases/tag/v0.2.0-windows-x64)**

Choose **AVX2** if your processor supports it or **Compatibility** if you're unsure. Both packages include the plug-in, standalone app and an example MIDI performance. [Installation in English and French](plugin/Windows.md).

**[Linux x86-64 · VST3 and standalone](https://github.com/o-zhu/open_grand/releases/tag/v0.2.0-linux-x64)**

Built on Ubuntu 24.04. [Check system requirements and installation](plugin/README.md#linux-x86-64) before downloading.

## Try this first

1. Open [the opening of *Clair de lune*](https://open-grand.zhuou557737.chatgpt.site/?piece=debussy&t=0&camera=exploded). Press **Play** and drag to orbit. Find the moving hammer heads below the plate.
2. Switch on **Live soundboard**. The gold areas show where the spruce moves most. Use **Slow replay** to watch a few milliseconds of vibration at 1/160 speed.
3. Start [Bach’s C minor fugue](https://open-grand.zhuou557737.chatgpt.site/?piece=bach&t=82.82&vibrations=1) and listen for the second voice. Follow it from the keys into the soundboard.

Click the title to choose a performance. [The Nutcracker Suite](https://open-grand.zhuou557737.chatgpt.site/?piece=nutcracker) follows Yeol Eum Son through three dances in Mikhail Pletnev’s arrangement. [Listen at 3:35](https://open-grand.zhuou557737.chatgpt.site/?piece=nutcracker&t=215&view=score) for the long melody over the rippling accompaniment.

Riyandi Kusuma’s piano arrangement of [Die With A Smile](https://open-grand.zhuou557737.chatgpt.site/?piece=smile) follows the suite, just before *Vesper Bells*.

Press **Play** to continue in order. The piano rings for three seconds after the last release before the next piece begins. **Next** skips ahead immediately. **Loop** repeats the current piece. *Vesper Bells*, an original miniature, always closes the program.

**Import MIDI** accepts standard MIDI, MusicXML and compressed MXL. You can also drop a file onto the piano. **Export FLAC** saves one complete performance at 24-bit, 48 kHz stereo. Files are processed locally. **Sound** also has live MIDI input and stereo WAV export.

With a MIDI keyboard connected, **Sound → MIDI touch**
offers **Balanced** (default), **Gentle** for a lighter response, **Linear**
for the incoming velocities and **Original · bypass** for the same touch response
as the score. This setting affects only notes played on that controller.

| Control | What it does |
| --- | --- |
| Drag · scroll or pinch · right-drag | Orbit · zoom · pan |
| **Grand view** | Look under the case, along the hammer line or down onto the plate |
| **A W S E D F T G Y H U J K** | Play a chromatic octave |
| **Z** / **X** · **Shift** · **Space** | Change octave · hold sustain · play or pause |
| **Score** | Follow the performance or click to seek |

[![Open Grand plays Bach beside a soundboard map with distinct gold lobes on blue](docs/images/fugue.jpg)](https://open-grand.zhuou557737.chatgpt.site/?piece=bach&t=90&vibrations=1)

*From the [launch film](docs/film.md). Short exposures reveal the [patterns that form during an attack](docs/board.md#one-attack-at-a-time).*

## Lune Physical

Every score, live key and export uses **Lune Physical**. Each hammer strike excites a set of damped vibrations. The strings exchange energy through a shared bridge, the dampers change the decay, and a simulated hall carries the sound to the listener. This runs in real time in the browser without piano samples, a recorded room response or streamed performances. Choose **Dry piano** in Sound to hear the instrument alone.

We fitted the model to the previous desktop Lune II Live sound. At the 440 calibration points, the largest absolute level errors were **0.000030 dB at attack**, **0.000075 dB with the key held** and **0.000156 dB after pedal lift** on the 71 damped keys. The highest 17 keys ring freely. Across a wider test of 8,216 gestures, all 24,648 release measurements were below 0.25 dB. **The largest was 0.116 dB.** These figures compare dry RMS levels over defined time windows. They do not establish perceptual equivalence.

[![Attack, held key and pedal release errors across the keyboard](docs/lune/Lune-Physical-fit.png)](docs/lune/Lune-Physical-fit.pdf)

[One-page PDF](docs/lune/Lune-Physical-fit.pdf) · [Measurements and reproduction](docs/lune/) · [How the solver works](docs/engines.md) · [Archived engines](https://github.com/o-zhu/open_grand/tree/archive/pre-lune-physical)

The [performance studies](docs/music.md) estimate timing, dynamics and pedaling from listening references. Lune Physical generates the sound from those events.

[Inside the sound](https://open-grand.zhuou557737.chatgpt.site/methods.html) lets you hear five parts of a strike in the separate [mechanical model](docs/acoustics.md) that drives the action and soundboard displays. **Full piano** combines those five parts. The study’s **Concert hall** uses a measured room response. The main piano calculates its own reflections in real time.

## Run locally

Use Node.js 22.22 or later with npm. The repository includes geometry, WebAssembly and fitted parameters. A shallow clone skips the retired audio assets in Git history.

```sh
git clone --depth 1 https://github.com/o-zhu/open_grand.git
cd open_grand
npm ci
npm run dev
```

Open [127.0.0.1:4859](http://127.0.0.1:4859/). Use a recent desktop browser with WebGL 2, Web Audio and WebAssembly SIMD. Web MIDI depends on browser support and permission.

| Command | Result |
| --- | --- |
| `npm run build` | Static site in `dist/`, ready to host over HTTPS |
| `npm start` | Serve an existing build on loopback |
| `npm run portable` | One self-contained `outputs/Open Grand.html`, about 20 MiB |
| `npm run midi` | Seven reconstructed MIDI files, notices and checksums in `outputs/MIDI/` |
| `npm test` | Core mechanics, geometry, playback and solver checks |
| `npm run benchmark` | [Silent Chrome playback timings](docs/performance.md), with optional extra tabs |

The offline file built from source includes all eight scores and runs without a server. See [building and testing](CONTRIBUTING.md) for browser tests, optional tools and smaller deployments.

## Inside the instrument

| Start here | What you can change or investigate |
| --- | --- |
| [3D instrument](docs/instrument.md) | Case, plate, scale, action assembly, lighting and geometry checks |
| [Action](docs/action.md) | Touch, escapement, repetition, damping and the force experiment |
| [Acoustics](docs/acoustics.md) · [Soundboard](docs/board.md) | Contact, vibrating wires, coupled modes, radiation and validation limits |
| [Lune Physical](docs/engines.md) · [Music](docs/music.md) | Modal synthesis, MIDI, score following, seeking, room and export |
| [Mechanical study](docs/validation.md) · [Calibration data](docs/calibration.json) | Numerical checks and comparisons with recorded notes and chords |
| [Making the launch film](docs/film.md) | Render the same moving instrument from the score clock |

## Support Open Grand

Open Grand is free to play. If you’ve enjoyed it, you can [leave Oliver Zhu a one-time tip on Ko-fi](https://ko-fi.com/oliverzhu).

## Performance

[Reproduce the silent benchmarks](docs/performance.md). The full-rate piano rendered all seven bundled performances sample for sample against v1.0.0 in the default concert setting. The renderer reuses unchanged pixels while you play. Soundboard fills the full width of the window and can project live motion on supported GPUs.

## Credits and license

Open Grand grew out of three days of work across several chats. GPT-6.3 Astra in Persistent mode built most of the instrument. Human direction, visual review and repeated listening comparisons shaped the geometry, tone and performances.

The original project code and documentation are released under the [MIT License](LICENSE). Keep the [third-party notices](NOTICE.txt) and [score credits](assets/score/NOTICE.txt) with redistributions. The piano and room references used for calibration, including their adaptations here, carry [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) attribution requirements. Editions, fonts and software have their own terms. See the [asset guide](docs/credits.md).

The [Mac](plugin/NOTICES.md), [Windows](https://github.com/o-zhu/open_grand/releases/tag/v0.2.0-windows-x64) and [Linux](https://github.com/o-zhu/open_grand/releases/tag/v0.2.0-linux-x64) binaries combine the MIT-licensed piano with JUCE under the GNU Affero GPL v3. Each native release includes its matching source archive.
