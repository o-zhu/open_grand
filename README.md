# Open Grand

[![Open Grand. Take it apart while it plays. The action, plate and soundboard float above a black concert grand.](src/open-grand.jpg)](https://open-grand.zhuou557737.chatgpt.site/)

**[Play the piano](https://open-grand.zhuou557737.chatgpt.site/)** · [Take it apart](https://open-grand.zhuou557737.chatgpt.site/?camera=exploded&piece=debussy&t=141) · [Watch Bach move the soundboard](https://open-grand.zhuou557737.chatgpt.site/?piece=bach&t=151&vibrations=1) · [Listen to a single note in layers](https://open-grand.zhuou557737.chatgpt.site/methods.html)

Open Grand is a playable concert grand for the browser. Follow one note from a fingertip to a felt hammer, through a bank of 243 strings and across a ribbed spruce soundboard. The mechanism keeps playing as you pull it apart.

## Try this first

1. Open [*Clair de lune* at 2:21](https://open-grand.zhuou557737.chatgpt.site/?piece=debussy&t=141&camera=exploded). Press **Play** and drag to orbit. Find the moving hammer heads below the plate.
2. Switch on **Live soundboard**. The gold areas show where the spruce moves most. Use **Slow replay** to watch a few milliseconds of vibration at 1/160 speed.
3. Choose **Action**, switch to **Force** and ease off until the hammer falls short of the string. Try again with just a little more force.

Click the title to choose Debussy, Bach, Chopin, Mendelssohn or *Vesper Bells*, an original miniature. Drop in a standard MIDI file, MusicXML or compressed MXL. Your files are processed in the browser. **Sound** also has live MIDI input and stereo WAV export.

| Control | What it does |
| --- | --- |
| Drag · scroll or pinch · right-drag | Orbit · zoom · pan |
| **Grand view** | Look under the case, along the hammer line or down onto the plate |
| **A W S E D F T G Y H U J K** | Play a chromatic octave |
| **Z** / **X** · **Shift** · **Space** | Change octave · hold sustain · play or pause |
| **Score** | Follow the performance or click to seek |

[![The concert grand playing beside a live map of its vibrating soundboard](docs/images/live.jpg)](https://open-grand.zhuou557737.chatgpt.site/?piece=bach&t=151&vibrations=1)

## Two ways to listen

**Lune II** is the default concert sound. The five featured performances use prepared stereo renders made with revoiced [bitKlavier Grand](https://bitklavier.com/the-bitklavier-grand/) samples from Princeton. Imported music and live keys use a velocity-layered sample bank. The soundboard simulation follows the same performance in parallel.

**[Physical model](https://open-grand.zhuou557737.chatgpt.site/?engine=physical&vibrations=1)** computes the hammer strike, strings, sympathetic vibration, bridge loading and soundboard motion in WebAssembly. The live map reads 176 coordinates from the solver that produces the audio. In **Sound**, switch engines during a passage to compare them. Choose **Dry piano** to hear the instrument without the room.

The [performance studies](docs/music.md) estimate timing, dynamics and pedaling from listening references. All music you hear comes from Open Grand. The reference videos and concert recordings are excluded. The [methods page](https://open-grand.zhuou557737.chatgpt.site/methods.html) separates measured results, fitted parameters and modeling assumptions.

## Run locally

Use Node.js 22.22 or later with npm. The repository includes the geometry, WebAssembly and audio. Allow about 370 MiB for the checkout, plus dependencies and build output. Regular Git handles every file.

```sh
git clone https://github.com/o-zhu/open_grand.git
cd open_grand
npm ci
npm run dev
```

Open [127.0.0.1:4859](http://127.0.0.1:4859/). Use a recent desktop browser with WebGL 2, Web Audio and WebAssembly SIMD. Web MIDI depends on browser support and permission.

| Command | Result |
| --- | --- |
| `npm run build` | Static site in `dist/`, ready to host over HTTPS |
| `npm start` | Serve an existing build on loopback |
| `npm run portable` | One self-contained `outputs/Open Grand.html`, about 486 MiB |
| `npm run midi` | Five reconstructed MIDI files, notices and checksums in `outputs/MIDI/` |
| `npm test` | Core mechanics, geometry, playback and solver checks |

The offline file can take a while to open. For development, the local server loads assets on demand. See [building and testing](CONTRIBUTING.md) for browser tests, optional tools and smaller deployments.

## Inside the instrument

| Start here | What you can change or investigate |
| --- | --- |
| [3D instrument](docs/instrument.md) | Case, plate, scale, action assembly, lighting and geometry checks |
| [Action](docs/action.md) | Touch, escapement, repetition, damping and the force experiment |
| [Acoustics](docs/acoustics.md) · [Soundboard](docs/board.md) | Contact, vibrating wires, coupled modes, radiation and validation limits |
| [Engines](docs/engines.md) · [Music](docs/music.md) | MIDI, samples, score following, seeking, room and export |
| [Validation](docs/validation.md) · [Calibration data](docs/calibration.json) | Numerical checks and the comparison with recorded notes and chords |
| [Making the launch film](docs/film.md) | Render the same moving instrument from the score clock |

## Credits and license

Open Grand grew out of three days of work across several chats. GPT-6.3 Astra in Persistent mode built most of the instrument. Human direction, visual review and repeated listening comparisons shaped the geometry, tone and performances.

The original project code and documentation are released under the [MIT License](LICENSE). Keep the [third-party notices](NOTICE.txt) and [score credits](assets/score/NOTICE.txt) with redistributions. Piano recordings and room responses, including their adaptations here, carry [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) attribution requirements. Editions, fonts and software have their own terms. See the [asset guide](docs/credits.md).
