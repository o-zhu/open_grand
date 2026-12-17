// Each longitudinal edge of the felt is authored at a wire. Visibility
// measured there describes the contact line, even when there is a broad
// span of fully exposed cloth before the next edge. Trace inside each
// triangle too, then project those samples back onto the existing corners.
// The added receivers have no indices and never enter the browser mesh.
import * as T from 'three';

export function clothLight(){
  const probes=[],targets=new Map();
  function add({p,indices},first,count,offset){
    const v=new T.Vector3(),d=new T.Vector3(),n=new T.Vector3();
    for(let i=first;i<first+count;i+=3){
      const a=indices[i],b=indices[i+1],c=indices[i+2];
      const corner=k=>new T.Vector3().fromArray(p,6*k);
      const A=corner(a),B=corner(b),C=corner(c);
      n.crossVectors(v.subVectors(B,A),d.subVectors(C,A));
      const weight=n.length();
      if(weight<1e-14)continue;
      n.multiplyScalar(1/weight);
      const base=probes.length/6;
      for(const [k,u] of [[a,A],[b,B],[c,C]]){
        // Three equal-area samples. The quadrature points are permutations
        // of (2/3,1/6,1/6) in barycentric coordinates.
        v.copy(A).add(B).add(C).multiplyScalar(1/6).addScaledVector(u,.5);
        probes.push(...v,...n);
        const id=k+offset;
        if(!targets.has(id))targets.set(id,[]);
        targets.get(id).push([base,probes.length/6-1,weight]);
      }
    }
  }
  function resolve(light,start){
    for(const [k,list] of targets){
      let sum=0,area=0;
      for(const [a,b,w] of list){
        sum+=w*(light[start+a]+light[start+a+1]+light[start+a+2]+3*light[start+b])/6;
        area+=w;
      }
      light[k]=Math.round(.12*light[k]+.88*sum/area);
    }
  }
  return {add,probes,resolve};
}
