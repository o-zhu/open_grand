// Project the light on exposed iron back onto the original vertices.
// A long rib can have one edge buried in the bed and the opposite edge
// in the clear. The embedded edge sees the inside of another solid.
// Trace extra receivers on the sides and both tangent lines at bake
// time. No extra vertices or lookups are needed in the viewer.
import {MathUtils,Vector3} from 'three';
import {castJoins} from '../src/instrument/piano/coves.mjs';
import {facets,intersections,normalAt} from '../src/instrument/piano/cast-contacts.mjs';
export function ironLight(){
  const patches=[],parts=new Map(),vertices=new Map(),samples=[],seams=[];
  function record(o,batch,indices){
    if(o.material?.userData?.kind!=='harp')return;
    const patch=castJoins.get(o.geometry);
    const faces=o.geometry.index,count=faces?.count??o.geometry.attributes.position.count;
    const part={object:o,batch,indices,start:indices.length,faces,count};
    if(patch)patches.push({...patch,...part});
    else parts.set(o,part);
  }
  function prepare(batches,ranges){
    const probes=[],offset=new Map(ranges.map(r=>[r.name,r.nv]));
    const probe=(p,n)=>{
      probes.push(...p,...n);
      return probes.length/6-1;
    };
    function corner(part,i){
      const k=part.indices[part.start+i],id=offset.get(part.batch)+k;
      if(!vertices.has(id)){
        const data=batches.get(part.batch).p;
        const p=new Vector3().fromArray(data,k*6),n=new Vector3().fromArray(data,k*6+3);
        vertices.set(id,{id,p,n,test:probe(p,n),sum:0,weight:0});
      }
      return vertices.get(id);
    }
    function receive(v,w,importance){
      const p=new Vector3(),n=new Vector3();
      for(let j=0;j<3;j++){
        p.addScaledVector(v[j].p,w[j]);
        n.addScaledVector(v[j].n,w[j]);
      }
      samples.push({v,w,importance,test:probe(p,n.normalize())});
    }
    const triangle=(part,i)=>[corner(part,i),corner(part,i+1),corner(part,i+2)];
    // Where each arc meets its parent, keep a receiver in the same
    // triangle as the design point, with the original barycentric weights.
    // A three-way blend can land on another cast-in radius. Keep
    // those receivers separate from the original bodies below so
    // each unordered pair of surfaces still gets traced only once.
    const receivers=new Map(parts);
    for(const p of patches)receivers.set(p.object,p);
    for(const {contacts} of patches)for(const pair of contacts){
      for(const {weights,offset:startFace,mesh} of pair){
        receive(triangle(receivers.get(mesh),startFace),weights,1);
      }
    }
    // Thin shoulders still span a wide wall or the full end of a
    // boss. Sample along their long edges as well as the tall bars.
    // Broad, level fields have their own projected receiver planes.
    for(const part of parts.values()){
      const {p}=batches.get(part.batch);
      for(let i=0;i<part.count;i+=3){
        const a=6*part.indices[part.start+i],b=6*part.indices[part.start+i+1],c=6*part.indices[part.start+i+2];
        const span=k=>Math.max(p[a+k],p[b+k],p[c+k])-Math.min(p[a+k],p[b+k],p[c+k]);
        const h=span(1),d=Math.max(span(0),span(2));
        const level=h<.00002&&Math.min(p[a+4],p[b+4],p[c+4])>.98;
        if(Math.max(d,h)<.00085||level)continue;
        const v=triangle(part,i),steps=h>.019?6:h>=.005||d>.010?3:Math.max(d,h)>.0014?2:1;
        for(let j=0;j<steps;j++)for(let k=0;k<steps-j;k++){
          const r=(j+1/3)/steps,s=(k+1/3)/steps;
          receive(v,[r,s,1-r-s],.44);
        }
      }
    }
    // Exclude the buried returns. Concentrate samples near each
    // corner of long, narrow facets along the exposed arc.
    const weights=[[.72,.14,.14],[.14,.72,.14],[.14,.14,.72]];
    for(const patch of patches){
      const {stride,contacts,faces}=patch,n=stride*contacts.length;
      for(let i=0;i<faces.count;i+=3){
        if(faces.getX(i)>=n||faces.getX(i+1)>=n||faces.getX(i+2)>=n)continue;
        const v=triangle(patch,i);
        const d=Math.max(v[0].p.distanceToSquared(v[1].p),v[1].p.distanceToSquared(v[2].p));
        if(d<.000002)receive(v,[1/3,1/3,1/3],.52);
        else for(const w of weights)receive(v,w,.52);
      }
    }
    // The visible boundary of a cast-in radius runs across the
    // triangles, including those of another fillet at a three-way
    // intersection. Trace along the actual line of emergence on the
    // packing grid. Both sides should reconstruct the same light.
    const bodies=[...parts.values()].filter(b=>b.object.parent?.name==='Scale and plate');
    const hull=new Map();
    function surface(part){
      if(!hull.has(part))hull.set(part,facets(part.object,.01));
      return hull.get(part);
    }
    function outside(part,f){
      return !part.stride||part.faces.getX(f.offset)<part.stride*part.contacts.length;
    }
    function seam(left,right,{a,b,p,q,length}){
      if(length<.008||!outside(left,a)||!outside(right,b))return;
      const n=Math.min(8,Math.ceil(length/1.45));
      for(let j=0;j<n;j++){
        const point=p.clone().lerp(q,(j+.5)/n);
        const na=normalAt(a,point),nb=normalAt(b,point);
        if(na.dot(nb)<.70)continue;
        const matrix=left.object.parent.matrixWorld;
        const pos=point.clone().multiplyScalar(.001).applyMatrix4(matrix);
        const test=probe(pos,na.add(nb).transformDirection(matrix));
        const term=(part,f)=>({
          v:triangle(part,f.offset),w:f.tri.getBarycoord(point,new Vector3()).toArray(),
          test,importance:.37
        });
        const l=term(left,a),r=term(right,b);
        samples.push(l,r);
        seams.push({l,r,test,weight:6.8*Math.min(2,.37+length/n)});
      }
    }
    for(const patch of patches){
      const a=surface(patch);
      for(const part of bodies){
        const b=surface(part);
        if(a.box.intersectsBox(b.box))intersections(a,b,1e-10,e=>seam(patch,part,e));
      }
      bodies.push(patch);
    }
    return probes;
  }
  const value=({v,w})=>w[0]*v[0].light+w[1]*v[1].light+w[2]*v[2].light;
  function resolve(ambient,first){
    const data=ambient.subarray(first);
    for(const v of vertices.values()){
      v.light=v.anchor=ambient[v.id];
      v.keep=data[v.test]?3.6:.025;
    }
    // Estimate an unseen corner from its exposed neighbourhood.
    // A fallback of zero leaves a narrow streak where only a small
    // fraction of the facet emerges from the thicker casting.
    for(const s of samples){
      const sample=data[s.test];
      if(!sample)continue;
      for(let j=0;j<3;j++){
        const v=s.v[j],w=s.w[j]*s.importance;
        if(data[v.test])continue;
        v.sum+=w*sample;
        v.weight+=w;
      }
    }
    for(const v of vertices.values()){
      if(v.weight>0)v.light=v.anchor=v.sum/v.weight;
      v.weight=v.sum=0;
    }
    // Fit a continuous field to the exposed samples. Pin visible
    // corners to their own traces. Zero marks a probe buried in metal.
    for(let pass=0;pass<27;pass++){
      for(const s of samples){
        const sample=data[s.test];
        if(!sample)continue;
        const error=sample-value(s);
        for(let j=0;j<3;j++){
          const v=s.v[j],weight=s.w[j]*s.importance;
          v.sum+=error*weight;
          v.weight+=weight;
        }
      }
      // Penalise disagreement between the two interpolants, including
      // on partial triangles. Both corners can move, so the upper bound
      // on the update weight is twice that of a fixed light probe.
      for(const {l,r,test,weight} of seams){
        if(!data[test])continue;
        const e=value(l)-value(r);
        for(let k=0;k<3;k++){
          const a=l.v[k],b=r.v[k],u=l.w[k]*weight,v=r.w[k]*weight;
          a.sum-=u*e;a.weight+=2*u;
          b.sum+=v*e;b.weight+=2*v;
        }
      }
      for(const v of vertices.values()){
        v.light=MathUtils.clamp(v.light+(v.sum+v.keep*(v.anchor-v.light))/(v.weight+v.keep),0,255);
        v.sum=v.weight=0;
      }
    }
    for(const {id,light} of vertices.values()){
      if(!Number.isFinite(light))throw Error('Missing cast surface light');
      ambient[id]=Math.round(light);
    }
  }
  return {record,prepare,resolve};
}
