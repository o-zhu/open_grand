// Shared registration for the plate seats and their clearance holes in
// the soundboard. Estimated bolt centres in mm along the rolled flange.
// The two nose bolts and the treble bell bolt pass through the board
// with radial clearance and no dowel under the plate.
export const rimBores=[
  [2558.11,-667.76],[2629.47,-537.91],[2639.30,-362],[2627.35,-151.37],
  [2559.44,15.72],[2391.46,70.90],[2232.97,89.68],[2033.91,113.66],
  [1825.44,139.69],[1598.60,169.92],[1347.22,220.24],[1170.59,303.59],
  [992.32,490.55],[897.43,639.47]
].map(([x,z])=>({x:x*.001,z:z*.001,r:.011}));
export const bellBore={x:1.053,z:.129,r:.010};
// The casting is drawn in a frame below the assembled instrument.
// Convert a height in the fixed timber to plate space by subtraction.
export const plateLift=.031;
export const braceTop=.7355;
export const noseBores=[{x:1.824,z:-.498,r:.010},{x:1.568,z:-.057,r:.010}];
export const plateBores=[...rimBores,bellBore,...noseBores];
