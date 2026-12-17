// Vertical interval estimate in mm. Every direct harp mesh contributes
// the span between its first and last sampled surface. Union at every
// independent X/Z position, so shoulders do not double-count the plate.
import * as T from 'three'
import {buildPiano} from '../src/instrument/piano.mjs'
const piano=buildPiano();piano.updateMatrixWorld(true)
const objects=piano.getObjectByName('Scale and plate').children.filter(o=>o.isMesh)
const step=Number(process.argv[2]||1),sx=.4217,sz=.3784;
if(!Number.isFinite(step)||step<.25||step>4)throw Error('Use a grid spacing between 0.25 and 4 mm')
const W=Math.ceil(2600/step),H=Math.ceil(1520/step),stride=128;
const parts=objects.filter(o=>o.material?.userData.kind==='harp').map(o=>{
  const pos=o.geometry.attributes.position,index=o.geometry.index;
  const v=Array.from({length:pos.count},(_,i)=>{
    const {x,y,z}=new T.Vector3().fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld).multiplyScalar(1000)
    return [(x-180)/step-sx,y,(z+760)/step-sz];
  });
  const triangles=[]
  const get=i=>v[index?index.getX(i):i];
  for(let i=0;i<(index?.count??pos.count);i+=3){
    const [x,y,z]=get(i),[u,v,w]=get(i+1),[a,b,c]=get(i+2);
    const lo=Math.ceil(Math.min(x,u,a)),hi=Math.floor(Math.max(x,u,a));
    const first=Math.ceil(Math.min(z,w,c)),last=Math.floor(Math.max(z,w,c));
    if(lo>hi||first>last)continue;
    const det=(u-x)*(c-z)-(w-z)*(a-x);
    if(Math.abs(det)<1e-10)continue;
    triangles.push({x,y,z,lo,hi,first,last,ax:(c-z)/det,az:(x-a)/det,ay:v-y,bx:(z-w)/det,bz:(u-x)/det,by:b-y})
  }
  return {name:o.name,triangles,volume:0}
})
// The sole and its two perforated flats form a single skin.
const joined=parts.filter(o=>/^(Wrestplank casting|Main pin bed|Raised bass bed)$/.test(o.name))
joined[0].triangles=joined.flatMap(o=>o.triangles)
for (const part of joined.slice(1))part.triangles=[]
let volume=0;
for(let band=0;band<H;band+=stride){
 const entries=new Array(stride*W),min=new Float64Array(stride*W),max=new Float64Array(stride*W),touched=[];
 for(const o of parts){
   for(const t of o.triangles){
    if(t.last<band||t.first>=band+stride)continue;
    for(let j=Math.max(t.first,band);j<=Math.min(t.last,band+stride-1);j++)for(let i=t.lo;i<=t.hi;i++){
       const r=(i-t.x)*t.ax+(j-t.z)*t.az,s=(i-t.x)*t.bx+(j-t.z)*t.bz;
       if(r<0||s<0||r+s>1)continue;
       const h=t.y+r*t.ay+s*t.by,k=(j-band)*W+i;
       if(!min[k]){min[k]=h;max[k]=h;touched.push(k)}
       else {if(h<min[k])min[k]=h;if(h>max[k])max[k]=h}
    }
   }
   for(const k of touched){
     if(max[k]>min[k]){
       (entries[k]??=[]).push(min[k],max[k]);
       o.volume+=max[k]-min[k];
     }
     min[k]=0;max[k]=0;
   }
   touched.length=0;
 }
 for(const row of entries)if(row){
   let n=0;
   for(let i=0;i<row.length;i+=2){
    let a=row[i],b=row[i+1];
    for(let k=0;k<n;){
      if(a>row[k+1]||b<row[k]){k+=2;continue}
      a=Math.min(row[k],a);b=Math.max(row[k+1],b);
      n-=2;row[k]=row[n];row[k+1]=row[n+1];
    }
    row[n++]=a;row[n++]=b;
   }
   for(let i=0;i<n;i+=2)volume+=row[i+1]-row[i];
 }
}
const scale=1e-6*step**2;
for(const [name,sum] of Object.entries(parts.reduce((a,o)=>{a[o.name]=(a[o.name]??0)+o.volume*scale;return a},{})))if(sum>.12)console.log(name,sum.toFixed(3),'L')
console.log({step,parts:parts.length,L:volume*scale,asGreyIronKg:volume*scale*7.15})
