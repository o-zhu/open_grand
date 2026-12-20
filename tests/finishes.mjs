// Reconstruct the vertex shader's exact palette reads for every packed
// vertex. Compare with the expanded attributes used by construction tools.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Scene} from 'three'
import {unpack} from '../src/instrument/model.mjs'
import {createInstrument} from '../src/instrument/scene.mjs'
import {rank,drawer} from '../src/instrument/rank.mjs'

const load=path=>new Response(readFileSync(new URL('../assets/'+path,import.meta.url)))
const {geometries,keys,shade}=await unpack(()=>{},load)
const expanded=new Scene()
const bank=rank(expanded,null,keys,shade)
expanded.add(drawer(keys,null,shade))
for(const name of ['Rails','Key sticks','Action frame'])geometries[name]=expanded.getObjectByName(name).geometry
const original=globalThis.fetch
let app
try{
  globalThis.fetch=load
  app=await createInstrument({extensions:{has:()=>false},domElement:{clientHeight:742}})
}finally{globalThis.fetch=original}
let vertices=0,saved=0
for(const [name,original] of Object.entries(geometries)){
  const {geometry,material}=app.scene.getObjectByName(name)
  const {width,data}=material.uniforms.materialMap.value.image
  const packed=geometry.attributes.tags
  const {finish,tags}=original.attributes
  assert(packed.array instanceof Uint16Array&&packed===geometry.attributes.finish)
  assert.equal(packed.count,finish.count)
  assert.deepEqual(geometry.index.array,original.index.array)
  for(const attr of ['position','normal'])assert.deepEqual(geometry.attributes[attr].array,original.attributes[attr].array)
  for(let j=0;j<packed.count;j++){
    const i=4*j,p=packed.array,slot=p[i]-256
    if(slot<0||slot>=width||p[i+2]>=width||
       data[4*(width+slot)]!==tags.array[i]||p[i+1]!==tags.array[i+1]||
       data[4*(width+p[i+2])+1]!==tags.array[i+2]||p[i+3]!==tags.array[i+3])
      throw Error(name+' tag mismatch at '+j)
    for(let c=0;c<4;c++)if(data[4*slot+c]!==finish.array[i+c])throw Error(name+' colour mismatch at '+j)
  }
  vertices+=packed.count
  saved+=finish.array.byteLength+tags.array.byteLength-packed.array.byteLength
}
console.log({vertices,attributeBytesSaved:saved})
bank.dispose();app.dispose()
