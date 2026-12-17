# Music and performance studies

Click the title to choose a piece. Hover over a study or focus its title
with the keyboard to find the reference performance. In **Score**, click
a note or the piano roll to seek.

| Piece | Reference performance | Score in the player |
| --- | --- | --- |
| Debussy · *Clair de lune*, Suite bergamasque, III | [Maria João Pires at Jardin Musical](https://www.youtube.com/watch?v=Ch2mrPm1JnM) | [MusicXML](../assets/score/debussy-clair-de-lune.mxl) |
| Chopin · Prelude in E minor, Op. 28 No. 4 | [Seong-Jin Cho](https://www.youtube.com/watch?v=R-ESEyc9-pI) | [MusicXML](../assets/score/chopin-prelude-op28-4.mxl) |
| Chopin · Sonata No. 2 in B-flat minor, Op. 35, all four movements | [Krystian Zimerman](https://www.youtube.com/watch?v=8G0g5TbkyE0) | [MIDI piano roll](../assets/score/zimerman-op35.mid) |
| Bach · Prelude and Fugue in C minor, BWV 847 | [Víkingur Ólafsson at Harpa, Reykjavík](https://www.youtube.com/watch?v=CGVL5j6BEKs) | [MusicXML](../assets/score/bach-bwv847.musicxml) |
| Mendelssohn · Song Without Words in F-sharp minor, Op. 67 No. 2 | [Yuja Wang at the Wiener Konzerthaus](https://www.youtube.com/watch?v=mGaruN5VZPA) | [MusicXML](../assets/score/mendelssohn-op67-2.musicxml) |
| *Vesper Bells* · Étude in D-flat major | Original 16-bar miniature for this piano | [MusicXML](../assets/score/vesper-bells.musicxml) |

The five studies estimate note timing, touch and pedaling in MIDI. The
release excludes the reference audio. Listen around 57 seconds
into *Clair de lune*. Seven notes of a G-flat chord unfold over about 169 ms.
The Moonlight example in **Inside the sound** brings them together so you
can compare the hammer attacks. For the sonata, selected attacks, dynamics
and pedal changes were re-estimated for Lune II. The original unprocessed
peak levels are unknown.

Run `npm run midi` to write the five performance studies, their checksums,
durations and notices to `outputs/MIDI/`. Each file preserves the exact
events used for playback. The original miniature is stored in MusicXML.

## What you hear

**Sound → Reset sound** selects Lune II · Live. It plays every score from
the same reusable piano sample bank. Once the bank and selected score
are loaded, the browser can play that piece without fetching any more
music. Selecting another piece can still require a score download.

**Sound → Sound engine → Lune II · Studio** selects the optional prepared
renders. Each uses
the reconstructed MIDI and edited piano samples. The [build](../tools/build.mjs)
checks the MIDI against the [render manifest](../src/audio/concerts.json).
The [player](../src/audio/lune-concert.mjs) decodes 24-bit, 48 kHz stereo
FLAC in 24-second sections and schedules them on a common clock.

Stay at 100% tempo, neutral voicing, Concert hall, 38–100% reflections
and 10% sustain depth. Leave continuous MIDI pedal off and release the
manual pedals. At 38% reflections and 0% sustain depth, *Clair de lune*
and the E minor prelude also have alternate renders.

Outside those conditions, Lune II uses its [interactive sampler](../src/audio/lune-sampler.mjs).
It also plays imported music, live keys and *Vesper Bells*. Each key has
five touch layers, or three on screens up to 760 pixels wide. See [Hearing the model](engines.md) for physical
synthesis and export.

## Bring your own music

Drag a file onto the piano or choose **Import MIDI**. Files stay local.
The [reader](../src/score/score.mjs) accepts MusicXML, compressed MXL and
standard MIDI formats 0 and 1. The limits are 16 MiB and four hours.
MXL archives may contain up to 512 entries and 16 MiB of expanded XML.
Use pitches A0–C8 and avoid MIDI channel 10, which the reader skips.

To include a piece in your own build, use a file you can redistribute.

1. Place `study.mid` or `study.musicxml` in [assets/score](../assets/score/)
   and record its credits in the [score notices](../assets/score/NOTICE.txt).
2. Add a unique entry to [repertoire](../src/score/score.mjs). For example,
   use `{id:'study', title:'Study', composer:'Your name', catalogue:'Op. 1', file:'study.mid'}`.
   Omit `performanceID` to use ordinary score playback.
3. Run `npm ci` and `npm run dev`. Open `/?piece=study` on the local server.
   Check the first and last notes, seeking and pedal changes. For a seventh
   piece, update the count in the [offline packager](../tools/portable.mjs)
   and the [score](../tests/score.mjs), [timing](../tests/chords.mjs) and
   [onset](../tests/onsets.mjs) expectations.

## Credits and scope

The [score notices](../assets/score/NOTICE.txt) identify the CC0 editions,
public-domain scores, the [Chopin first editions](https://github.com/pl-wnifc/humdrum-chopin-first-editions)
from the Fryderyk Chopin Institute and [Kyle Rother’s edition of the Bach fugue](https://hdl.handle.net/11427/13106),
adapted here under CC BY 4.0.
Retain the [recording and room credits](../NOTICE.txt) and change notices
with their derivatives. These cover the edited Princeton piano samples
and adapted Detmold room measurements under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
The release excludes the research inputs and full original offline Lune II
rendering sessions.
