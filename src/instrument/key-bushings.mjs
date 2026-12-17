// Pockets in the keys and their two cloth guides. Shop dimensions are in
// millimetres. The packed playing surfaces have a separate, metre datum.
import * as T from 'three';

export const frontRadius=.131*25.4/2,balanceRadius=.146*25.4/2;
const clothDepth=3*25.4/16;
const front={x:5.8,z:2.80,gap:frontRadius+.10};
const balance={x:4.75,z:2.90,gap:balanceRadius+.09};

// All horizontal perimeters run counterclockwise in X,Z. Keep independent
// normals on the end grain, the sawn sides and the faces of the bushing.
function patch(){
  const points=[],indices=[];
  function face(outer,hole=[],top=false){
    const map=row=>row.map(([x,,z])=>new T.Vector2(x,z));
    const offset=points.length/3;
    for(const p of [...outer,...hole])points.push(...p);
    for(const [a,b,c]of T.ShapeUtils.triangulateShape(map(outer),hole.length?[map(hole)]:[]))
      indices.push(offset+a,offset+(top?c:b),offset+(top?b:c));
  }
  function quad(a,b,c,d){
    const k=points.length/3;
    points.push(...a,...b,...c,...d);
    indices.push(k,k+1,k+2,k,k+2,k+3);
  }
  function walls(low,high){
    for(let i=0;i<low.length;i++){
      const j=(i+1)%low.length;
      quad(low[i],low[j],high[j],high[i]);
    }
  }
  function geometry(){
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
    geo.setIndex(indices);geo.computeVertexNormals();
    return geo;
  }
  return {face,quad,walls,geometry};
}
const rect=(x,y,z,{x:a,z:b})=>[[x-a,y,z-b],[x+a,y,z-b],[x+a,y,z+b],[x-a,y,z+b]];
const ring=(x,y,z,r)=>Array.from({length:16},(_,i)=>
  [x+r*Math.cos(i*Math.PI/8),y,z+r*Math.sin(i*Math.PI/8)]);

// Replace the underside of a natural or sharp. The pocket has a solid roof
// below the covering. Prepend the new triangles to the spruce material group.
export function frontPocket(geo,outline,x,y,z){
  const cut=patch();
  const slot=h=>rect(x,y+h*.001,z,{x:front.x*.001,z:front.z*.001});
  const mouth=slot(0),roof=slot(21.6);
  cut.face(outline,mouth);
  cut.walls(mouth,roof);
  cut.face(roof);
  const pocket=cut.geometry();
  const p=geo.attributes.position,n=p.count;
  const indices=Array.from(pocket.index.array,i=>n+i);
  for(let k=0;k<(geo.index?.count??n);k+=3){
    const a=geo.index?geo.index.getX(k):k,b=geo.index?geo.index.getX(k+1):k+1,c=geo.index?geo.index.getX(k+2):k+2;
    if([a,b,c].some(j=>Math.abs(p.getY(j)-y)>1e-7))indices.push(a,b,c);
  }
  const change=indices.length-(geo.index?.count??n);
  geo.clearGroups();geo.deleteAttribute('uv');
  for(const name of ['position','normal']){
    const data=[...geo.attributes[name].array,...pocket.attributes[name].array];
    geo.setAttribute(name,new T.Float32BufferAttribute(data,3));
  }
  geo.setIndex(indices);
  return change;
}

// The lower bore just locates the foot of the pin. Ease the throat higher
// up, then open into the longitudinal slot beneath the separate button.
export function balancePocket(x,z,base,top,lower,upper){
  const cut=patch();
  const foot=ring(x,base,z,1.95),throat=ring(x,base+2.5,z,2.09);
  const seat=rect(x,base+2.5,z,balance),opening=rect(x,top,z,balance);
  cut.face(lower,foot);
  cut.walls(foot,throat);
  cut.face(seat,throat,true);
  cut.walls(seat,opening);
  cut.face(upper,opening,true);
  return cut.geometry();
}

// Follow the fan with the outside of the button, but cut parallel to the
// travel of the pin. A skewed slot would bind on the more oblique sticks.
export function keyButton(slope,width){
  const wood=patch();
  const rim=(y,d)=>rect(0,y,0,{x:12-d,z:width-d}).map(([x,h,z])=>[x,h,z+x*slope]);
  const base=rim(0,.25),low=rim(.25,0),high=rim(5.52,0),top=rim(5.77,.25);
  const bottom=rect(0,0,0,balance),opening=rect(0,5.77,0,balance);
  wood.face(base,bottom);
  wood.walls(low,base);wood.walls(high,low);wood.walls(top,high);
  wood.walls(bottom,opening);
  wood.face(top,opening,true);
  return wood.geometry();
}

// A pair of flush-cut strips with a small eased edge at the mouth. The
// front mortise opens downward, the button opens upward.
export function bushing(atFront){
  const {x,z,gap}=atFront?front:balance;
  const pad=patch();
  for(const side of [-1,1]){
    const end=(y,d)=>{
      const half=(z-gap-d)/2;
      return rect(0,y,side*(z-half),{x:x-.09,z:half});
    };
    const lip=end(0,.13),cheek=end(.14,0),inside=end(clothDepth,0);
    pad.face(lip);pad.walls(cheek,lip);pad.walls(inside,cheek);pad.face(inside,[],true);
  }
  const geo=pad.geometry();
  return atFront?geo:geo.rotateX(Math.PI);
}

// Circular bearing in side elevation, pierced vertically for the pin. Use
// matching stations on the wooden crown and its thin cloth covering.
export function archedBearing(inner,outer,half){
  const points=[],indices=[],bore=2;
  const stations=[0,...[1,2,3,4].map(i=>bore*Math.sin(i*Math.PI/8)),
    2.78,3.24,3.55,3.65,4.05,4.39,4.5].filter(x=>x<=outer);
  const rise=(r,x)=>Math.sqrt(Math.max(0,r*r-x*x));
  const row=x=>{
    const lo=rise(inner,x),hi=rise(outer,x),s=rise(bore,x);
    return [[x,lo,s],[x,lo,half],[x,hi,half],[x,hi,s]];
  };
  const xs=[...stations.slice(1).reverse().map(x=>-x),...stations];
  // Pair adjacent sections into smooth strips. Above and below the bore
  // the two halves meet directly. Skip the collapsed edges at each toe.
  for(const sign of [-1,1])for(let k=0;k<4;k++){
    let previous;
    for(const x of xs){
      if(k===3&&Math.abs(x)>bore)continue;
      const edge=row(x),a=edge[k],b=edge[(k+1)%4];
      const i=points.length/3;
      points.push(a[0],a[1],sign*a[2]);
      const j=i+Number(a[1]!==b[1]||a[2]!==b[2]);
      if(i!==j)points.push(b[0],b[1],sign*b[2]);
      if(previous){
        const [u,v]=previous;
        if(i!==j)indices.push(u,sign>0?i:j,sign>0?j:i);
        if(u!==v)indices.push(u,sign>0?j:v,sign>0?v:j);
      }
      previous=[i,j];
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geo.setIndex(indices);geo.computeVertexNormals();
  return geo;
}
