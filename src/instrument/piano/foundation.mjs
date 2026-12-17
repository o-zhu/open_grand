import {group} from './parts.mjs';
import {joinery} from './joinery.mjs';
import {braces} from './braces.mjs';
import {soundboard} from './soundboard.mjs';
import {trebleBell} from './treble-bell.mjs';

export function underBoard(g){
  const timber=group(g);
  timber.name='Spruce and maple foundation';
  soundboard(timber);
  joinery(timber);
  braces(timber);
  trebleBell(timber);
}
