// A single shaped blank under both pin fields. The back edge runs beyond
// the last pin in each register. Lower plies are relieved where the hammer
// flanges rise under the rear of the block. All dimensions in this table
// are visual estimates, in mm in the casting frame.
import * as T from 'three';
import {mat} from '../materials.mjs';
import {blockTop} from './pin-bed.mjs';
import {sweep,rolledStock} from './web.mjs';
import {part} from './parts.mjs';

const stations=[
  // z, outer face of rear land, limit below action clearance
  [-707.5,361,361],[-690,361,361],[-650,360,360],[-600,357,357],
  [-541,352,352],[-508,357,357],[-470,366,366],[-446,377,377],
  [-426,388,388],[-413,389,389],[-401,387,387],[-386,380,380],
  [-366,356,356],[-348,344,344],[-333,341,341],[-316,342,342],
  [-293,349,349],[-266,367,367],[-236,390,390],[-207,404,391],
  [-175,417,389],[-139,430,385],[-106,442,382],[-80,450,379],
  [-43,457,376],[0,465,373],[67,471,369],[108,472,364],
  [141,471,359],[195,472,356],[264,479,353],[316,484,351],
  [384,484,348],[438,485,347],[504,487,345],[570,489,343],
  [636,491,339],[681,491,339],[707.5,491,339]
];
const colours=[0xcd985c,0xe0b27b,0xc9925e,0xdca56c,0xc48b52,0xe2b77c,0xd8a367];
const deck=[786.5,792,797.5,802.6,808.3,814,819.75,blockTop*1000];

export function wrestplank(g,m){
  for(const [ply,tint] of colours.entries()){
    const rows=stations.map(([z,rear,limit])=>{
      const a=deck[ply],b=deck[ply+1],x=244;
      // Relieve three lower layers about the same guide plane.
      // The four upper plies continue to the full depth of the field.
      const aft=y=>Math.min(rear,limit+.58*(y-775));
      const low=ply>=3?rear:aft(a),high=ply>=3?rear:aft(b);
      // Thin breaks between the laminations on the sawn faces. Keep
      // both broad glue faces planar right to the edge of the block.
      return [[x+.21,a],[low-.21,a],[low,a+.19],[high,b-.19],[high-.21,b],
        [x+.21,b],[x,b-.19],[x,a+.19],[x+.21,a]]
        .map(([u,h])=>new T.Vector3(u*.001,h*.001,z*.001));
    });
    const layer=sweep(g,mat('spruce',tint),rows,'Wrestplank ply',true);
    layer.userData.ply=ply+1;
  }
  // Cast-in rear flange bearing against the edge of the block. The
  // lower return shares the rebate, leaving the action free to shift.
  const flange=stations.map(([z,rear])=>{
    const u=Math.max(-695,Math.min(695,z));
    return [[1.1,802.6],[5,802.6],[7.5,803.2],[9,804.9],[9.5,806.7],
      [10.32,822.75],[10.41,824.34],[10.36,824.99],[10.15,825.55],
      [9.76,825.92],[9.17,826.13],[8.19,826.34],[2.08,827.58],
      [1.15,827.67],[.54,827.51],[.18,827.13],[.03,826.55],[0,825.86],
      [0,803.57],[.07,803.12],[.29,802.79],[.61,802.65],[1.1,802.6]]
      .map(([x,y])=>new T.Vector3((rear+x)*.001,y*.001,u*.001));
  });
  part(g,rolledStock(flange,.0021),m).name='Wrestplank flange';
}
