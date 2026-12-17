// Transfer the bridge axes onto the back of the actual ribs. Used only
// at bake time. Dowel ends are planed flush with the swept rib surface.
import {Vector3} from 'three';
export function dowels(grand){
  grand.updateMatrixWorld(true);
  const ends=[];
  const meshes=grand.getObjectsByProperty('isMesh',true);
  const bridges=meshes.filter(o=>o.userData.foot);
  for(const rib of meshes.filter(o=>o.userData.rib)){
    for(const bridge of bridges){
      const path=bridge.userData.foot.path.map(([x,z])=>
        rib.worldToLocal(bridge.localToWorld(new Vector3(x,0,z))));
      for(let i=1;i<path.length;i++){
        const a=path[i-1],b=path[i];
        if((a.z<0)===(b.z<0))continue;
        const hit=a.clone().lerp(b,a.z/(a.z-b.z));
        const margin=rib.userData.rib.length*.5-Math.abs(hit.x);
        if(margin<.008)continue;
        const {x,z}=rib.localToWorld(hit);
        ends.push({rib:rib.name,bridge:bridge.name,x,z,margin});
      }
    }
  }
  return ends;
}
