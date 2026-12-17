// Metres. The side pin lies half way between the two closed bearing
// faces. Both boards use the piano's X,Z coordinates when laid flat.
export const pitch=.536, pinY=.9885, pinZ=-.7865, lift=.0025;
export const board=.024, roll=.0046, margin=.003;
export const foldX=.6345, foldRise=.0022, seam=.00135;

// The physical supports and the packed viewing poses share the same
// heel and the same pivot within the stowed full stick.
export const heel=[.728,.9665,.682], joint=.074, shortLength=.21, stop=.0024;
const dz=heel[2]-pinZ-joint,dy=heel[1]-pinY;
export const shortPitch=Math.atan2(dy,dz)+Math.asin((shortLength+stop-lift)/Math.hypot(dy,dz));
