// Low tenor waste felt, in mm in the plate frame. The overhead view
// shows the same alternating wires across both diagonals, then a straight
// strip under the wire pairs at the six pins. The hidden turns, edge roll
// and amount of compression are inferred.
import * as T from 'three';
import { part } from './parts.mjs';

const {lerp}=T.MathUtils;
const half=7.36,h=.86,roll=.26;
const turns=[[2355,-529],[2408,-453],[2447,-542.4],[2491,-441],[2489,-561]];
const profile=[];
for(let j=0;j<4;j++){
  const u=(j<2?1:-1)*(half-roll),v=(j===0||j===3?1:-1)*(h-roll);
  for(let k=0;k<=3;k++){
    const a=Math.PI/2*(1-j-k/3);
    profile.push([u+roll*Math.cos(a),v+roll*Math.sin(a)]);
  }
  if(j%2)for(const f of [.5,0,-.5])profile.push([u*f,Math.sign(v)*h]);
}

// A section across the strip follows its wire in plan and elevation.
// Number by physical wire, even when the cloth goes back the other way.
function pass(cords,i){
  const [x,z]=turns[i],dx=turns[i+1][0]-x,dz=turns[i+1][1]-z;
  const rows=cords.map(({pin,T:end,r},j)=>{
    const [a,b,c]=pin.map(v=>1000*v);
    const slope=(1000*end[2]-c)/(1000*end[0]-a),fall=(1000*end[1]-b)/(1000*end[0]-a);
    const t=(c+slope*(x-a)-z)/(dz-slope*dx);
    const u=x+dx*t;
    const high=i!==3&&(j===0||j%2===1)&&!(i===0&&j>=9);
    let y=b+(u-a)*fall+(high?1:-1)*(h+1000*r*.82);
    // At a doubled corner one limb rests against the other. Tuck
    // the free pin-side strip beneath the last rise through the wires.
    if(i===0&&j===10)y-=1.8;
    if(i===1&&j<=1)y+=1.82;
    if(i===3&&j===10)y-=1.8;
    return {x:u,y,z:z+t*dz,slope,fall};
  });
  if(dz<0)rows.reverse();
  return rows;
}
const end=(p,[x,z],drop)=>({...p,x,z,y:p.y+(x-p.x)*p.fall-drop});

export function tailFelt(g,m,cords){
  const paths=[0,1,2,3].map(i=>pass(cords,i));
  // The two lips share a fold axis. Leave a small inner radius even
  // where the wool turns back on itself above the first pair.
  for(let i=0;i<3;i++){
    const a=end(paths[i].at(-1),turns[i+1],.19);
    const b=end(paths[i+1][0],turns[i+1],.19);
    const open=i===1?.42:.24;
    a.y+=(i===1?1:-1)*open;
    b.y-=(i===1?1:-1)*open;
    a.lip=b.lip=i===1?-1:1;
    paths[i].push(a);
    paths[i+1].unshift(b);
  }
  paths[0].unshift(end(paths[0][0],turns[0],.52));
  paths[3].push(end(paths[3].at(-1),turns[4],1.32));
  const pos=[],tri=[],n=profile.length;
  function section(p,dir,angle=0,radius=0){
    const offset=pos.length/3;
    for(const [u,v] of profile){
      // The middle of the fold projects a little farther than the
      // free edges. Ease both edges back over the last unsupported span.
      const reach=dir*(Math.abs(radius)-v*Math.sign(radius)*dir)*Math.sin(angle)
        -(p.lip||0)*1.55*(u/half)**2;
      const x=u-p.slope*reach;
      pos.push((p.x+x)*.001,(p.y+p.fall*x+v*dir*Math.cos(angle)
        +radius*(1-Math.cos(angle)))*.001,(p.z+u*p.slope+reach)*.001);
    }
    if(offset)for(let j=0;j<n;j++){
      const a=offset+j,b=offset+(j+1)%n;
      tri.push(a-n,a,b,a-n,b,b-n);
    }
  }
  for(const [i,rows] of paths.entries()){
    const dir=i%2?-1:1;
    if(!i)section(rows[0],dir);
    for(let j=1;j<rows.length;j++){
      const a=rows[j-1],b=rows[j];
      const steps=Math.max(6,Math.ceil(Math.abs(b.z-a.z)/1.5));
      for(let k=1;k<=steps;k++){
        const t=k/steps,f=t*t*(3-2*t);
        // Approach the fold normal to its axis on both lips.
        const lip=(a.lip||0)*(1-f)+(b.lip||0)*f;
        const blend=a.lip?-t*(1-t)**2:b.lip?t*t*(1-t):0;
        const x=lerp(a.x,b.x,t)+blend*(b.x-a.x+a.slope*(b.z-a.z));
        const sag=.001*(b.z-a.z)**2*Math.sin(Math.PI*t)**2;
        section({x,lip,z:lerp(a.z,b.z,t),slope:lerp(a.slope,b.slope,f),fall:lerp(a.fall,b.fall,f),
          y:lerp(a.y+a.fall*(x-a.x),b.y+b.fall*(x-b.x),f)-sag},dir);
      }
    }
    if(i===3)break;
    const p=rows.at(-1),q=paths[i+1][0];
    for(let k=1;k<=12;k++)section(p,dir,k*Math.PI/12,(q.y-p.y)/2);
  }
  const count=pos.length/3;
  for(const offset of [0,count-n]){
    const start=pos.length/3;
    pos.push(...pos.slice(3*offset,3*(offset+n)));
    for(let j=0;j<3;j++)pos.push((pos[3*offset+j]+pos[3*(offset+n/2)+j])*.5);
    for(let i=0;i<n;i++){
      const a=start+i,b=start+(i+1)%n;
      tri.push(start+n,offset?b:a,offset?a:b);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setIndex(tri);
  geo.computeVertexNormals();
  const felt=part(g,geo,m);
  felt.userData.sections=count/n;
  felt.name='Tail felt';
}
