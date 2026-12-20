// The controls and deep links are available before any renderer loads.
export const viewGroups={
  Exterior:{grand:'Grand view',underside:'Underside',keys:'Keyboard',pedals:'Pedals',casters:'Casters'},
  Interior:{plate:'Iron plate',pins:'Tuning pins',strings:'Strings'},
  Mechanism:{regulation:'Full action',hammers:'Hammer line',trapwork:'Trapwork',pedalpath:'Pedal linkage',backaction:'Damper levers'},
  Construction:{exploded:'Exploded view',keybed:'Keybed',panel:'Soundboard face',ribs:'Soundboard ribs',bracing:'Braces'}
}
// Keep previously shared study links usable without crowding the picker.
export const pianoViews=Object.assign({
  lacquer:'Polished ebony',fallboard:'Fallboard',casting:'Plate detail',tailwindow:'Tail window',
  bassweb:'Bass corner',dampers:'Dampers',checks:'Backchecks',treblebell:'Treble bell'
},...Object.values(viewGroups))
export const actionViews={side:'Action',whole:'Full key',escapement:'Escapement',hammer:'Hammer',contact:'Hammer contact',damper:'Damper'}
export const diagrams=new Set(['exploded','pedalpath','backaction'])
