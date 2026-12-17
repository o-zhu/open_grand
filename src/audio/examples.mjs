// Chord voicings from the featured scores. Preserve the relative
// touch as the top note moves through the dynamic range. Each pair is
// [MIDI key, score velocity], in ascending pitch order.
export const chords={
  bells:{name:'D♭ · Bells',piece:'Vesper Bells',time:.08,notes:[[37,47],[44,51],[65,53],[68,55],[73,61]]},
  // The study strikes these seven notes together. The performance rolls
  // them over 169 ms, beginning on G♭3. Keep its pitches and velocities.
  debussy:{name:'G♭ · Moonlight',piece:'Clair de lune',time:56.88640586621094,notes:[[49,36],[54,35],[58,31],[61,40],[66,30],[70,26],[75,60]]}
}
export const names=['String tone','Soundboard','Action','Open strings','Duplex']
export const sampleRate=48000
export const duration=3.5
export const profiles=['Before fitting','Dry piano','Concert hall']
const pitches=['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B']
const flats=['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B']
export const noteName=(m,flat=false)=>(flat?flats:pitches)[m%12]+(Math.floor(m/12)-1)

// Repeat study uses the same moving strings for every strike.
export const studies={
  ab3:{name:'A♭3 · repeats',repeat:56},
  ab4:{name:'A♭4 · repeats',repeat:68},
  bass:{name:'A · bass octave',piece:'Bass octave',notes:[[33,58],[45,64]]},
  major:{name:'C major',piece:'Major triad',notes:[[60,58],[64,55],[67,64]]},
  minor:{name:'A minor',piece:'Minor triad',notes:[[57,58],[60,55],[64,64]]},
  dominant:{name:'G dominant 7th',piece:'Dominant seventh',notes:[[43,60],[53,52],[59,57],[62,64]]},
  ninth:{name:'D♭ major 9th',piece:'Major ninth',notes:[[37,57],[44,49],[60,52],[63,58],[65,64]]},
  bellsHigh:{name:'C · high octave',piece:'Treble octave',notes:[[84,57],[96,64]]}
}
