// Look for steep seams on the assembled iron, independent of the
// selected profiles in iron-finish. Use the source normals at vertices
// snapped to a 0.01 mm grid. The shell test checks the decoded mesh.
import assert from 'node:assert/strict';
import {Box3,Vector3,Ray} from 'three';
import {buildPiano} from '../src/instrument/piano.mjs';
import {facets,intersections,normalAt} from '../src/instrument/piano/cast-contacts.mjs';
import {pinMouth} from '../src/instrument/piano/pin-bed.mjs';
import {sinkRadius} from '../src/instrument/piano/plate-hardware.mjs';

const plate=buildPiano().getObjectByName('Scale and plate');
const iron=plate.children.filter(
  o=>o.isMesh&&o.material.userData.kind==='harp');
const parts=iron.map(o=>facets(o,.01));

function join(nodes){
  if(nodes.length===1)return nodes[0];
  const box=new Box3();
  for(const node of nodes)box.union(node.box);
  const d=box.getSize(new Vector3()),axis=d.x>d.z?'x':'z';
  const mid=o=>o.box.min[axis]+o.box.max[axis];
  nodes.sort((a,b)=>mid(a)-mid(b));
  const cut=nodes.length>>1;
  return {box,left:join(nodes.slice(0,cut)),right:join(nodes.slice(cut))};
}
assert.ok(parts.length>=65&&parts.some(p=>p.box.max.x>2500),'Incomplete plate or units changed');
const root=join(parts.slice()),ray=new Ray(),hit=new Vector3();

// Project a thin slice of the surrounding metal onto each drilled
// seat. A tangent edge can enter the mouth between two radial probes.
// Clip first so the underside and any raised arches do not count.
function clip(poly,h,sign){
  const out=[];
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length];
    if(sign*(a.y-h)>=0)out.push(a);
    if((a.y-h)*(b.y-h)<0)out.push(a.clone().lerp(b,(h-a.y)/(b.y-a.y)));
  }
  return out;
}
function collar(centre,radius){
  const r=radius+1,y=centre.y;
  const box=new Box3(new Vector3(-r,-.43,-r),new Vector3(r,1,r)).translate(centre);
  let best=r;
  function visit(node){
    if(!box.intersectsBox(node.box))return;
    if(!node.rows){visit(node.left);visit(node.right);return;}
    for(const {mesh,v} of node.rows){
      if(mesh.userData.recesses)continue;
      const poly=clip(clip(v,y-.43,1),y+1,-1);
      let turns=0;
      for(let i=0;i<poly.length;i++){
        const a=poly[i],b=poly[(i+1)%poly.length];
        const x=a.x-centre.x,z=a.z-centre.z,u=b.x-a.x,w=b.z-a.z;
        const t=Math.max(0,Math.min(1,-(x*u+z*w)/(u*u+w*w||1)));
        best=Math.min(best,Math.hypot(x+u*t,z+w*t));
        turns+=Math.sign(x*w-z*u);
      }
      if(poly.length>2&&Math.abs(turns)===poly.length)best=0;
    }
  }
  visit(root);
  return best-radius;
}
for(const [name,match,count,radius] of [
  ['pins',o=>o.userData.pin,243,pinMouth],
  ['screws',o=>o.name==='Countersunk plate screw',34,sinkRadius]
]){
  const items=plate.children.filter(match);
  assert.equal(items.length,count);
  const widths=items.map(o=>collar(o.position.clone().multiplyScalar(1000),1000*radius));
  const min=Math.min(...widths),which=items[widths.indexOf(min)];
  console.log('Clear land at drilled seats, mm',name,count,+min.toFixed(3));
  assert.ok(min>.15,which.name+' lost its bevel at '+which.position.toArray());
}

function shadow(node){
  if(!ray.intersectsBox(node.box))return false;
  if(!node.rows)return shadow(node.left)||shadow(node.right);
  for(const {v} of node.rows)if(ray.intersectTriangle(...v,false,hit))return true;
  return false;
}
function nearest(node,range,best){
  if(!node.box.intersectsBox(range))return;
  if(!node.rows){nearest(node.left,range,best);nearest(node.right,range,best);return;}
  for(const face of node.rows)if(ray.intersectTriangle(...face.v,false,hit)){
    const length=hit.distanceTo(ray.origin);
    if(length<best.dist){best.face=face;best.dist=length;}
  }
}
// Look straight down and from three elevations around the open plate.
// Ignore shadows from the strings, case and hardware. They can move
// or disappear in an exploded view.
const directions=[new Vector3(0,1,0)];
for(const y of [.83,.48,.15])for(let i=0;i<12;i++){
  const a=(i+y)*Math.PI/6,r=Math.sqrt(1-y*y);
  directions.push(new Vector3(r*Math.cos(a),y,r*Math.sin(a)));
}
const bins=['shading','facets'].map(name=>({name,byPair:new Map(),total:0,edges:0,tail:0,shoulder:0}));
const perpendicular=dot=>dot<=Math.cos(55*Math.PI/180)&&dot>=Math.cos(128*Math.PI/180);
// A distinct shadow line is correct where the removable brace sits
// on its eye and shoe. Keep them in the scene as occluders.
const diagonal=new Set(['Diagonal eye','Diagonal shoe','Diagonal rib']);
function inspect(a,b,p,q,edge){
  if(diagonal.has(a.mesh.name)||diagonal.has(b.mesh.name))return;
  const length=p.distanceTo(q);
  if(length<.02)return;
  const folded=perpendicular(a.dir.dot(b.dir));
  // Parts of a long edge can be in the clear and others in shadow.
  const count=Math.ceil(length);
  for(let i=0;i<count;i++){
    const mid=p.clone().lerp(q,(i+.5)/count);
    const hard=perpendicular(normalAt(a,mid).dot(normalAt(b,mid)));
    if(!(hard||folded)||!exposed(a,b,p,q,mid,edge))continue;
    if(hard)record(bins[0],a,b,mid,length/count,edge);
    if(folded)record(bins[1],a,b,mid,length/count,edge);
  }
}
function exposed(a,b,p,q,mid,edge){
  const visible=d=>{
    if(Math.min(d.dot(a.dir),d.dot(b.dir))<.075)return false;
    ray.direction.copy(d);
    ray.origin.copy(mid).addScaledVector(d,.001);
    return !shadow(root);
  };
  // At an intersection continue along each face into free space.
  // At a shared edge move inward on its own triangle. The 0.08 mm
  // step can cross a tessellation edge, so accept the same surface
  // on the next triangle. Reject buried lines and silhouettes.
  function into(a,b,d){
    const offset=edge?a.tri.getMidpoint(new Vector3()).sub(mid)
      .projectOnPlane(q.clone().sub(p).normalize()):b.dir.clone().projectOnPlane(a.dir);
    const x=mid.clone().addScaledVector(offset.normalize(),.08);
    ray.direction.copy(d).negate();
    ray.origin.copy(x).addScaledVector(d,.4);
    const best={dist:.45};
    nearest(root,new Box3().setFromPoints([ray.origin,ray.at(.45,new Vector3())]),best);
    if(best.face?.mesh!==a.mesh||Math.abs(best.dist-.4)>.027||a.dir.dot(best.face.dir)<.83)return false;
    // A side point can lie under a plate lip even if the centre
    // is in the clear. Trace back out from the actual face.
    ray.origin.addScaledVector(ray.direction,best.dist-.001);
    ray.direction.copy(d);
    return !shadow(root);
  }
  return directions.some(d=>visible(d)&&into(a,b,d)&&into(b,a,d));
}
function record(bin,a,b,mid,span,edge){
  if(edge)bin.edges+=span;
  const stats=bin.byPair;
  const key=[a,b].map(f=>f.mesh.name).sort().join(' and ')+(edge?' (edge)':'');
  if(!stats.has(key))stats.set(key,{key,length:0,example:mid.toArray().map(Math.round)});
  stats.get(key).length+=span;
  bin.total+=span;
  if(mid.x>2200)bin.tail+=span;
  // Where the lower shelf, the spine and the vault converge. A pair
  // of smooth sweeps can still leave a sharp ridge between them.
  if(Math.abs(mid.x-2470)<25&&Math.abs(mid.y-863)<16&&Math.abs(mid.z+422)<16)bin.shoulder+=span;
}
// Match the two faces on coincident edges. Positions can be duplicated
// on a hard normal split or on the planar end of a sweep.
function edges(){
  const points=new Map(),unmatched=new Map();
  const id=v=>{
    const k=v.toArray().join('/');
    if(!points.has(k))points.set(k,points.size);
    return points.get(k);
  };
  function visit(o){
    if(!o.rows){visit(o.left);visit(o.right);return;}
    for(const f of o.rows){
      const keys=f.v.map(id);
      for(let i=0;i<3;i++){
        const j=(i+1)%3,k=keys[i]*1e6+keys[j],reverse=keys[j]*1e6+keys[i];
        const other=unmatched.get(reverse);
        if(!other)unmatched.set(k,{f,i,j});
        else{
          unmatched.delete(reverse);
          if(perpendicular(f.dir.dot(other.f.dir))||
             !f.n[i].equals(other.f.n[other.j])||!f.n[j].equals(other.f.n[other.i]))
            inspect(f,other.f,f.v[i],f.v[j],true);
        }
      }
    }
  }
  for(const part of parts)visit(part);
  assert.ok(points.size<1e6,'Increase stride of directed edge key');
}
edges();
for(const [i,part] of parts.entries()){
  for(let j=0;j<i;j++)if(part.box.intersectsBox(parts[j].box))
    intersections(part,parts[j],1e-10,({a,b,p,q})=>inspect(a,b,p,q,false));
}
// A small number of residual corners remains around recessed shoulders
// and convergent fillets. Limit both total length and local regressions.
// These estimates are not a statement of continuity below the probe step.
for(const bin of bins){
  const ranked=[...bin.byPair.values()].sort((a,b)=>b.length-a.length);
  console.log('Exposed casting joins 55–128°, mm',bin.name,
    {total:+bin.total.toFixed(1),edges:+bin.edges.toFixed(1),peak:+(ranked[0]?.length??0).toFixed(1),
      tail:+bin.tail.toFixed(2),shoulder:+bin.shoulder.toFixed(2)});
  for(const s of ranked.slice(0,process.argv.includes('--all')?Infinity:5))
    console.log(s.length.toFixed(2),s.example.join(','),s.key);
}
for(const [i,{total,byPair,name}] of bins.entries()){
  assert.ok(bins[i].tail<6.5&&bins[i].shoulder<1.5,name+' tail junctions');
  assert.ok(total<[127,160][i],name+' abrupt joins across the casting');
  for(const {length,key} of byPair.values())
    assert.ok(length<[10,15][i],name+' abrupt '+key+' ('+length.toFixed(1)+' mm)');
}
