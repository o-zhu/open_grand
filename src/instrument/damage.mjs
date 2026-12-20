// Project conservative envelopes for the assemblies affected by note
// motion. A change outside the note path (camera, pedals, lighting, pose,
// context or size) always redraws both complete spatial samples.
import * as T from 'three'

// The 10.16 mm dip rotates the key and its stick by at most 0.037
// radians. Include the longer rear arm and leave room for rounding.
// Lateral travel moves the whole assembly and invalidates the image.
export const keyMargin=new T.Vector3(.006,.019,.001)

export function byNote(geometry,pad){
  const {position,tags}=geometry.attributes,p=new T.Vector3()
  const boxes=Array.from({length:88},()=>new T.Box3())
  for(let i=0;i<position.count;i++){
    const n=tags.getW(i)%128-21
    if(n>=0&&n<88)boxes[n].expandByPoint(p.fromBufferAttribute(position,i))
  }
  return boxes.map(b=>pad.isVector3?b.expandByVector(pad):b.expandByScalar(pad))
}

// The first-jitter texture holds the previous resolved frame outside
// the marked tiles. Mark the old AND new silhouette of each changed
// instance, including overlapping neighbours, before compacting the draw.
export function damage(scene,objects,uniforms,rank,strings,layers){
  const banks=scene.children.filter(o=>o.isInstancedMesh).map(o=>({
    o,count:o.count,boxes:Array.from({length:o.count},()=>new T.Vector4()),
    original:new Float32Array(o.instanceMatrix.array.length)
  }))
  const sticks=scene.getObjectByName('Key sticks'),guide=scene.getObjectByName('Alignment')
  const boxes=new Map()
  const notes=new Float32Array(4*88),poses=new Uint32Array(88)
  const frame=new T.Vector2(),projection=new T.Matrix4(),view=new T.Matrix4()
  const levers=new T.Vector3(),caught=new T.Vector3(),mat=new T.Matrix4(),temp=new T.Box3(),transform=new T.Matrix4()
  const wires=Array.from({length:88},()=>Array.from({length:16},()=>new T.Box3()))
  const start=new T.Vector3(),endpoint=new T.Vector3(),point=new T.Vector3()
  const {origin,bridge}=strings.geometry.attributes
  for(let k=0;k<origin.count;k++){
    const bounds=wires[origin.getW(k)]
    start.fromBufferAttribute(origin,k);endpoint.fromBufferAttribute(bridge,k)
    for(let j=0;j<bounds.length;j++){
      bounds[j].expandByPoint(point.lerpVectors(start,endpoint,j/bounds.length))
      bounds[j].expandByPoint(point.lerpVectors(start,endpoint,(j+1)/bounds.length))
    }
  }
  for(const row of wires)for(const b of row)b.expandByScalar(.006)
  const cut=new T.Box3()
  // Keep the union over the whole life of the mask. Previously marked
  // tiles still hold a first sample even if no note hits them this frame.
  const dirty=new T.Vector4(),crop=new T.Vector4()
  let generation=0,added=false
  function resetBounds(){dirty.set(Infinity,Infinity,0,0);generation++}
  function bounds(){
    if(!age||dirty.x>=dirty.z||dirty.y>=dirty.w)return
    const left=dirty.x*8,bottom=dirty.y*8
    const right=Math.min(dirty.z*8,frame.x),top=Math.min(dirty.w*8,frame.y)
    // For a nearly full crop, avoid the extra framebuffer transitions.
    if((right-left)*(top-bottom)>=frame.x*frame.y*.85)return
    return crop.set(left,bottom,right,top)
  }
  const cached=new Map()
  let mask,data,width,height,lift,shift,stop
  let valid=false,age=0,modified=false,acting=false
  function invalidate(){valid=false;age=0}
  function area(box,o,rect,instance){
    transform.multiplyMatrices(view,o.matrixWorld)
    if(instance!==undefined){
      o.getMatrixAt(instance,mat)
      transform.multiply(mat)
    }
    temp.copy(box).applyMatrix4(transform)
    if(temp.min.z>=0)return rect.set(0,0,0,0)
    // wires.mjs extends each side by 1.48 projected pixels. Use the
    // farthest endpoint to bound the extra width in camera space.
    if(o===strings)temp.expandByScalar(-3*temp.min.z/(projection.elements[5]*frame.y))
    if(temp.max.z>=0)return rect.set(0,0,width,height)
    temp.applyMatrix4(projection)
    // Two physical pixels protect both jitter offsets and raster
    // rounding. Coordinates are in 8x8 tiles, with exclusive ends.
    const x=frame.x/16,y=frame.y/16,pad=.25
    return rect.set(Math.max(0,Math.floor((temp.min.x+1)*x-pad)),
      Math.max(0,Math.floor((temp.min.y+1)*y-pad)),
      Math.min(width,Math.ceil((temp.max.x+1)*x+pad)),
      Math.min(height,Math.ceil((temp.max.y+1)*y+pad)))
  }
  function mark({x,y,z,w}){
    if(x>=z||y>=w)return
    dirty.x=Math.min(dirty.x,x);dirty.y=Math.min(dirty.y,y)
    dirty.z=Math.max(dirty.z,z);dirty.w=Math.max(dirty.w,w)
    added=modified=true
    for(let r=y;r<w;r++)data.fill(255,r*width+x,r*width+z)
  }
  function overlaps({x,y,z,w}){
    for(let r=y;r<w;r++)for(let k=r*width+x;k<r*width+z;k++)if(data[k])return true
    return false
  }
  // Long sections of keystick and speaking wire can project diagonally
  // across many neighbouring notes. Split their boxes along the length.
  function project(o,n,pad){
    if(o===strings)return wires[n].map(b=>area(b,o,new T.Vector4()))
    if(!boxes.has(o)){
      const g=o.geometry
      if(n===undefined){
        if(!g.boundingBox)g.computeBoundingBox()
        boxes.set(o,g.boundingBox.clone().expandByScalar(pad))
      }else boxes.set(o,byNote(g,pad))
    }
    const bounds=n===undefined?boxes.get(o):boxes.get(o)[n]
    if(bounds.isEmpty())return []
    const count=o===sticks?12:o===objects.keys?4:1
    const step=(bounds.max.x-bounds.min.x)/count
    return Array.from({length:count},(_,i)=>{
      cut.copy(bounds)
      cut.min.x=bounds.min.x+i*step;cut.max.x=cut.min.x+step
      return area(cut,o,new T.Vector4())
    })
  }
  function part(o,pad=0,n){
    if(!o.visible)return
    if(!cached.has(o))cached.set(o,[])
    const row=cached.get(o),key=n??0
    // The same string can vibrate for hundreds of frames. Its envelope
    // only needs writing once between full refreshes of the tile mask.
    const box=row[key]??={rects:project(o,n,pad).filter(r=>r.x<r.z&&r.y<r.w),marked:-1}
    if(!box.rects.length)return
    modified=true
    if(box.marked===generation)return
    box.marked=generation
    for(const rect of box.rects)mark(rect)
  }
  function instances(seed){
    let moving=false
    for(const {o,count,boxes} of banks){
      if(!o.visible)continue
      if(!o.geometry.boundingBox)o.geometry.computeBoundingBox()
      for(let i=0;i<count;i++){
        const n=i+o.userData.first
        if(!seed&&poses[n]===rank.poses[n])continue
        if(!seed){mark(boxes[i]);moving=true}
        area(o.geometry.boundingBox,o,boxes[i],i)
        if(!seed)mark(boxes[i])
      }
    }
    return moving
  }
  function changes(){
    const moving=instances(false)
    let keys=false,changed=false,lifts=false
    const next=uniforms.notes.value
    for(let n=0;n<88;n++){
      const i=n*4
      if(notes[i]!==next[i]){
        part(objects.keys,keyMargin,n);part(sticks,keyMargin,n)
        keys=true
      }
      const amplitude=notes[i+3]!==next[i+3]
      if(notes[i+1]!==next[i+1]||amplitude){
        // The 5 mm damper lift also pivots its underlever and escapable tab.
        part(objects.dampers,.008,n);part(objects.backaction,.04,n)
        // guides.mjs follows three individual damper wires.
        if((n===0||n===49||n===70)&&notes[i+1]!==next[i+1])lifts=true
        changed=true
      }
      if(amplitude||next[i+3]&&notes[i+2]!==next[i+2]){
        part(strings,0,n)
        changed=true
      }
    }
    if(keys)part(objects.board)
    if(changed||keys)part(objects.mirror)
    if(lifts)part(guide,.01)
    return moving
  }
  // Keep the original instance order and restore the exact matrix bank
  // after both samples. All picking and subsequent updates use that bank.
  function compact(){
    for(const {o,count,boxes,original} of banks){
      if(!o.visible)continue
      const array=o.instanceMatrix.array
      original.set(array)
      let j=0
      for(let i=0;i<count;i++)if(overlaps(boxes[i])){
        if(i!==j)array.copyWithin(16*j,16*i,16*i+16)
        j++
      }
      if(j<count)o.instanceMatrix.needsUpdate=true
      o.count=j
    }
  }
  function restore(){
    for(const {o,count,original} of banks)if(o.count!==count){
      o.instanceMatrix.array.set(original)
      o.instanceMatrix.needsUpdate=true
      o.count=count
    }
  }
  function seed(size){
    resetBounds()
    cached.clear()
    acting=false
    width=Math.ceil(size.x/8);height=Math.ceil(size.y/8)
    instances(true)
    if(mask?.image.width!==width||mask?.image.height!==height){
      mask?.dispose()
      data=new Uint8Array(width*height)
      mask=new T.DataTexture(data,width,height,T.RedFormat)
    }
  }

  // Keep a complete result only once the camera has stopped. During
  // motion of the keys the marked tiles accumulate, since those texels
  // now contain the first sample alone. Refresh after a stroke or after
  // 48 frames of continuous movement so old marks do not grow forever.
  function begin(camera,size,buffer){
    camera.updateMatrixWorld()
    const same=valid&&frame.equals(size)&&view.equals(camera.matrixWorldInverse)&&
      projection.equals(camera.projectionMatrix)&&levers.equals(uniforms.levers.value)&&
      caught.equals(uniforms.caught.value)&&lift===uniforms.trayLift.value&&
      shift===uniforms.shiftTravel.value&&stop===objects.shiftstop.position.z
    valid=true
    frame.copy(size);view.copy(camera.matrixWorldInverse);projection.copy(camera.projectionMatrix)
    levers.copy(uniforms.levers.value);caught.copy(uniforms.caught.value);lift=uniforms.trayLift.value
    shift=uniforms.shiftTravel.value;stop=objects.shiftstop.position.z
    if(!same){age=0;return}
    scene.updateMatrixWorld()
    added=modified=false
    let moving=false
    if(!age)seed(size)
    else moving=changes()
    notes.set(uniforms.notes.value);poses.set(rank.poses)
    if(age===1&&!modified)return 'repeat'
    const save=!age||!modified||acting&&!moving||age>48
    acting=moving
    if(age){
      if(added)mask.needsUpdate=true
      layers.retain(mask,buffer)
      compact()
    }
    age++
    return save?'refresh':'update'
  }
  function end(saved){
    layers.retain(null,null)
    restore()
    if(saved){age=1;data.fill(0);resetBounds()}
  }
  function release(){invalidate();mask?.dispose();mask=data=null;cached.clear()}
  return {begin,end,invalidate,release,bounds}
}
