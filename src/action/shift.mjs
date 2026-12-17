// Shift is expressed in millimetres at the keyframe. Factory spacing
// clears the bass-side wire. A short concert stop lands on fresh felt
// between the grooves and leaves all three wires in contact.
export const shiftMm=concert=>concert?1:2.55
// Ease the last few bichords down towards the trichord width. The
// shifted shoulder of A1 passes closest to the next wound string.
export function headScale(midi){
  if(midi>=34)return .89-.03*(midi-34)/74
  const t=Math.max(0,(midi-29)/4)
  return 1.15-.29*(midi-21)/87-.028*t*t*(3-2*t)
}
export const rankWidth=.872
