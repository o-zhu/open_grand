// Develop the two flat sides and their key arms in the same plane.
// The roundovers follow the outline in elevation. Merely rescaling the
// section at every change of height tilts the side normals, which bends
// an otherwise straight reflection through the cheek and the leg block.
import * as T from 'three';
import {part} from './parts.mjs';
import {mat} from '../materials.mjs';
import {bends,caseFace} from './case-plan.mjs';
import {waistCatch} from './waist.mjs';

const {sin,cos,PI}=Math;
const split=.733,outer=.7735-caseFace,inner=.066,radius=.007;
const up=new T.Vector3(0,1,0);
const frontLimit=.315;
const height=.986;
// Angle from the outer wall normal to the flat and on to the inside.
// The two ends of the broad horizontal flat must have identical normals.
const roll=[];
for(const inside of [false,true]){
  for(let j=0;j<=10;j++){
    const a=PI*(inside?10-j:j)/20;
    const d=radius*(1-cos(a));
    roll.push({depth:inside?inner-d:outer+d,offset:radius*(1-sin(a)),
      side:(inside?-1:1)*cos(a),face:sin(a)});
  }
}
const last=roll.length-1;

function surface(){
  const p=[],n=[],f=[];
  const geometry=new T.BufferGeometry();
  const v=k=>new T.Vector3().fromArray(p,3*k);
  function point(V,N) {
    const count=p.length/3;
    p.push(...V);n.push(...N);return count;
  }
  function face(a,b,c){
    const normal=v(b).sub(v(a)).cross(v(c).sub(v(a)));
    if(normal.dot(new T.Vector3().fromArray(n,3*a))<0)f.push(a,c,b);
    else f.push(a,b,c);
  }
  function bridge(a,b,c,d){face(a,b,c);face(a,c,d);}
  function join(a,b){
    for(let j=1;j<roll.length;j++)bridge(a[j-1],b[j-1],b[j],a[j]);
  }
  function add(g,material,name){
    geometry.setAttribute('position',new T.Float32BufferAttribute(p,3));
    geometry.setAttribute('normal',new T.Float32BufferAttribute(n,3));
    geometry.setIndex(f);
    return part(g,geometry,material).name=name;
  }
  function copy(s,i){return point(s.v(i),new T.Vector3().fromArray(s.n,3*i));}
  return {point,face,bridge,join,add,copy,v,n};
}

// A closed cheek silhouette except at its straight butt with the long rim.
// Each end of the scoop is tangent to a short flat. The inner radius never
// goes negative even where the profile turns down toward the front stop.
function cheek(){
  const row=[];
  function add(x,y,nx,ny){row.push({x,y,nx,ny});}
  function arc(a,b,c,d,m){
    const curve=new T.CubicBezierCurve(...[a,b,c,d].map(p=>new T.Vector2(...p)));
    for(let i=0;i<=m;i++){
      const {x,y}=curve.getPoint(i/m),t=curve.getTangent(i/m);
      if(i===0)t.copy(curve.v1).sub(curve.v0).normalize();
      if(i===m)t.copy(curve.v3).sub(curve.v2).normalize();
      add(x,y,t.y,-t.x);
    }
  }
  add(split,height,0,1);add(frontLimit,height,0,1);
  arc([.208,.986],[.185,.986],[.177,.977],[.177,.955],16);
  // The key arms meet the outer roll of the shut cover and shield
  // the end blocks from the side. Continue the same bending form all
  // the way to the front, including the easing below the desk rail.
  arc([.177,.89],[.177,.804],[.142,.784],[.064,.784],52);
  arc([.024,.784],[.010,.784],[.001,.775],[.001,.761],22);
  arc([.001,.66],[.001,.646],[.008,.64],[.024,.64],14);
  add(frontLimit,.64,0,-1);add(split,.64,0,-1);
  return row;
}

export function casework(g){
  const ebony=surface(),wood=surface();
  const stock=cheek();
  for(const sign of [-1,1]){
    const rows=stock.map(({x,y,nx,ny})=>roll.map(({depth,offset,side,face})=>
      ebony.point(new T.Vector3(x-offset*nx,y-offset*ny,sign*(.7735-depth)),
        new T.Vector3(face*nx,face*ny,sign*side))));
    for(let i=1;i<rows.length;i++)ebony.join(rows[i-1],rows[i]);
    function panel(target,indices,j){
      const list=indices.map(i=>target===ebony?rows[i][j]:target.copy(ebony,rows[i][j]));
      const border=list.map(k=>{
        const {x,y}=target.v(k);
        return new T.Vector2(x,y);
      });
      for(const [a,b,c] of T.ShapeUtils.triangulateShape(border,[]))target.face(list[a],list[b],list[c]);
    }
    const ids=rows.map((_,i)=>i);
    panel(ebony,ids,0);
    panel(ebony,ids.slice(1,-1),last);
    panel(wood,[0,1,ids.length-2,ids.length-1],last);
  }

  const plan=bends().map(({p,normal})=>({x:p.x,z:p.y,nx:-normal.x,nz:-normal.y}));
  const flat=(x,s)=>({x,z:.7735*s,nx:0,nz:s});
  // Front consoles and rear landing. The small drop is confined to the
  // bottom edge of the single case, below the reflection in each side.
  const path=[flat(split,-1),flat(.815,-1)];
  for(let i=1;i<=24;i++)path.push(flat(.815+.177*i/24,-1));
  for(const x of [1.12,1.42,1.78,2.11,2.39])path.push(flat(x,-1));
  path.push(...plan,flat(split,1));
  let prev;
  for(const {x,z,nx,nz} of path){
    const out=new T.Vector3(nx,0,nz);
    const t=T.MathUtils.clamp((x-.815)/.177,0,1);
    const bottom=.64+.012*t*t*(3-2*t);
    const slope=.012*6*t*(1-t)/.177;
    const along=new T.Vector3(-nz,0,nx);
    const lower=up.clone().negate().addScaledVector(along,-slope*nz).normalize();
    function edge(y,normal){
      return roll.map(({depth,offset,side,face})=>{
        const P=new T.Vector3(x,y,z).addScaledVector(out,-depth);
        // The edge lies on this station, including at the bentside.
        P.y-=offset/normal.y;
        return ebony.point(P,out.clone().multiplyScalar(side).addScaledVector(normal,face));
      });
    }
    const hi=edge(height,up),lo=edge(bottom,lower);
    const a=wood.copy(ebony,hi[last]),b=wood.copy(ebony,lo[last]);
    if(prev){
      ebony.join(prev.hi,hi);ebony.join(prev.lo,lo);
      ebony.bridge(prev.lo[0],prev.hi[0],hi[0],lo[0]);
      wood.bridge(prev.a,prev.b,b,a);
    }
    prev={lo,hi,a,b};
  }
  ebony.add(g,mat('rim'),'Case');
  wood.add(g,mat('veneer'),'Inside rim');
  waistCatch(g);
}
