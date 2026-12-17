// Source time = film time + offset. Each pickup includes the finger lead.
export const fps=60, duration=59.9, pivot=30, frames=Math.round(fps*duration)
export const title='Physically simulated concert grand.'
export const cadence={start:108,cut:108.54,onset:108.48,release:110.75}
export const tracks=[
  {piece:'debussy',edition:'pires',start:0,end:pivot+.395,offset:.300,rise:.055,fall:.415,
   levels:[[0,18.1],[7.4,18.1],[10.5,14.35],[26,14.35],[28.40,19.35]]},
  {piece:'bach',edition:'bach',start:pivot-.345,end:duration,offset:52.964,rise:.325,fall:.585,
   levels:[[0,-1.75],[30.38,-1.75],[33.15,3.55],[36.22,7.55]]}
]
export const trackAt=t=>tracks[Number(t>=pivot)]

// Only the film holds the final C-minor arrival. Both the keys and the
// board get the same releases as the Lune II closing take.
export function filmScore(sheet){
  if(sheet.id!=='bach')return sheet
  const notes=sheet.notes.filter(n=>n.time<cadence.cut).map(n=>n.time<cadence.onset?n:
    {...n,duration:cadence.release-n.time})
  if(notes.slice(-3).map(n=>n.midi).join('/')!=='48/72/75')throw Error('Check the final chord')
  return {...sheet,notes,pedals:sheet.pedals.filter(e=>e.time<cadence.cut)}
}
