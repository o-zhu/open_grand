# Checking the mechanical study

This page covers the mechanical study in **Inside the sound**.
See [Lune Physical](engines.md) for the playable instrument and
[the all-key report](lune/) for its calibration measurements.

Run `npm run test:physics` for the numerical suite. Two tests separate
motion inside the solver from the pressure heard at the virtual microphone
pair. Both repeat the same checks at 44.1, 48 and 96 kHz.

The values below come from the mechanical model at 48 kHz. The stereo
regression checks use a 0.1 dB tolerance around those numerical reference
values. That tolerance checks reproducibility across sample rates.
An acoustic accuracy claim would require independent measurements.

## How much does the felt damp the board?

[The felt-load test](../tests/felt-load.mjs) strikes each key at MIDI
velocity 72, releases it after 90 ms and measures the tail from 340 to
440 ms. Each entry gives the energy ratio in dB with the load from resting
dampers enabled versus disabled. Negative numbers mean less energy under
load. Both renders have the sustain pedal up and room reflections off.

| MIDI key | Stereo output | Stereo without added flexural pressure | 176 board modes |
| ---: | ---: | ---: | ---: |
| 23 | −18.19 | −18.19 | −20.06 |
| 36 | −12.22 | −12.22 | −20.48 |
| 56 | −7.09 | −11.70 | −12.27 |
| 68 | −0.87 | −11.87 | −13.29 |

The extra [pressure contribution](../src/audio/attack.h) uses
`close.treble.plate`. It reaches the microphones independently of the
load on the 176 board modes. At key 68 it masks much of the change in
the stereo tail. The control removes just that contribution. The last
column sums squared modal coordinates at the end of each audio block,
weighted by the block's overlap with the tail window.

The control and modal results must both fall by more than 4 dB on every
key tested. Changing the pressure path must leave the integrated modal
result identical and the signed stereo difference between load conditions
unchanged to within 0.01% relative RMS. With the sustain pedal fully
down, enabling the load must leave every output sample unchanged.

## Does a strong strike produce a second peak?

[The forte test](../tests/forte.mjs) isolates the speaking strings and
tracks the seventh partial using an 18 ms Hann window. It compares the
largest power at 100–330 ms with the largest at 9–71 ms. For F♯5
(MIDI 78, velocity 109) the late peak was **−2.17 dB** with the forte
adjustments disabled and **−15.71 dB** with the shipped adjustments.

The [pressure envelope](../src/audio/voicing.mjs) in
`close.forte.carry` changes the contribution of each partial as a
note develops. Holding these weights at their attack values gave
**−17.04 dB**, with the same vertical wire energy at 400 ms.
The test requires the fixed-weight result to stay below −16 dB
and the shipped result to improve by more than 12 dB over the
unadjusted case on this note. It also tests MIDI 75, 76 and 79.
