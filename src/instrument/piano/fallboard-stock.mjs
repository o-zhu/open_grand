// A single lacquered section through the moving cover. Each end has
// two blind holes. Keep the face normal exactly planar up to
// the cove so the reflected keyboard does not bend at every bevel.
import * as T from 'three';
import {repairTriangulation} from './triangulation.mjs';
import {facePoint,faceDepth,backDepth,heel,crown,lip,overhang,endZ,fixingV,fixingU} from './fallboard-plan.mjs';

const {PI,cos,sin}=Math;
const relief=.031,run=.018,width=.00575,steps=16;
function profile(){
  const line=[];
  const point=(x,y,t)=>line.push({x,y,nx:cos(t),ny:sin(t)});
  const arc=(x,y,r,start,n=12,turn=1)=>{
    for(let i=0;i<=n;i++){
      const a=PI*.5*(start+turn*i/n);
      point(x+turn*r*cos(a),y+turn*r*sin(a),a);
    }
  };
  const f=faceDepth,b=backDepth,h=heel,t=crown,l=t-lip,s=overhang;
  arc(f+.00145,h+.00145,.00145,2);
  arc(b-.0036,h+.0036,.0036,3);
  const lower=line.length;
  for(let k=0;k<=steps;k++)point(b,relief+run*k/steps,0);
  // A rolled outer nose spans the turn onto the lip, appreciably
  // larger than the small cove on the front.
  arc(b-.022,t-.022,.022,0,28);
  arc(s+.00452,t-.00452,.00452,1,16);
  arc(s+.00452,l+.00452,.00452,2,16);
  // A small quirk on the underside of the roll, then the smooth
  // hollow up against the front face.
  point(s+.0072,l,-PI/2);
  for(let i=1;i<=12;i++){
    const p=i/12;
    point(s+.0072+.0048*p,l+.0013*p*p*(3-2*p),
      Math.atan(.0013*6*p*(1-p)/.0048)-PI/2);
  }
  arc(f-.009,l+.0013-.009,.009,-1,16,-1);
  for(let k=steps;k>=0;k--)point(f,relief+run*k/steps,PI);
  return {path:line,lower};
}

export function coverStock(){
  const {path,lower}=profile();
  const p=[],n=[],tri=[];
  function add(x,y,z,nx,ny,nz){
    p.push(x,y,z);n.push(nx,ny,nz);
    return p.length/3-1;
  }
  function wall(a,b,reverse=false){
    for(let j=0;j<a.length;j++){
      const k=(j+1)%a.length;
      if(reverse)tri.push(a[j],b[k],a[k],a[j],b[j],b[k]);
      else tri.push(a[j],a[k],b[k],a[j],b[k],b[j]);
    }
  }
  // Six parallel outlines around each end soften the transition
  // to end grain without disturbing the profile along the span.
  const radius=.00086;
  const ring=(s,a)=>path.map(({x,y,nx,ny})=>{
    const d=radius*(1-cos(a));
    // Only the heel needs to step inboard for the brass. Carry the
    // full span out to a 2.4 mm running gap along the nose and face.
    const t=T.MathUtils.clamp((y-relief)/run,0,1);
    const ext=width*t*t*(3-2*t),slope=width*6*t*(1-t)/run;
    const normal=new T.Vector3(nx*cos(a),ny*cos(a)-slope*sin(a),s*sin(a)).normalize();
    return add(x-d*nx,y-d*ny,s*(endZ+ext-radius+radius*sin(a)),...normal);
  });
  const first=ring(-1,0),last=ring(1,0);
  wall(first,last);
  for(const s of [-1,1]){
    let rim=s<0?first:last;
    for(let k=1;k<=6;k++){
      const next=ring(s,k*PI/12);
      wall(rim,next,s<0);rim=next;
    }
    const xy=i=>new T.Vector2(p[i*3],p[i*3+1]);
    const bore=(u,r,d,tilt=0)=>Array.from({length:28},(_,j)=>{
      const a=PI*j/14,x=cos(a),y=sin(a);
      return add(fixingV+r*x,u+r*y,s*(endZ-d),-x*cos(tilt),-y*cos(tilt),s*sin(tilt));
    });
    const holes=fixingU.map(u=>bore(u,.00168,0,PI/2));
    function cap(boundary,drill=[]){
      const ids=[...boundary,...drill.flat()];
      const faces=T.ShapeUtils.triangulateShape(boundary.map(xy),drill.map(h=>h.map(xy)));
      const plan=ids.map(i=>new T.Vector2(...facePoint(Math.fround(p[3*i+1]),Math.fround(p[3*i]))));
      repairTriangulation(plan,faces);
      for(const [a,b,c] of faces)
        tri.push(ids[a],ids[s>0?b:c],ids[s>0?c:b]);
    }
    cap([rim.at(-1),...rim.slice(0,lower+1)],holes);
    for(let j=0;j<steps;j++){
      const a=rim[lower+j],b=rim[lower+j+1],c=rim.at(-2-j),d=rim.at(-1-j);
      if(s>0)tri.push(a,b,c,a,c,d);
      else tri.push(a,c,b,a,d,c);
    }
    cap(rim.slice(lower+steps,rim.length-steps));
    for(const [j,u] of fixingU.entries()){
      let edge=holes[j];
      for(const [r,d,t] of [[.00150,.000045,1.05],[.00138,.00015,.58],[.00132,.00031,.16],
        [.00132,.0006,0],[.00132,.011,0]]){
        const next=bore(u,r,d,t);
        wall(edge,next,s<0);edge=next;
      }
      const centre=add(fixingV,u,s*(endZ-.011),0,0,s);
      const cap=bore(u,.00132,.011,PI/2);
      for(const [i,a] of cap.entries()){
        const b=cap[(i+1)%cap.length];
        tri.push(centre,s>0?a:b,s>0?b:a);
      }
    }
  }
  const stock=new T.BufferGeometry();
  stock.setAttribute('position',new T.Float32BufferAttribute(p,3));
  stock.setAttribute('normal',new T.Float32BufferAttribute(n,3));
  stock.setIndex(tri);
  return stock;
}
