import * as T from 'three';
import {MeshoptDecoder as codec} from 'meshoptimizer/decoder';

async function read(path,load) {
  const response=await (load?load('./instrument/'+path):fetch('./instrument/'+path));
  if(!response.ok)throw Error('Instrument data unavailable ('+response.status+')');
  const data=new Response(response.body.pipeThrough(new DecompressionStream('gzip')));
  return new Uint8Array(await data.arrayBuffer());
}

export async function unpack(progress,load){
  const [data,light,shade]=await Promise.all([read('grand.bin',load),read('light.bin',load),
    read('rank.bin',load),codec.ready]);
  progress(.5);
  const size=new DataView(data.buffer).getUint32(0,true);
  const {materials,parts,keys,plugs,wireSize:[samples,wires],deskSize}=JSON.parse(new TextDecoder().decode(data.subarray(4,4+size)));
  const pixels=1536*896,offset=pixels*8+samples*wires;
  if(wires!==243||light.length!==offset+deskSize.reduce((v,n)=>v*n,1))throw Error('Inconsistent instrument lighting');
  const deskLight=new T.Data3DTexture(light.subarray(offset),...deskSize);
  deskLight.format=T.RedFormat;
  deskLight.magFilter=deskLight.minFilter=T.LinearFilter;
  deskLight.needsUpdate=true;
  const wireLight=new T.DataTexture(light.subarray(pixels*8,offset),samples,wires,T.RedFormat);
  wireLight.magFilter=wireLight.minFilter=T.LinearFilter;
  wireLight.needsUpdate=true;
  function atlas(first){
    const maps=new Uint8Array(pixels*4);
    for(let c=0;c<4;c++)for(let j=0;j<pixels;j++)maps[j*4+c]=light[(first+c)*pixels+j];
    const t=new T.DataTexture(maps,1536,896,T.RGBAFormat);
    t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;
    t.generateMipmaps=true;t.needsUpdate=true;
    return t;
  }
  const ambient=atlas(0),timber=atlas(4);
  let i=size+4;
  const geometries={};
  const palette=materials.map(([hex,rough,metal,family])=>[...new T.Color(hex).toArray(),rough,metal,family]);
  for(const {name,n,faces,lengths} of parts){
    const [pp,nn,aa,ff]=lengths.map(len=>data.subarray(i,(i+=len)));
    const coords=new Int32Array(n*3),normal=new Int16Array(n*2),objects=new Uint8Array(n*4),index=new Uint32Array(faces*3);
    codec.decodeVertexBuffer(new Uint8Array(coords.buffer),n,12,pp);
    codec.decodeVertexBuffer(new Uint8Array(normal.buffer),n,4,nn);
    codec.decodeVertexBuffer(objects,n,4,aa);
    codec.decodeIndexBuffer(new Uint8Array(index.buffer),faces*3,4,ff);
    const p=new Float32Array(n*3),nv=new Float32Array(n*3),finish=new Float32Array(n*4),tags=new Float32Array(n*4);
    for(let j=0;j<n;j++) {
      const k=j*3,t=j*4;
      const [r,g,b,rough,metal,type]=palette[objects[t]];
      p[k]=coords[k]*1e-5;p[k+1]=coords[k+1]*1e-5;p[k+2]=coords[k+2]*1e-5;
      const x=normal[j*2]/2047,y=normal[j*2+1]/2047,z=1-Math.abs(x)-Math.abs(y);
      const a=z<0?(1-Math.abs(y))*(x<0?-1:1):x,b0=z<0?(1-Math.abs(x))*(y<0?-1:1):y;
      const len=1/Math.sqrt(a*a+b0*b0+z*z);
      nv[k]=a*len;nv[k+1]=b0*len;nv[k+2]=z*len;
      finish[t]=r;finish[t+1]=g;finish[t+2]=b;finish[t+3]=rough;
      tags[t]=metal;tags[t+1]=type;tags[t+2]=objects[t+3]/255;tags[t+3]=objects[t+1]*128+objects[t+2];
    }
    const geo=new T.BufferGeometry();
    for(const [attr,a,stride] of [['position',p,3],['normal',nv,3],['finish',finish,4],['tags',tags,4]]){
      geo.setAttribute(attr,new T.BufferAttribute(a,stride));
    }
    geo.setIndex(new T.BufferAttribute(index,1));
    geo.computeBoundingSphere();
    geometries[name]=geo;
  }
  return {geometries,ambient,timber,keys,shade,wireLight,deskLight,plugs:new Float32Array(plugs)};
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
