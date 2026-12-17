// Reuse the exact model-space control polygons. No second hand-drawn template.
import {buildPiano} from '../../src/instrument/piano.mjs';
import {bridge} from '../../src/instrument/piano/scale.mjs';
import {Vector3} from 'three';

export function geometry() {
  const shell=buildPiano();
  const timber=shell.getObjectByName('Spruce and maple foundation');
  const {outline,holes}=timber.getObjectByName('Sitka board').userData.panel;
  // The rebated front seating edge is part of the same aperture.
  const {opening}=timber.userData;
  const ribs=timber.children.filter(mesh=>mesh.userData.rib)
    .map(mesh=>{
      const {length,width,height}=mesh.userData.rib;
      const path=[-.5,.5].map(end=>{
        const p=new Vector3(length*end,0,0).applyQuaternion(mesh.quaternion).add(mesh.position);
        return [p.x,p.z];
      });
      return {path,width,height};
    });
  const bridges=['Bass bridge foot','Long bridge foot','Maple bridge return']
    .map(name=>shell.getObjectByName(name).userData.foot);
  if(ribs.length!==17 || bridges.some(b=>b.path.length<20||!(b.height>0&&b.width>0)))
    throw Error('Inspect updated scene before solving');
  const points=Array.from({length:88},(_,k)=>{const [x,,z]=bridge(k);return [x,z]});
  return {outline,holes,opening,ribs,bridges,points};
}
if(import.meta.main || process.argv[1]?.endsWith('/board/extract.mjs')) console.log(JSON.stringify(geometry()));
