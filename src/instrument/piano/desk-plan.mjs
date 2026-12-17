// World metres. X increases into the instrument. Z runs toward treble.
// Stack up from the slips on the inner rim. The lock rail, the high
// bass fork and the underside of the closed fly constrain this fit.
export const slideBottom=.948,slideTop=.955,track=.9562,railBottom=.960;
export const ledgeTop=.970,tableBottom=.9715,tableTop=.9835;
export const musicPin=[.411,ledgeTop+.0045], musicAngle=.516;
export const deskBack=-.0042,deskFront=deskBack-.0106;
export const clevis=[.0053,.072],toothCount=8,homeStop=4;
export const braceZ=.389,rackZ=.411;
export const rackX=i=>.480+.010*i;
export const rackCut=.0046,rodR=.0036;
// The two heels bear on the flats beyond the final notch when folded.
export const rackTop=musicPin[1]-clevis[0]-rodR;
export const rodY=rackTop-rackCut+Math.SQRT2*rodR;
export function deskPoint([x,y],angle=musicAngle){
  const c=Math.cos(angle),s=Math.sin(angle);
  return [musicPin[0]+x*c+y*s,musicPin[1]+y*c-x*s];
}
const [x,y]=deskPoint(clevis);
export const armSpan=Math.hypot(rackX(homeStop)-x,rodY-y);
export const foldedX=musicPin[0]+clevis[1]+armSpan;
export function deskTilt(stop){
  let lo=0,hi=Math.PI/2;
  for(let i=0;i<42;i++){
    const t=(lo+hi)/2,[a,b]=deskPoint(clevis,t);
    if(Math.hypot(rackX(stop)-a,rodY-b)>armSpan)lo=t;
    else hi=t;
  }
  return (lo+hi)/2;
}
