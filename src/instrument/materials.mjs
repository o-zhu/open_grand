// Albedos are daylight sRGB. All illumination is applied downstream, in linear space.
import * as T from 'three';
export const palette = {
  // albedo, roughness, metallic fraction, emission, texture family
  gilt: [0xcfab68,.244,.77,0,2],
  brass: [0xb48442,.26,.84,0,2],
  bronze: [0x775033,.4,.74,0,2],
  silver: [0xabb0b1,.25,.91,0,2],
  oak: [0x835139,.39,.02,0,4],
  walnut: [0x4d2c1f,.34,.04,0,4],
  ebony: [0x0e0b0b,.078,.05,0,5],
  iron: [0x221f1e,.39,.54,0,2],
  black: [0x151416,.56,.12,0,1],
  copperWinding: [0xd38b5f,.294,.88,0,33],
  tuning: [0xc4c6c7,.182,.948,0,34],
  agraffe: [0xe5ad52,.226,.79,0,37],
  musicWire: [0xdddcd2,.216,.91,0,35],
  wool: [0xc51b2b,.892,.006,0,36],
  velvet: [0x84242a,.84,0,0,6],
  leather: [0x1c191b,.294,.01,0,8],
  hinge: [0xbe9656,.227,.883,0,42],
  damper: [0xf0e3cd,.914,0,0,41],
  ivorine: [0xdcd9d8,.319,.01,0,13],
  sharps: [0x100f13,.3,.005,0,14],
  veneer: [0x91562f,.331,.021,0,38],
  bridgeWood: [0xd2a566,.438,.016,0,39],
  graphite: [0x302a2a,.49,.092,0,40],
  harp: [0xc18a45,.282,.59,0,15],
  spruce: [0xe4bc8d,.453,.008,0,16],
  lid: [0x100e0f,.078,.05,0,5],
  rim: [0x100e0f,.078,.05,0,5],
  gap: [0x100d0a,.92,0,0,0]
};
const library=new Map();
export function mat(kind,hex) {
  const values=palette[kind]; if(!values)throw Error('Unknown finish '+kind);
  hex??=values[0];
  const key=kind+'/'+hex;
  if(!library.has(key)) {
    const [_,roughness,metalness,emission,family]=values;
    const m=new T.MeshStandardMaterial({color:hex,roughness,metalness,side:T.DoubleSide});
    if(emission){m.emissive.set(hex);m.emissiveIntensity=emission;}
    m.userData={kind,emission,family};m.name=key;library.set(key,m);
  }
  return library.get(key);
}
