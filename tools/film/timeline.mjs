// Source times in seconds. These clocks also drive the hammers and plate.
// The original notes and their performance tempo maps are untouched.
export const fps=60, duration=59.9, pivot=30.55, frames=Math.round(fps*duration)
export const tracks=[
  {piece:'debussy',edition:'pires',start:0,end:pivot+.72,offset:141.270,rise:.085,fall:.72},
  {piece:'bach',edition:'bach',start:pivot-.07,end:duration,offset:121.097,rise:.07,fall:.22}
]
export const trackAt=t=>tracks[Number(t>=pivot)]
