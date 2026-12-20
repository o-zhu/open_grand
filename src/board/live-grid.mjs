// One signed, mass-normalized shape per loaded plate coordinate, in audio
// order. Each grid runs along +x, row by row toward +z, as in field.mjs.
import {decodeGrid} from './unpack.mjs'
import data from './live-map.json' with {type:'json'}

export const frequencies=data.frequencies
let grids

// Shared read-only view. For displacement, multiply by q / (2πf) before
// summing. q is the signed oscillator state, not its squared norm.
export function liveGrid(index) {
  grids??=decodeGrid(data)
  return grids[index]
}
