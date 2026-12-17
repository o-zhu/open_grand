// Exercise the real reflection and spatial sampling code with a recording
// renderer. The browser suite also reads back MSAA frames on the GPU.
import * as T from 'three'
import assert from 'node:assert/strict'
import {optics,receiverCrop} from '../src/instrument/optics.mjs'
import {centre,mapHeight,facePoint,swing,faceDepth,backDepth} from '../src/instrument/piano/fallboard-plan.mjs'
import {sampling} from '../src/instrument/sampling.mjs'
import {presets} from '../src/instrument/scene.mjs'

const rect=new T.Vector4(),eye=new T.PerspectiveCamera(61,1.77,.004,21)
const close=(a,b)=>assert(Math.abs(a-b)<2e-7,`${a} differs from ${b}`)
const face=[[0,0],[0,1],[1,1],[1,0]].map(([x,y])=>new T.Vector4(4*x-2,-.01,4*y-2,1))
assert(receiverCrop(face,eye.projectionMatrix,rect))
// The two corners behind our eye contribute only their clipped edges.
close(rect.x,-.03)
close(rect.z,1/1.06)
assert(rect.y<0&&rect.w>1.85)
assert(receiverCrop(face,eye.projectionMatrix,rect,true))
assert(rect.y<0&&rect.w>1.8)
assert(!receiverCrop(face.map(p=>p.clone().add(new T.Vector4(0,0,4,0))),eye.projectionMatrix,rect))

const scene=new T.Scene(),objects={}
for(const name of ['keys','board','lid','mirror','case','rest','pedals','ground','action Hammer']){
  const o=new T.Object3D()
  o.name=name;scene.add(o);objects[name]=o
}
const uniforms={levers:{value:new T.Vector3()},trayLift:{value:0},shiftTravel:{value:0}}
for(const name of ['clip','leafUV','rimUV','boardUV','floorUV','floorLight','mirrorOffset','viewport','upper','reflection','keyboard'])
  uniforms[name]={value:/Offset|viewport/.test(name)?new T.Vector2():new T.Vector4()}
const u=name=>uniforms[name].value
let target=null,blends=[],receivers=[],poses=0,copies=0,fail=false
const render={
  autoClear:true,extensions:{has:()=>true},capabilities:{maxSamples:4},
  getDrawingBufferSize:v=>v.set(1840,943),getRenderTarget:()=>target,setRenderTarget:t=>{target=t},
  copyFramebufferToTexture:t=>{assert(!target);assert(t.isFramebufferTexture);copies++},
  render(s,c){
    if(s!==scene){
      assert(!this.autoClear)
      blends.push(s.material.blendAlpha)
      return
    }
    if(!target){
      assert(c===eye&&this.autoClear)
      assert(c.projectionMatrixInverse.equals(c.projectionMatrix.clone().invert()))
      scene.onBeforeRender(this,scene,c)
      poses++
      return
    }
    if(fail)throw Error('receiver interrupted')
    const n=new T.Vector3().copy(u('clip')),d=u('clip').w
    const distance=n.dot(eye.position)+d
    const expected=eye.position.clone().addScaledVector(n,-2*distance)
    close(expected.distanceTo(c.position),0)
    const board=target.width===1792,side=u('boardFace').z,kind=board?'board':n.y<0?'leaf':d>0?'floor':'rim',crop=u(kind+'UV')
    receivers.push(kind)
    close(u('viewport').x,target.width)
    close(u('viewport').y,target.height)
    assert(!objects.ground.visible&&!objects['action Hammer'].visible)
    // Any point in the reflecting plane projects to the same place in
    // both views once the crop (or the board-local map) is undone.
    for(const z of [-.38,0,.5]){
      const q=board?new T.Vector3(...facePoint(.071,side>0?faceDepth:backDepth),z).applyMatrix4(objects.board.matrixWorld)
        :new T.Vector3(.89,(-d-z*n.z)/n.y,z)
      const p=q.clone().project(eye)
      const x=board?.5+side*z/1.44:(1+p.x)/2,y=board?.5+(.071-centre)/mapHeight:(1+p.y)/2
      q.project(c)
      close((1+q.x)/2,(x-crop.x)*crop.z)
      close((1+q.y)/2,(y-crop.y)*crop.w)
    }
  }
}
const mirrors=optics(render,scene,objects,uniforms),sample=sampling(render)
const draw=n=>sample.draw(scene,eye,n,u('mirrorOffset'))
const seen=new Set()
for(const name of ['grand','keys','lacquer']){
  const p=presets[name]
  eye.position.fromArray(p.position);eye.lookAt(...p.target)
  eye.fov=p.fov;eye.updateProjectionMatrix();eye.updateMatrixWorld()
  const matrix=eye.projectionMatrix.clone(),inverse=eye.projectionMatrixInverse.clone()
  for(const count of [1,2,3,4]){
    poses=copies=0;blends=[];receivers=[]
    draw(count)
    assert.equal(poses,count);assert.equal(copies,count-1)
    assert.equal(new Set(receivers).size,receivers.length)
    for(const name of receivers)seen.add(name)
    assert.deepEqual(blends,Array.from({length:count-1},(_,i)=>(i+1)/(i+2)))
    assert(eye.projectionMatrix.equals(matrix)&&eye.projectionMatrixInverse.equals(inverse))
    assert(!target&&scene.children.every(o=>o.visible))
    assert.equal(u('mirrorOffset').lengthSq(),0)
  }
  sample.remember();sample.dissolve(.35);sample.dissolve(0)
  assert.equal(blends.at(-1),.35)
  fail=true
  assert.throws(()=>draw(2),/interrupted/)
  assert(eye.projectionMatrix.equals(matrix)&&eye.projectionMatrixInverse.equals(inverse))
  assert.equal(u('mirrorOffset').lengthSq(),0)
  assert(!target&&scene.children.every(o=>o.visible)&&render.autoClear)
  fail=false
}
assert.deepEqual([...seen].sort(),['board','floor','leaf','rim'])
// Follow both faces from the front, through the grazing-angle change
// of side, to the horizontal back of the closed cover.
const sides=new Set()
eye.position.set(-.74,1.39,.73);eye.lookAt(.165,.82,0)
eye.fov=45;eye.updateProjectionMatrix();eye.updateMatrixWorld()
for(let i=0;i<=100;i++){
  swing(i/100,objects.board.matrixWorld)
  receivers=[]
  draw(1)
  if(!receivers.includes('board'))continue // The eye can be between the faces.
  sides.add(u('boardFace').z)
}
assert.deepEqual([...sides],[1,-1])
eye.position.fromArray(presets.grand.position);eye.lookAt(...presets.grand.target)
eye.fov=presets.grand.fov;eye.updateProjectionMatrix();eye.updateMatrixWorld()
const capture=()=>{receivers=[];draw(2);return receivers}
assert.deepEqual(capture(),['leaf','board','rim','floor'])
assert.deepEqual(capture(),['leaf','board'])
u('levers').z=.4
assert.deepEqual(capture(),['leaf','board','floor'])
mirrors.invalidate()
assert.deepEqual(capture(),['leaf','board','rim','floor'])
sample.dispose();mirrors.dispose()
console.log('Four reflection planes, frustum clipping, spatial accumulation, dissolve and state restoration passed')
