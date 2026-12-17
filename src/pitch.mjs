const notes=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B']
export const pitch=midi=>notes[midi%12]+(Math.floor(midi/12)-1)
