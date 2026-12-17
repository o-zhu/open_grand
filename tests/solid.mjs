import * as T from 'three'
import assert from 'node:assert/strict'
const V=(...xyz)=>new T.Vector3(...xyz)

// Weld by position on the packer's 10 micrometre grid. Each new solid
// must have paired, oppositely wound edges even around the screw bores.
export function closed(o,holes=0){
  const {index,attributes:{position,normal}}=o.geometry
  const points=Array.from({length:position.count},(_,i)=>V().fromBufferAttribute(position,i)
    .applyMatrix4(o.matrixWorld).multiplyScalar(1e5).round())
  const keys=points.map(p=>p.toArray().join('/')),edges=new Set(),faces=(index?.count??points.length)/3
  let volume=0
  for(let i=0;i<faces;i++){
    const ids=[3*i,3*i+1,3*i+2].map(k=>index?index.getX(k):k)
    const [a,b,c]=ids.map(j=>points[j]),n=b.clone().sub(a).cross(c.clone().sub(a))
    volume+=n.dot(a)
    n.normalize()
    for(const [k,j]of ids.entries()){
      assert(n.dot(V().fromBufferAttribute(normal,j).transformDirection(o.matrixWorld))>.88,o.name+' bad normal at '+i+' '+keys[j])
      const edge=keys[j]+' '+keys[ids[(k+1)%3]]
      assert(!edges.has(edge),o.name+' repeated edge')
      edges.add(edge)
    }
  }
  for(const edge of edges)assert(edges.has(edge.split(' ').reverse().join(' ')),o.name+' open edge')
  assert.equal(new Set(keys).size-edges.size/2+faces,2-2*holes,o.name)
  assert(volume>0,o.name)
}
