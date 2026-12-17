// Build navigation-only triangle lists against the shipped vertices. No
// decimation runs on the visitor's device. Rebuild after a geometry bake.
import * as T from 'three'
import {MeshoptEncoder as codec} from 'meshoptimizer/encoder'
import {MeshoptSimplifier as reduce} from 'meshoptimizer/simplifier'
import {readFileSync,writeFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {unpack} from '../src/instrument/model.mjs'
import {rank,drawer} from '../src/instrument/rank.mjs'

await Promise.all([codec.ready,reduce.ready])
const {keys,geometries,shade}=await unpack(()=>{},path=>new Response(readFileSync('assets/'+path)))
const scene=new T.Scene(),material=new T.MeshBasicMaterial()
rank(scene,material,keys,shade)
scene.add(drawer(keys,material,shade))
for(const [name,g] of Object.entries(geometries)){
  const m=new T.Mesh(g,material)
  m.name=name
  scene.add(m)
}
const list=[],blocks=[]
for(const mesh of scene.children){
  const g=mesh.geometry,name=mesh.name,p=g.attributes.position.array
  const source=Uint32Array.from(g.index.array)
  if((source.length<3000&&!mesh.isInstancedMesh)||name==='action Spring')continue
  // Keep every exterior surface and every played key at full detail.
  if(!mesh.isInstancedMesh&&!['Rails','Key sticks','Action frame','spruce','wrest-left','wrest-right','bridge','tail','guide'].includes(name))continue
  const goal=3*Math.ceil(source.length/3*(mesh.isInstancedMesh ? .19 : .07))
  // Pin coils and hinge hardware share meshes with large cast surfaces.
  // Preserve the plate apertures, wood grain boundaries and the soundboard.
  const protect=new Uint8Array(p.length/3)
  const tags=g.attributes.tags
  for(let i=0;i<protect.length;i++){
    const family=tags.getY(i)
    if([15,63,64,65,66,68,72,80].includes(family))protect[i]=1
  }
  const [index]=mesh.isInstancedMesh
    ?reduce.simplifySloppy(source,p,3,null,goal,.006)
    :reduce.simplifyWithAttributes(source,p,3,g.attributes.normal.array,3,
      [.001,.001,.001],protect,goal,.0004,['ErrorAbsolute','Prune','Permissive'])
  if(!index.length||index.length>.8*source.length)continue
  const bytes=codec.encodeIndexBuffer(new Uint8Array(index.buffer,index.byteOffset,index.byteLength),index.length,4)
  list.push([name,p.length/3,source.length,index.length,bytes.length])
  blocks.push(bytes)
}
const header=Buffer.from(JSON.stringify(list)),length=Buffer.alloc(4)
length.writeUInt32LE(header.length)
writeFileSync('assets/instrument/motion.bin',gzipSync(Buffer.concat([length,header,...blocks]),{level:9}))
console.log('Motion geometry:',list.length,'parts')
