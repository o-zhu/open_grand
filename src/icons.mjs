const paths={
loop:'M3 11V9a4 4 0 0 1 4-4h12m-3.5-3.2L19 5l-3.5 3.2M21 13v2a4 4 0 0 1-4 4H5m3.5-3.2L5 19l3.5 3.2',
fall:'M2 18h20v3H2zm2 0v-4h14m3 4V7a2 2 0 0 0-2-2h-1v9m-8 0v4m-3-4v4m6-4v4m3-4v4M2 10q3-5 9-5M3 6l-1 4 4-1',
stand:'M2 18h20v2H2zM3 18 5.5 4c3 0 4.1 1 6.5 1s3.5-1 6.5-1L21 18M5 14h14',
waves:'M2 11v2m4-6v10m4-14v18m4-13v8m4-11v14m4-9v4',
graph:'M2 19h20M2 16h2Q6 16 8 8T12 8Q13 16 16 16T19 12Q20 10 22 15',
sliders:'M2 7h11m5 0h4M2 17h4m5 0h11M18 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM11 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z',
info:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 11v6M12 7v.3',
camera:'M4 7h2l2-3h8l2 3h2a2 2 0 0 1 2 2v10a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V9a2 2 0 0 1 2-2ZM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
expand:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
exit:'M9 3v6H3m18 0h-6V3m0 18v-6h6M3 15h6v6',
reset:'M3 4v5h5M3 9a9 9 0 1 1 .8 8',
next:'m9 5 7 7-7 7',down:'m5 9 7 7 7-7',
volume:'M3 9h4l5-4v14l-5-4H3ZM16 8a5.8 5.8 0 0 1 0 8m3-11a10 10 0 0 1 0 14',
muted:'M3 9h4l5-4v14l-5-4H3Zm13 0 6 6m0-6-6 6',
export:'M12 16V3m-5 5 5-5 5 5M3 14v6h18v-6',
import:'M12 2v13m-5-5 5 5 5-5M3 14v6h18v-6',
save:'M5 3h12l4 4v14H3V3ZM7 21v-8h10v8M7 3v5h9V3',
close:'m5 5 14 14M19 5 5 19',
prevTrack:'M4 4h2v16H4zM20 4 7 12l13 8Z',
nextTrack:'M20 4h-2v16h2zM4 4l13 8-13 8Z',
play:'M6 3.4a.7.7 0 0 1 1-.6l14 8.6a.7.7 0 0 1 0 1.2L7 21.2a.7.7 0 0 1-1-.6Z',
pause:'M5 4h5v16H5ZM14 4h5v16h-5Z',
tag:'M3 3h9l10 10-9 9L3 12Zm5 5h.1',
keys:'M2 5h20v14H2ZM7 5v9h2V5m6 0v9h2V5M8 14v5m8-5v5',
hammer:'m4 20 11-11m-5-3 3-3 8 8-3 3-8-8Z',
check:'m4 13 5 5L21 6'
}
export function icon(i,name=i.dataset.icon){
  i.dataset.icon=name
  const solid=['play','pause','prevTrack','nextTrack'].includes(name)
  i.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round" '+(solid?'fill="currentColor"':'fill="none" stroke="currentColor" stroke-width="1.3"')+'><path d="'+paths[name]+'"/></svg>'
}
