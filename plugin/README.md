# Open Grand native instruments

[macOS](#macos) · [Windows x64](#windows-x64) · [Linux x86-64](#linux-x86-64)

## macOS

[Download the Mac package](https://github.com/o-zhu/open_grand/releases/latest/download/Open-Grand-macOS-arm64.zip) · [Release notes and checksums](https://github.com/o-zhu/open_grand/releases/latest)

The Audio Unit (AUv2), VST3 instrument and standalone app all run the same Lune Physical stereo piano offline. The compact editor has a playable keyboard, six presets and a still image of the assembled instrument. Version 0.2.0 targets Apple silicon and macOS 12 or later.

### Install

1. Quit your audio host and expand the ZIP. Check the signing and compatibility notes in the release.
2. In Finder, choose **Go → Go to Folder**. Copy the formats you use to the folders below. Create a missing folder if necessary. Back up any earlier build outside the scan folders and keep only one installed copy per format.
3. Reopen the host and rescan if needed. Use a stereo software instrument track or open the standalone app.

| Copy | Destination |
| --- | --- |
| Open Grand.component | `~/Library/Audio/Plug-Ins/Components/` |
| Open Grand.vst3 | `~/Library/Audio/Plug-Ins/VST3/` |
| Open Grand.app | `/Applications/` |

To uninstall, close the host, remove the bundles you copied and rescan. Use a native Apple silicon host.

### Play

- In Logic Pro, create a software instrument track. In the instrument slot choose AU Instruments → Open Grand → Open Grand → Stereo. If Logic was already open during installation, reopen it and rescan Open Grand in Plug-in Manager if necessary.
- In a VST3 host, load Open Grand on an instrument track. Both formats live in the usual user plug-in folders under ~/Library/Audio/Plug-Ins.
- Drag Afterlight.mid onto the instrument track. Its original tempo is 90 BPM in 6/8. The clip includes damper changes. For manual playing, click low on a white key for a louder strike, or use the DAW's musical typing feature.
- In the standalone app click a piano key to focus the keyboard. A W S E D F T G Y H U J K spans C4 to C5. Use the app's audio settings to choose your output. Keep the DAW in charge of keyboard shortcuts when using a plugin.
- Try 48 kHz at 64 samples first, then 32 on a light session. Increase the buffer if you hear clicks. The instrument schedules MIDI at the supplied sample offset and requests zero samples of host delay compensation. The host, controller, OS, device and acoustic attack still affect perceived latency.

### Sound

Concert Grand uses the full room. Close Studio removes the room and narrows the stereo image. Felt & Wood softens the strike. Recital Hall has less reflected sound than Concert Grand. Bright Pop favors harder hammer layers. Wide Nocturne emphasizes width and lingering release. These are voicings of one physical piano.

Presets leave your Touch selection alone. Balanced and Gentle reduce middle velocities by up to 9 and 18 respectively. Linear preserves MIDI velocities with continuous level compensation. Original uses the score's original layer gains. Tone changes the next hammer strike. Room follows the original concert mix and bypasses room processing at zero. Width folds to mono at zero. Pedal sets a minimum damper depth, so a value at or above 50% holds damped notes even after CC64 comes up. Use 0% for full pedal control. CC66 captures held keys and CC67 softens strikes. Output adjusts level before the linked stereo peak guard. Double-click a dial to reset it or edit its value directly.

The 112 synthesis voices and pedals share one piano across MIDI channels. Same-pitch notes on different channels share a damper. There is no MPE, pitch bend, separate mechanism noise, sample streaming, animation or sequencer. Use All notes off to clear the piano and room immediately.

### Build and verify

Use Apple Command Line Tools, CMake 3.22 or later, Python 3 and Git. From the repository root, run the following commands. CMake fetches JUCE 8.0.10. If you have the release’s complete native source archive, append `-DJUCE_DIR="$PWD/JUCE"` to the first command to use its local copy.

```sh
cmake -S plugin -B plugin/build -DCMAKE_BUILD_TYPE=Release -DCMAKE_OSX_ARCHITECTURES=arm64 -DCMAKE_OSX_DEPLOYMENT_TARGET=12.0
cmake --build plugin/build --parallel 6
cmake --build plugin/build --target GrandCheck GrandParity --parallel 4
ctest --test-dir plugin/build -V
```

For local testing, ad hoc sign the new bundles. Both hosts below load the exact build products without installation and render to memory or files. The Python checks use [uv](https://docs.astral.sh/uv/).

```sh
art="$PWD/plugin/build/Grand_artefacts/Release"
for item in "$art/AU/Open Grand.component" "$art/VST3/Open Grand.vst3" "$art/Standalone/Open Grand.app"
do
  codesign --force --sign - "$item"
done
plugin/verify.sh plugin/build/verify "$art/AU/Open Grand.component"
uv run --with pedalboard,numpy,mido plugin/test_vst.py "$art/VST3/Open Grand.vst3"
uv run --with pedalboard,numpy,mido plugin/audition.py plugin/build/previews "$art/VST3/Open Grand.vst3"
```

GrandCheck captures the editor and checks state recall, instance isolation, note offsets and reset. GrandParity compares the adapter to the C implementation after aligning strike timing. The Audio Unit host measures offline block processing with synthetic MIDI and writes a stereo 24-bit WAV. The VST3 host renders the supplied Afterlight MIDI clip with each preset and a common 6× listening gain. To validate an installed AU separately, run `auval -v aumu Ogpn OZhu` after registration.

## Windows x64

[Download Windows builds and matching source](https://github.com/o-zhu/open_grand/releases/tag/v0.2.0-windows-x64) · [Install in English](Windows.md#english) · [Installation en français](Windows.md#français)

Choose **Compatibility** when unsure about AVX2 support. Both editions use the same plug-in ID. Keep one copy installed. For build instructions, see BUILD-Windows.md in the matching Windows source ZIP.

For the Unicode path fix in `GrandParity` and `GrandBench`, build from the current repository. The original Windows release source ZIP matches the shipped binaries and predates this change. From a Visual Studio 2022 x64 environment with CMake, Python 3 and Git, run

```powershell
cmake -S plugin -B build -G "Visual Studio 17 2022" -A x64 -DOPEN_GRAND_AVX2=OFF
cmake --build build --config Release --target GrandParity GrandBench GrandCheck
ctest --test-dir build -C Release -V
```

`SolverParityUnicodePath` checks a model path containing spaces, Korean and Thai characters. The VST3 and standalone load the model from embedded data.

## Linux x86-64

[Download the VST3, standalone and matching source](https://github.com/o-zhu/open_grand/releases/tag/v0.2.0-linux-x64)

The prebuilt package targets 64-bit Intel and AMD systems with X11 or XWayland, ALSA, glibc 2.38 or later and libstdc++ providing GLIBCXX_3.4.32. It was built and tested on Ubuntu 24.04. On older distributions, try the source build below.

1. Extract the binary archive into a new folder. For standalone use, open a terminal in `Open-Grand-Linux-x64` and run `"./Open Grand"`.
2. For DAW use, quit your host and back up any earlier version outside the plug-in scan paths. Copy the entire **Open Grand.vst3** directory to `~/.vst3/`, creating it if needed. Reopen your host, rescan and load Open Grand on a stereo instrument track.
3. To uninstall, close the host, remove the bundle you copied and rescan. You can remove the extracted app folder separately.

On Windows and Linux, new sessions start in **Balanced** (64 voices). Use **Full** (112 voices) for the original concert room and **Eco** (32 voices) for lighter CPU use. Sessions saved before the CPU selector was added load in Full.

### Linux source build

The native sources also build on Ubuntu 26.04 with GCC 15 and JUCE 8.0.10.

Install CMake 3.22 or later, Ninja, a C++20 compiler, Python 3, and the JUCE
Linux development packages (Ubuntu/Debian names):

```sh
sudo apt install cmake ninja-build g++ python3 git pkg-config \
  libasound2-dev libgl1-mesa-dev \
  libx11-dev libxext-dev libxrandr-dev libxinerama-dev \
  libxcursor-dev libxcomposite-dev libxrender-dev \
  libfreetype-dev libfontconfig-dev
```

From the repository root, configure and build:

```sh
cmake -S plugin -B plugin/build -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build plugin/build --parallel 6
```

Append `-DJUCE_DIR="$PWD/JUCE"` to the configure command to use a local JUCE
8.0.10 checkout instead of fetching it. The build writes:

- `plugin/build/Grand_artefacts/Release/Standalone/Open Grand`
- `plugin/build/Grand_artefacts/Release/VST3/Open Grand.vst3`

Run the checks and solver parity test:

```sh
cmake --build plugin/build --target GrandCheck GrandParity --parallel 4
ctest --test-dir plugin/build -V
```

On Linux the standalone uses ALSA. Its stock JUCE shell starts with the
default playback device and does not auto-enable MIDI inputs, so open
**Options → Audio/MIDI Settings...** to choose the output device and tick
your controller's input. For low latency, choose the interface's hardware
ALSA device rather than the PipeWire/PulseAudio default and use a 64- or
128-frame buffer. `GrandCheck` and `GrandParity` both pass on Linux.

## Engine

The [adapter](adapt.py) expands the [shared C solver](../src/audio/lune/piano.c) into a per-instance C++ type in the build tree. MIDI arrives at a host sample offset, so the plug-in omits modeled pre-strike travel. The full-rate engine shares precomputed rotations, updates one damper per key event, batches independent string and room modes and evaluates four reflection samples together. Preserve the bundle ID, AU codes and parameter IDs for saved sessions.

## Licensing

Open Grand’s own code has the [MIT license](../LICENSE). The Mac, Windows and Linux binaries combine this code with JUCE 8.0.10 under the [GNU Affero GPL v3](licenses/agpl-3.0.txt). The bundled VST3 SDK uses its [GPL v3 option](licenses/gpl-3.0.txt). The [Mac native source archive](https://github.com/o-zhu/open_grand/releases/download/v1.1.0/Open-Grand-native-source.tar.gz) includes the matching JUCE tree, engine, assets, build scripts and notices. See the [Mac notices](NOTICES.md) and [project credits](../NOTICE.txt). The Windows and Linux releases above each include their own corresponding source and notices.
