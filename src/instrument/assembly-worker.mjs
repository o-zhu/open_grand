// Only typed arrays and plain records cross the boundary. Recreate Three's
// lightweight wrappers on the page without copying decoded vertex storage.
import {MeshoptDecoder as codec} from 'meshoptimizer/decoder';
import {decodeMeshes} from './model.mjs';
import {fixedAction} from './rank.mjs';
import {pickBounds} from './pick.mjs';

self.onmessage=async({data:{data,keys}})=>{
  try{
    if(data)await codec.ready;
    const swatches=[];
    const geometries=data?decodeMeshes(data,true):fixedAction(keys,swatches);
    const result={},transfer=[];
    for(const [name,g] of Object.entries(geometries)){
      const index=g.index.array;
      const attributes=Object.entries(g.attributes)
        .filter(([key,a])=>key!=='finish'||a!==g.attributes.tags).map(([key,{array,itemSize}])=>[key,array,itemSize]);
      const sphere=g.boundingSphere&&{center:g.boundingSphere.center.toArray(),radius:g.boundingSphere.radius};
      const moving=name==='keys'||name==='dampers'||name==='sticks';
      const picking=data||name==='sticks'?pickBounds(g,moving):null;
      result[name]={index,attributes,sphere,picking};
      transfer.push(index.buffer,...attributes.map(a=>a[1].buffer));
      if(picking)transfer.push(picking.buffer);
    }
    if(!data)result.swatches=swatches;
    self.postMessage(result,transfer);
  }catch{
    // Let the page reconstruct only the failed job with the local path.
    self.postMessage(null);
  }
};
