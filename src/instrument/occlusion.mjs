// The packed action contains three large moving hammer banks. Test one
// volume enclosing their complete travel against the *restored* static
// depth, before any live surface can occlude another one. A negative
// result is useful only for this jitter sample and this exact camera.
import * as T from 'three'

export function hammerOcclusion(gl,scene,live){
  const hammers=scene.children.filter(o=>o.isInstancedMesh&&
    ['action Hammer','action Hammer head','action Bass head'].includes(o.name))
  if(!hammers.length)return null
  const bounds=new T.Box3(new T.Vector3(.39,.74,-.65),new T.Vector3(.65,.895,.68))
  const test=new T.Box3(),size=bounds.getSize(new T.Vector3()).addScalar(.002)
  const probe=new T.Mesh(new T.BoxGeometry(...size.toArray()),
    new T.MeshBasicMaterial({colorWrite:false,depthWrite:false,side:T.DoubleSide}))
  bounds.getCenter(probe.position)
  probe.layers.set(live)
  probe.renderOrder=-.5
  const kind=gl.ANY_SAMPLES_PASSED_CONSERVATIVE
  let running=false,active
  probe.onBeforeRender=()=>{
    const query=gl.createQuery()
    if(query){
      gl.beginQuery(kind,query)
      active.query=query
      running=true
    }
  }
  probe.onAfterRender=()=>{
    if(running)gl.endQuery(kind)
    running=false
  }
  function clear(entry){
    if(entry.query)gl.deleteQuery(entry.query)
    entry.query=null
    entry.hidden=undefined
  }
  function before(entry,camera,masked){
    if(entry.query&&gl.getQueryParameter(entry.query,gl.QUERY_RESULT_AVAILABLE)){
      const result=gl.getQueryParameter(entry.query,gl.QUERY_RESULT)
      const hidden=result===false||result===0
      clear(entry)
      entry.hidden=hidden
    }
    if(entry.query||entry.hidden===false||masked&&!entry.hidden)return
    // A clipped front face could leave a hole. Also check the actual
    // transformed boxes before using the result, including shift, unusual
    // motion and any future changes to the packaged geometry.
    if(test.copy(bounds).applyMatrix4(camera.matrixWorldInverse).max.z>=-camera.near-.004)return
    for(const o of hammers){
      if(!o.visible)return
      o.computeBoundingBox()
      if(!bounds.containsBox(test.copy(o.boundingBox).applyMatrix4(o.matrixWorld)))return
    }
    active=entry
    if(entry.hidden)for(const o of hammers)o.layers.disable(live)
    else scene.add(probe)
  }
  function after(){
    if(!active)return
    probe.onAfterRender()
    if(active.hidden)for(const o of hammers)o.layers.enable(live)
    else scene.remove(probe)
    active=null
  }
  function dispose(){probe.geometry.dispose();probe.material.dispose()}
  return {before,after,clear,dispose}
}
