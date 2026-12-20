import * as T from 'three'
import {axle,lean,centre,mapHeight,facePoint,faceDepth,backDepth} from './piano/fallboard-plan.mjs'
import {lidParts} from './lid-poses.mjs'
import {byNote,keyMargin} from './damage.mjs'
import {pitch,pinY,pinZ,lift} from './piano/lid-plan.mjs'

// Each camera has the handedness of the reflection in its own plane.
// Clip the receiver in homogeneous coordinates, including when the viewer
// moves through its bounding rectangle. A corner behind the eye must never
// flip the crop or cause a switch back to a full-frame reflection.
export function receiverCrop(corners,projection,rect,local=false){
  let poly=corners.map((q,i)=>({p:q.clone().applyMatrix4(projection),s:+(i>1),t:+(i===1||i===2)}))
  for(const [component,sign] of [['z',1],['z',-1],['x',1],['x',-1],['y',1],['y',-1]]){
    const next=[]
    let a=poly.at(-1),da=a.p.w+sign*a.p[component]
    for(const b of poly){
      const db=b.p.w+sign*b.p[component]
      if((da<0)!==(db<0)){
        const u=da/(da-db)
        next.push({p:a.p.clone().lerp(b.p,u),s:a.s+u*(b.s-a.s),t:a.t+u*(b.t-a.t)})
      }
      if(db>=0)next.push(b)
      a=b;da=db
    }
    if(next.length<3)return false
    poly=next
  }
  let left=1,bottom=1,right=0,top=0
  for(const {p,s,t} of poly){
    const x=local?s:.5+.5*p.x/p.w,y=local?t:.5+.5*p.y/p.w
    left=Math.min(x,left);bottom=Math.min(y,bottom)
    right=Math.max(x,right);top=Math.max(y,top)
  }
  // A narrow guard band keeps the mip footprint inside the texture.
  const dx=.006+.024*(right-left),dy=.006+.024*(top-bottom)
  rect.set(left-dx,bottom-dy,1/(right-left+2*dx),1/(top-bottom+2*dy))
  return true
}

function reflectionMatrix(M,n,d){
  const a=M.identity().elements
  for(let i=0;i<3;i++){
    for(let j=0;j<3;j++)a[i+4*j]-=2*n.getComponent(i)*n.getComponent(j)
    a[i+12]=-2*n.getComponent(i)*d
  }
  return M
}

function plane(normal,point,width,height,corner,renderer,samples=0){
  const n=new T.Vector3(...normal),d=-n.dot(new T.Vector3(...point))
  const M=reflectionMatrix(new T.Matrix4(),n,d)
  const target=new T.WebGLRenderTarget(width,height,{
    type:renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType,
    minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter,generateMipmaps:true,
    anisotropy:4,resolveDepthBuffer:false,samples:Math.min(samples,renderer.capabilities?.maxSamples??0)
  })
  const corners=[[0,0],[0,1],[1,1],[1,0]].map(q=>new T.Vector4(...corner(...q),1))
  const camera=new T.PerspectiveCamera()
  camera.matrixAutoUpdate=camera.matrixWorldAutoUpdate=false
  return {M,n,d,target,camera,corners}
}

// The fallboard can run diagonally across a whole screen and still be
// only a few pixels tall. Orient its virtual camera normal to the board.
// An off-axis frustum through its four bounds gives every octave a
// consistent texel pitch, even in a steeply foreshortened reflection.
function alignToBoard({camera,corners,n},rect){
  const origin=new T.Vector3().copy(corners[0])
  const u=new T.Vector3().subVectors(corners[3],origin),w=u.length()
  const v=new T.Vector3().subVectors(corners[1],origin),h=v.length()
  const eye=camera.position.clone().sub(origin)
  const d=-eye.dot(n),near=d*.996,k=near/d
  const left=(w*rect.x-eye.dot(u.normalize()))*k,bottom=(h*rect.y-eye.dot(v.normalize()))*k
  camera.matrixWorld.makeBasis(u,v,n.clone().negate()).setPosition(camera.position)
  camera.projectionMatrix.makePerspective(left,left+w*k/rect.z,bottom+h*k/rect.w,bottom,near,d+3)
}

export function optics(renderer,scene,objects,uniforms,solids=[],clipped){
  const c=Math.cos(pitch),s=Math.sin(pitch),y=pinY+lift*c,z=pinZ-lift*s
  const leaf=plane([0,-c,s],[0,y,z],1440,720,
    (u,v)=>[.629+2.12*u,y+1.574*s*v,z+1.574*c*v],renderer)
  // Follow the reflected surface with the same world transform as
  // its mesh. Keep a single render target through every lid change.
  const original=leaf.corners.map(v=>v.clone()),normal=leaf.n.clone(),last=new T.Matrix4()
  uniforms.leafNormal={value:leaf.n}
  function updateLeaf(){
    const matrix=objects.mirror.matrixWorld
    if(last.equals(matrix))return
    last.copy(matrix)
    leaf.n.copy(normal).transformDirection(matrix)
    leaf.corners.forEach((p,i)=>p.copy(original[i]).applyMatrix4(matrix))
    leaf.d=-leaf.n.dot(leaf.corners[0])
    reflectionMatrix(leaf.M,leaf.n,leaf.d)
  }
  // Use board coordinates for the receiver. When the leaf turns over,
  // exchange the lacquer faces and reverse its horizontal texture axis.
  // The two mirrors are separated by the thickness of the stock.
  const corner=(u,v,side=1)=>[...facePoint(centre+(v-.5)*mapHeight,
    side>0?faceDepth:backDepth),1.44*(u-.5)*side]
  const board=plane([-Math.cos(lean),Math.sin(lean),0],[...facePoint(centre),0],1792,384,
    corner,renderer,4)
  const faces=[1,-1].map(side=>[[0,0],[0,1],[1,1],[1,0]].map(([u,v])=>new T.Vector4(...corner(u,v,side),1)))
  const axis=new T.Vector3(Math.sin(lean),Math.cos(lean),0)
  const boardFace=new T.Vector3()
  uniforms.boardFace={value:boardFace}
  function updateBoard(eye){
    const matrix=objects.board.matrixWorld
    boardFace.copy(axis).transformDirection(matrix)
    board.n.set(-boardFace.y,boardFace.x,0)
    const distance=board.n.x*(eye.x-axle[0])+board.n.y*(eye.y-axle[1])
    const side=distance>-(faceDepth+backDepth)*.5?1:-1
    const face=faces[side>0?0:1]
    boardFace.z=side
    board.n.multiplyScalar(side)
    board.corners.forEach((p,i)=>p.copy(face[i]).applyMatrix4(matrix))
    board.d=-board.n.dot(board.corners[0])
    reflectionMatrix(board.M,board.n,board.d)
  }
  const rim=plane([0,1,0],[0,.986,0],1024,512,
    (u,v)=>[.16+2.59*u,.986,1.56*(v-.5)],renderer)
  const stage=plane([0,1,0],[0,-.0003,0],640,256,
    (u,v)=>[-.4+3.6*u,-.0003,2.6*(v-.5)],renderer)
  const pv=new T.Matrix4(),zoom=new T.Matrix4(),size=new T.Vector2()
  const {reflection,keyboard,upper,clip,viewport,leafUV,boardUV,rimUV,floorUV,floorLight}=uniforms
  const lidView=name=>!name.startsWith('action ')&&!['mirror','ground','base','pedals'].includes(name)
  const keyView=name=>name==='keys'||name==='case'||name==='blocks'||name==='pedals'||name==='fly'||
    boardFace.z<0&&(name==='rest'||name==='lid')
  const topView=name=>lidParts.includes(name)||name==='rest'||name==='case'
  const feet=name=>name==='case'||name==='pedals'
  // The floor sees the pedals. The fallboard also sees the keys, but
  // continuing string vibrations alone do not change its reflection.
  const reflectedKeys=new Float32Array(88),boardPose=new T.Matrix4()
  const pedals=new T.Vector3(),reflectedPedals=new T.Vector3()
  const keyBox=new T.Box3(),bounds=new T.Box3(),keyViewMatrix=new T.Matrix4()
  let keyBoxes
  function reuseKeyboard(){
    if(!boardPose.equals(objects.board.matrixWorld))return false
    // The reflection target persists between frames. When only key
    // travel changes, redraw the union of the projected key envelopes
    // with the same MSAA and mip filters as the full fallboard.
    const {camera,target}=board
    keyViewMatrix.multiplyMatrices(camera.matrixWorldInverse,objects.keys.matrixWorld)
    bounds.makeEmpty()
    let changed=false
    for(let i=0;i<88;i++)if(reflectedKeys[i]!==uniforms.notes.value[i*4]){
      changed=true
      keyBoxes??=byNote(objects.keys.geometry,keyMargin)
      keyBox.copy(keyBoxes[i]).applyMatrix4(keyViewMatrix)
      if(keyBox.min.z>=-camera.near)continue
      if(keyBox.max.z>=0)return false
      bounds.union(keyBox.applyMatrix4(camera.projectionMatrix))
    }
    if(!changed)return true
    const x=target.width*.5,y=target.height*.5
    const left=Math.max(0,Math.floor(x*(1+bounds.min.x))-2)
    const right=Math.min(target.width,Math.ceil(x*(1+bounds.max.x))+2)
    const bottom=Math.max(0,Math.floor(y*(1+bounds.min.y))-2)
    const top=Math.min(target.height,Math.ceil(y*(1+bounds.max.y))+2)
    if(left>=right||bottom>=top)return true
    target.scissor.set(left,bottom,right-left,top-bottom)
    target.scissorTest=true
    return false
  }
  function invalidate(){rim.view=stage.view=board.view=null}
  renderer.domElement?.addEventListener?.('webglcontextrestored',invalidate)
  let busy=false
  scene.onBeforeRender=(r,_,main)=>prepare(r,main)
  function prepare(r,main,layers){
    if(busy||!main.isPerspectiveCamera||uniforms.mirrorOffset.value.lengthSq()>0)return
    updateLeaf()
    updateBoard(main.position)
    const restore=r.getRenderTarget()
    if(restore)size.set(restore.width,restore.height)
    else r.getDrawingBufferSize(size)
    pv.multiplyMatrices(main.projectionMatrix,main.matrixWorldInverse)
    busy=true
    const previous=solids[0]?.material
    for(const o of solids)o.material=clipped
    function draw(plane,which,rect,enabled){
      const {camera,n,d,M,target,corners}=plane
      if(n.dot(main.position)+d<.0001||!objects[which].visible||!receiverCrop(corners,pv,rect,plane===board))return null
      const cache=plane===rim||plane===stage||plane===board&&layers?.available
      const levers=plane===stage?pedals:reflectedPedals
      if(cache&&plane.view?.equals(pv)){
        if(plane===rim||levers.equals(uniforms.levers.value)&&plane.lift===uniforms.trayLift.value&&
          plane.travel===uniforms.shiftTravel.value&&(plane!==board||reuseKeyboard()))return target.texture
      }
      plane.view=null
      const hidden=[]
      for(const o of scene.children)if(o.visible&&!enabled(o.name)){
        o.visible=false;hidden.push(o)
      }
      try{
        camera.matrixWorld.multiplyMatrices(M,main.matrixWorld)
        camera.position.setFromMatrixPosition(camera.matrixWorld)
        if(plane===board)alignToBoard(plane,rect)
        else{
          const {x,y,z,w}=rect
          zoom.set(z,0,0,(1-2*x)*z-1,0,w,0,(1-2*y)*w-1,0,0,1,0,0,0,0,1)
          camera.projectionMatrix.multiplyMatrices(zoom,main.projectionMatrix)
        }
        camera.matrixWorldInverse.copy(camera.matrixWorld).invert()
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
        clip.value.set(n.x,n.y,n.z,d)
        viewport.value.set(target.width,target.height)
        r.setRenderTarget(target)
        if(plane===leaf&&layers?.available)layers.draw(camera,'lid')
        else r.render(scene,camera)
        if(cache)plane.view=pv.clone()
        if(cache&&plane!==rim){
          levers.copy(uniforms.levers.value)
          plane.lift=uniforms.trayLift.value
          plane.travel=uniforms.shiftTravel.value
          if(plane===board){
            boardPose.copy(objects.board.matrixWorld)
            for(let i=0;i<88;i++)reflectedKeys[i]=uniforms.notes.value[i*4]
          }
        }
        return target.texture
      }finally{target.scissorTest=false;for(const o of hidden)o.visible=true}
    }
    try{
      reflection.value=keyboard.value=upper.value=floorLight.value=null
      const under=draw(leaf,'mirror',leafUV.value,lidView)
      const keys=draw(board,'board',boardUV.value,keyView)
      const top=objects.lid.visible?draw(rim,'case',rimUV.value,topView):null
      if(objects.pedals.visible)floorLight.value=draw(stage,'ground',floorUV.value,feet)
      reflection.value=under;keyboard.value=keys;upper.value=top
    }finally{
      clip.value.set(0,0,0,1)
      viewport.value.copy(size)
      r.setRenderTarget(restore)
      for(const o of solids)o.material=previous
      busy=false
    }
  }
  // Compute reflections once with the complete scene, before splitting
  // the main view into static and live geometry. Nested draws skip this hook.
  function drawCached(camera,index,layers){
    scene.updateMatrixWorld()
    camera.updateMatrixWorld()
    prepare(renderer,camera,layers)
    busy=true
    try{
      if(layers.available)layers.draw(camera,index)
      else renderer.render(scene,camera)
    }finally{busy=false}
  }
  function release(){
    invalidate()
    reflection.value=keyboard.value=upper.value=floorLight.value=null
    for(const p of [leaf,board,rim,stage])p.target.dispose()
  }
  function dispose(){
    renderer.domElement?.removeEventListener?.('webglcontextrestored',invalidate)
    release()
    scene.onBeforeRender=()=>{}
  }
  return {dispose,release,invalidate,drawCached}
}
