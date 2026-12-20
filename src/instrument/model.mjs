import * as T from 'three';
import {MeshoptDecoder as codec} from 'meshoptimizer/decoder';

async function read(path,load) {
  const response=await (load?load('./instrument/'+path):fetch('./instrument/'+path));
  if(!response.ok)throw Error('Instrument data unavailable ('+response.status+')');
  const data=new Response(response.body.pipeThrough(new DecompressionStream('gzip')));
  return new Uint8Array(await data.arrayBuffer());
}

export async function unpack(progress,load,start){
  const [data,light,shade]=await Promise.all([read('grand.bin',load),read('light.bin',load),
    read('rank.bin',load),codec.ready]);
  progress(.5);
  const size=new DataView(data.buffer).getUint32(0,true);
  const {materials,keys,plugs,wireSize:[samples,wires],deskSize}=JSON.parse(new TextDecoder().decode(data.subarray(4,4+size)));
  const pixels=1536*896,offset=pixels*8+samples*wires;
  if(wires!==243||light.length!==offset+deskSize.reduce((v,n)=>v*n,1))throw Error('Inconsistent instrument lighting');
  const pending=start?.(data,keys);
  // Release the eight source planes once interleaved. A subarray for
  // either small texture would pin the entire inflated atlas in RAM.
  const deskLight=new T.Data3DTexture(light.slice(offset),...deskSize);
  deskLight.format=T.RedFormat;
  deskLight.magFilter=deskLight.minFilter=T.LinearFilter;
  deskLight.needsUpdate=true;
  const wireLight=new T.DataTexture(light.slice(pixels*8,offset),samples,wires,T.RedFormat);
  wireLight.magFilter=wireLight.minFilter=T.LinearFilter;
  wireLight.needsUpdate=true;
  function atlas(first){
    const maps=new Uint8Array(pixels*4);
    const start=first*pixels;
    for(let j=0;j<pixels;j++){
      const i=j*4,k=start+j;
      maps[i]=light[k];maps[i+1]=light[k+pixels];
      maps[i+2]=light[k+2*pixels];maps[i+3]=light[k+3*pixels];
    }
    const t=new T.DataTexture(maps,1536,896,T.RGBAFormat);
    t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;
    t.generateMipmaps=true;t.needsUpdate=true;
    return t;
  }
  const ambient=atlas(0),timber=atlas(4);
  const [packed,action]=pending?await pending:[];
  // A failed job may already own the sole copy of the packed bytes.
  // A renderer supplies an assembly callback and builds a material map.
  // Construction tools that read the model alone need expanded attributes.
  const geometries=packed||decodeMeshes(data.byteLength?data:await read('grand.bin',load),!!start);
  return {geometries,materials,ambient,timber,keys,shade,wireLight,deskLight,plugs:new Float32Array(plugs),action};
}

export function decodeMeshes(data,compact=false){
  const size=new DataView(data.buffer).getUint32(0,true);
  const {materials,parts}=JSON.parse(new TextDecoder().decode(data.subarray(4,4+size)));
  if(compact&&materials.some(m=>!Number.isInteger(m[3])||m[3]<0||m[3]>65535))
    throw Error('Invalid material family');
  let i=size+4;
  const geometries={};
  const palette=compact?null:materials.map(([hex,rough,metal,family])=>[...new T.Color(hex).toArray(),rough,metal,family]);
  for(const {name,n,faces,lengths} of parts){
    const [pp,nn,aa,ff]=lengths.map(len=>data.subarray(i,(i+=len)));
    const coords=new Int32Array(n*3),normal=new Int16Array(n*2),objects=new Uint8Array(n*4),index=n<=65535?new Uint16Array(faces*3):new Uint32Array(faces*3);
    codec.decodeVertexBuffer(new Uint8Array(coords.buffer),n,12,pp);
    codec.decodeVertexBuffer(new Uint8Array(normal.buffer),n,4,nn);
    codec.decodeVertexBuffer(objects,n,4,aa);
    codec.decodeIndexBuffer(new Uint8Array(index.buffer),faces*3,index.BYTES_PER_ELEMENT,ff);
    const p=new Float32Array(n*3),nv=new Float32Array(n*3);
    const tags=compact?new Uint16Array(n*4):new Float32Array(n*4);
    const finish=compact?null:new Float32Array(n*4);
    for(let j=0;j<n;j++) {
      const k=j*3,t=j*4;
      p[k]=coords[k]*1e-5;p[k+1]=coords[k+1]*1e-5;p[k+2]=coords[k+2]*1e-5;
      const x=normal[j*2]/2047,y=normal[j*2+1]/2047,z=1-Math.abs(x)-Math.abs(y);
      const a=z<0?(1-Math.abs(y))*(x<0?-1:1):x,b0=z<0?(1-Math.abs(x))*(y<0?-1:1):y;
      const len=1/Math.sqrt(a*a+b0*b0+z*z);
      nv[k]=a*len;nv[k+1]=b0*len;nv[k+2]=z*len;
      if(compact){
        tags[t]=256+objects[t];tags[t+1]=materials[objects[t]][3];
        tags[t+2]=objects[t+3];tags[t+3]=objects[t+1]*128+objects[t+2];
        continue;
      }
      const material=palette[objects[t]];
      finish[t]=material[0];finish[t+1]=material[1];finish[t+2]=material[2];finish[t+3]=material[3];
      tags[t]=material[4];tags[t+1]=material[5];tags[t+2]=objects[t+3]/255;tags[t+3]=objects[t+1]*128+objects[t+2];
    }
    const geo=new T.BufferGeometry();
    for(const [attr,a,stride] of [['position',p,3],['normal',nv,3],['tags',tags,4]]){
      geo.setAttribute(attr,new T.BufferAttribute(a,stride));
    }
    // Both shader inputs may alias one vertex buffer. Other assemblies
    // still supply distinct, full-precision per-vertex finish records.
    geo.setAttribute('finish',compact?geo.attributes.tags:new T.BufferAttribute(finish,4));
    geo.setIndex(new T.BufferAttribute(index,1));
    geo.computeBoundingSphere();
    geometries[name]=geo;
  }
  return geometries;
}

// Reuse the exact vertices and lighting. Only the list of distant interior
// triangles changes. Picking and still frames always use the full geometry.
export async function navigationMeshes(scene){
  const data=await read('motion.bin')
  const n=new DataView(data.buffer).getUint32(0,true)
  const list=JSON.parse(new TextDecoder().decode(data.subarray(4,4+n)))
  const meshes=[]
  let pos=4+n
  for(const [name,vertices,original,count,length] of list){
    const object=scene.getObjectByName(name),full=object?.geometry
    if(!full||full.attributes.position.count!==vertices||full.index.count!==original)
      throw Error('Outdated navigation mesh: '+name)
    const index=new Uint32Array(count)
    codec.decodeIndexBuffer(new Uint8Array(index.buffer),count,4,data.subarray(pos,pos+length))
    pos+=length
    const light=new T.BufferGeometry()
    for(const [key,attr] of Object.entries(full.attributes))light.setAttribute(key,attr)
    light.setIndex(new T.BufferAttribute(index,1))
    light.boundingSphere=full.boundingSphere
    meshes.push({object,full,light})
  }
  return {
    use(moving){for(const m of meshes)m.object.geometry=moving?m.light:m.full},
    dispose(){for(const m of meshes)m.light.dispose()}
  }
}
