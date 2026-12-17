// Align the tail ends of the wood with a straightedge. Allow a separate
// line at the bass crossing and at the first capo bar. The front edge
// makes room for the hammer line. Keep F2 short of the crossing.
// These are fitted case lines in metres, not factory dimensions.
export function caseEnds(i,matrix,patch,height) {
  // Intersect X + slope * Z = intercept at the underside of the
  // maple. With a rising course even the local Y axis changes X and Z.
  const m=matrix.elements;
  const x=m[12]+height*m[4],z=m[14]+height*m[6];
  const cut=(intercept,slope)=>(intercept-x-slope*z)/(m[0]+slope*m[2]);
  if(i<20)return [cut(.5945,.060),cut(.687,.060)];
  if(i===20)return [-patch.length/2,patch.length/2];
  if(i<53)return [cut(.591,.080),cut(.677,.068)];
  return [cut(.581,.006),cut(.687,.091)];
}
