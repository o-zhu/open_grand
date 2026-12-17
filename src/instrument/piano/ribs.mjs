// Quarter-sawn stock, cut across the board grain. Coordinates in metres.
// X runs along a rib. Y = 0 is its full-width glue face on the Sitka panel.
import * as T from 'three'
import {part} from './parts.mjs'
import {crown} from './board-plan.mjs'

const { PI,sin,cos,min }=Math
const vector=(...xyz)=>new T.Vector3(...xyz)

// Use the plate model's end depth, full depth and length of runout. The
// visible cut leaves a thin landing and a steeper hand-planed transition.
// The bending model uses the same runout polynomial and sine blend.
function section(width,height,taper,s) {
  const t=min(s,1-s)/taper
  const reach=.08*sin(min(t,1)*PI/2)+.92*T.MathUtils.smootherstep(t,.21,.91)
  const h=height*(.22+.78*reach)
  const w=width/2, crown=.00045+.00034*reach
  const r=min(.0052,w*.43,h*.34),side=w-.00067
  const half=[[0,w],[-h+r+crown,side]]
  // Broad eased arrises on the back and a much shallower camber between them.
  for(let k=1;k<=6;k++){
    const theta=PI*k/12
    half.push([-h+crown+r*(1-sin(theta)),side-r+r*cos(theta)])
  }
  half.push([-h+crown*.25,(side-r)/2])
  return [...half.map(([y,z])=>[y,-z]),[-h,0],...half.reverse()]
}

function cut(length,width,height){
  const taper=min(.195/length,.295)
  const end=[0,.06,.14,.21,.26,.31,.36,.41,.46,.51,.56,.61,.66,.71,.76,.81,.86,.91,1]
    .map(t=>t*taper)
  const middle=Array.from({length:27},(_,i)=>taper+(1-2*taper)*(i+1)/28)
  const stations=[...end,...middle,...end.map(t=>1-t).reverse()]
  const grid=stations.map(s=>section(width,height,taper,s).map(([y,z])=>vector((s-.5)*length,y,z)))
  const p=[],n=[],idx=[]
  const last=grid.length-1,m=grid[0].length
  function vertex(point,normal){
    p.push(...point);n.push(...normal)
    return p.length/3-1
  }
  function strip(a,b,c,d){idx.push(a,b,c,a,c,d)}
  function tangent(list,i){
    const v=list[i]
    if(!i)return list[1].clone().sub(v)
    if(i===list.length-1)return v.clone().sub(list[i-1])
    return v.clone().sub(list[i-1]).normalize().add(list[i+1].clone().sub(v).normalize())
  }
  const columns=grid[0].map((_,j)=>grid.map(r=>r[j]))
  for(const [i,row] of grid.entries()){
    for(const [j,v] of row.entries()){
      const dx=tangent(columns[j],i)
      const k=vertex(v,dx.cross(tangent(row,j)).normalize())
      if(i&&j)strip(k-m-1,k-1,k,k-m)
    }
  }
  const up=vector(0,1,0)
  for(const [i,row] of grid.entries()){
    const k=vertex(row.at(-1),up)
    vertex(row[0],up)
    if(i)strip(k-2,k,k+1,k-1)
  }
  for(const i of [0,last]){
    const row=grid[i],normal=vector(i?1:-1,0,0)
    const c=vertex(vector(row[0].x,-height*.2,0),normal)
    for(const v of row)vertex(v,normal)
    for(let j=0;j<m;j++){
      const a=c+1+j,b=c+1+(j+1)%m
      idx.push(c,i?b:a,i?a:b)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3))
  geo.setAttribute('normal',new T.Float32BufferAttribute(n,3))
  geo.setIndex(idx)
  return geo
}

export function rib(parent,wood,number,[x,z],[u,v],width,y) {
  const length=Math.hypot(u-x,v-z),height=.025
  const mesh=part(parent,cut(length,width,height),wood,(x+u)/2,y,(z+v)/2)
  mesh.name='Soundboard rib '+number
  mesh.rotation.y=-Math.atan2(v-z,u-x)
  // Bend the glue face and the planed back together. Transform the
  // section normals with the inverse transpose of this small shear.
  const {position:P,normal:N}=mesh.geometry.attributes
  const c=(u-x)/length,s=(v-z)/length
  const lift=(a,b)=>crown(mesh.position.x+c*a-s*b,mesh.position.z+s*a+c*b)
  const n=vector(),h=.0005
  for(let i=0;i<P.count;i++){
    const A=P.getX(i),B=P.getZ(i)
    P.setY(i,P.getY(i)+lift(A,B))
    n.fromBufferAttribute(N,i)
    n.x-=n.y*(lift(A+h,B)-lift(A-h,B))/(2*h)
    n.z-=n.y*(lift(A,B+h)-lift(A,B-h))/(2*h)
    N.setXYZ(i,...n.normalize())
  }
  mesh.userData={sawn:true,rib:{length,width,height}}
  return mesh
}
