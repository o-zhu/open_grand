// Whole-instrument inventory of crossing surfaces in the rest pose.
// Use the moving-stack and pedal tests for sweeps through a stroke.
// Run with node tools/assembly-scan.mjs to create private/qa/contacts.json.
// Embedded fasteners, closed laps and felt deliberately produce contacts.
// This inventory finds places to inspect. It is not a manifold or gap test.
import * as T from 'three'
import {mkdirSync,writeFileSync} from 'node:fs'
import {buildPiano} from '../src/instrument/piano.mjs'
import {hammerFrame} from '../src/instrument/hammer-frame.mjs'
import {register} from '../src/instrument/register.mjs'
import {keyframe,sticks} from '../src/instrument/keyframe.mjs'

const piano=buildPiano(),keys=[]
piano.updateMatrixWorld(true)
piano.traverse(o=>{
  if(o.userData.key){
    const b=new T.Box3().setFromObject(o)
    keys.push([o.userData.key.midi??+o.name.slice(8),(b.min.z+b.max.z)/2,+o.userData.key.black])
  }
})
keys.sort(([a],[b])=>a-b)
if(keys.length!==88||keys.some(([k],i)=>k!==i+21))throw Error('Missing keyboard')
const frames=keys.map((_,i)=>register(i))
for(const [name,g] of [['Hammer rails',hammerFrame(frames)],['Keysticks',sticks(keys,frames)],['Keyframe',keyframe(keys)]]){
  g.name=name;piano.add(g)
}
piano.updateMatrixWorld(true)
const meshes=[],parts=[]
let total=0,queries=0
const mm=p=>p.toArray().map(a=>Math.round(a*1e6)/1000)
piano.traverse(o=>{
  if(!o.isMesh)return
  const path=[]
  for(let g=o;g!==piano;g=g.parent)if(g.name)path.unshift(g.name)
  const label=o.name||o.material.userData?.kind||o.geometry.type
  const b=new T.Box3().setFromObject(o,true)
  const tri=(o.geometry.index?.count??o.geometry.attributes.position.count)/3
  parts.push({path,label,kind:o.userData.train,lo:mm(b.min),hi:mm(b.max),tri})
  meshes.push({o,id:meshes.length,b})
  total+=tri
})
const tolerance=.000004
const axes=['x','y','z']
function tree(mesh){
  if(mesh.tree)return mesh.tree
  const {o}=mesh,g=o.geometry
  const p=g.attributes.position
  const points=Array.from({length:p.count},(_,i)=>
    new T.Vector3().fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld))
  const point=i=>points[g.index?g.index.getX(i):i]
  const triangles=[]
  for(let i=0;i<(g.index?.count??p.count);i+=3){
    const a=point(i),b=point(i+1),c=point(i+2)
    const bounds=new T.Box3().expandByPoint(a).expandByPoint(b).expandByPoint(c)
    triangles.push({a,b,c,bounds})
  }
  function node(ts){
    const b=new T.Box3()
    for(const t of ts)b.union(t.bounds)
    if(ts.length<=6)return {b,ts}
    const scale=b.getSize(new T.Vector3())
    const d=axes[scale.x>scale.y?(scale.x>scale.z?0:2):(scale.y>scale.z?1:2)]
    const centre=(b.min[d]+b.max[d])/2
    let a=[],c=[]
    for(const t of ts)((t.a[d]+t.b[d]+t.c[d])/3<centre?a:c).push(t)
    if(Math.min(a.length,c.length)<ts.length*.06){
      a=ts.slice(0,ts.length>>1)
      c=ts.slice(ts.length>>1)
    }
    return {b,left:node(a),right:node(c),size:ts.length}
  }
  return mesh.tree=node(triangles)
}
const ray=new T.Ray(),p=new T.Vector3(),n=new T.Vector3(),segment=new T.Vector3()
let crossings,span
// Require both endpoints of an edge to pass the opposite plane by
// more than the numerical tolerance. This ignores simple butt joints.
function edge(a,b,t,d,e){
  if(!((d>tolerance&&e< -tolerance)||(d< -tolerance&&e>tolerance)))return
  ray.origin.copy(a);ray.direction.subVectors(b,a)
  if(ray.intersectTriangle(t.a,t.b,t.c,false,p)){
    span.expandByPoint(p)
    crossings++
  }
}
function against(t,f){
  n.subVectors(f.b,f.a).cross(segment.subVectors(f.c,f.a)).normalize()
  const D=n.dot(f.a)
  const a=n.dot(t.a)-D,b=n.dot(t.b)-D,c=n.dot(t.c)-D
  edge(t.a,t.b,f,a,b);edge(t.b,t.c,f,b,c);edge(t.c,t.a,f,c,a)
}
function scan(a,b){
  if(!a.b.intersectsBox(b.b))return
  if(a.ts&&b.ts){
    for(const t of a.ts)for(const f of b.ts)if(t.bounds.intersectsBox(f.bounds)){
      queries++
      against(t,f);against(f,t)
    }
  }else if(!a.ts&&(b.ts||a.size>b.size)){
    scan(a.left,b);scan(a.right,b)
  }else{
    scan(a,b.left);scan(a,b.right)
  }
}
const contacts=[]
meshes.sort((a,b)=>a.b.min.z-b.b.min.z)
let pairs=0
for(let j=0;j<meshes.length;j++){
  const a=meshes[j]
  for(let k=j+1;k<meshes.length;k++){
    const b=meshes[k]
    if(b.b.min.z>=a.b.max.z-tolerance)break
    if(!a.b.intersectsBox(b.b))continue
    const bounds=a.b.clone().intersect(b.b)
    if(axes.some(c=>bounds.max[c]-bounds.min[c]<tolerance))continue
    pairs++
    crossings=0;span=new T.Box3()
    scan(tree(a),tree(b))
    if(crossings)contacts.push({a:a.id,b:b.id,crossings,lo:mm(span.min),hi:mm(span.max)})
  }
  a.tree=null
}
const summary={parts:parts.length,triangles:total,pairs,queries,crossings:contacts.length}
console.log(summary)
mkdirSync('private/qa',{recursive:true})
writeFileSync('private/qa/contacts.json',JSON.stringify({summary,parts,contacts},null,1)+'\n')
