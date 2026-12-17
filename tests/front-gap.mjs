// Continuous plan clearance. Use the authored triangles before packing.
// World metres, reported in mm. No lighting or acoustic bake required.
import assert from 'node:assert/strict'
import * as T from 'three'
import {createStackCompanion} from '../src/action/scene.mjs'
import {shiftMm} from '../src/action/shift.mjs'
import {register} from '../src/instrument/register.mjs'
import {buildPiano} from '../src/instrument/piano.mjs'
import {boardFront} from '../src/instrument/piano/board-plan.mjs'
import {glue,guideTop} from '../src/instrument/piano/belly-datum.mjs'

const piano=buildPiano()
piano.updateMatrixWorld(true)
const meshes=piano.getObjectsByProperty('isMesh',true)
const all=name=>meshes.filter(o=>o.name===name)
const panel=all('Sitka board'),guide=all('Guide rail'),bushes=all('Wire guide bush')
const belly=meshes.filter(o=>o.name.startsWith('Belly rail'))
assert(panel.length&&guide.length&&bushes.length===71)
const bounds=o=>new T.Box3().setFromObject(o,true)
const mm=x=>+(x*1000).toFixed(5)
const panelBox=bounds(panel[0])
assert(Math.abs(panelBox.min.y-glue)<1e-6,'Panel glue line')
assert(Math.abs(Math.max(...guide.map(o=>bounds(o).max.y))-guideTop)<1e-6,'Guide height')

// At any given Z, the smallest and largest X of a projected triangle
// occur on its edges. Only one copy of each edge is needed.
function edges(parts){
  const data=new Map()
  for(const o of parts){
    const {index,attributes:{position}}=o.geometry
    const vertices=Array.from({length:position.count},(_,j)=>
      new T.Vector3().fromBufferAttribute(position,j).applyMatrix4(o.matrixWorld))
    const point=j=>vertices[index?index.getX(j):j]
    for(let i=0;i<(index?.count??position.count);i+=3)for(let j=0;j<3;j++){
      let a=point(i+j),b=point(i+(j+1)%3)
      if(a.z>b.z)[a,b]=[b,a]
      const key=[a.x,a.z,b.x,b.z].join()
      if(!data.has(key))data.set(key,{a,b,dx:b.x-a.x,dz:b.z-a.z})
    }
  }
  return [...data.values()]
}
const board=edges(panel),rail=edges(guide)
const front=edges([...guide,...bushes,...all('Guide support'),...all('Guide stub')])
// Also test the full allowable extent of a belly rail. Follow the
// current cutting curve every mm even between discontinuous lands.
const relief=.005,land=edges(belly),limit=land.slice()
const plan=z=>new T.Vector3(boardFront(z)+relief,0,z)
for(let a=plan(panelBox.min.z);a.z<panelBox.max.z;){
  const b=plan(Math.min(panelBox.max.z,a.z+.001))
  limit.push({a,b,dx:b.x-a.x,dz:b.z-a.z})
  a=b
}

// The moving envelope occupies X <= end and lo <= Z <= hi. Along
// each segment its distance in the max norm is the maximum of three
// lines and zero. Check the ends and the crossings of those lines.
// This gives a lower bound on Euclidean separation at any height.
function clearance({max:{x:end,z:hi},min:{z:lo}},segments){
  let gap=Infinity
  for(const {a,b,dx,dz}of segments){
    if(a.z>hi+gap||b.z<lo-gap||Math.min(a.x,b.x)>end+gap)continue
    const x=a.x-end,l=lo-a.z,r=a.z-hi
    gap=Math.min(gap,Math.max(x,l,r),Math.max(b.x-end,lo-b.z,b.z-hi))
    for(const t of [(l-x)/(dx+dz),(r-x)/(dx-dz),(l-r)/(2*dz)]){
      if(t>0&&t<1)gap=Math.min(gap,Math.max(x+t*dx,l-t*dz,r+t*dz))
    }
  }
  return Math.max(0,gap)
}

// The distance in X between two line segments over their common
// Z interval is linear. Checking both ends also catches the last
// corner of the guide beyond the final damper bore.
function guideGap(surface){
  let gap=Infinity
  const rear=Math.max(...guide.map(o=>bounds(o).max.x))
  for(const p of surface){
    if(Math.min(p.a.x,p.b.x)>rear+gap)continue
    for(const r of rail){
      const lo=Math.max(p.a.z,r.a.z),hi=Math.min(p.b.z,r.b.z)
      if(lo>hi)continue
      for(const z of [lo,hi]){
        const x=p.dz?p.a.x+p.dx*(z-p.a.z)/p.dz:Math.min(p.a.x,p.b.x)
        const u=r.dz?r.a.x+r.dx*(z-r.a.z)/r.dz:Math.max(r.a.x,r.b.x)
        gap=Math.min(gap,x-u)
      }
    }
  }
  return gap
}

const stats={}
function check(name,midi,gap,minimum){
  assert(Number.isFinite(gap)&&gap>minimum,`${name} at MIDI ${midi}, ${mm(gap)} mm`)
  if(!stats[name]||gap<stats[name].gap)stats[name]={midi,gap}
}

// The farthest vertex from the pivot axis bounds the radius of every
// triangle through every angle, including the interval between poses.
const donor=createStackCompanion(),p=new T.Vector3(),matrix=new T.Matrix4()
for(let i=0;i<88;i++){
  const {transform,headWidth}=register(i),midi=i+21
  donor.head.scale.x=headWidth
  donor.update(midi,{key:1,hammer:1,jackHold:-1})
  const c=new T.Vector3().setFromMatrixPosition(donor.shank.matrixWorld).applyMatrix4(transform)
  const envelope=new T.Box3()
  donor.shank.traverse(o=>{
    if(!o.isMesh)return
    const {position}=o.geometry.attributes
    matrix.multiplyMatrices(transform,o.matrixWorld)
    for(let k=0;k<position.count;k++){
      p.fromBufferAttribute(position,k).applyMatrix4(matrix)
      p.x=c.x+Math.hypot(p.x-c.x,p.y-c.y)
      envelope.expandByPoint(p)
    }
  })
  envelope.max.z+=shiftMm(false)*.001
  check('hammerBoard',midi,clearance(envelope,board),.008)
  check('hammerGuide',midi,clearance(envelope,front),.015)
  check('hammerBelly',midi,clearance(envelope,limit),.01)
}
donor.dispose()

for(const name of ['Damper wire','Damper wire bend']){
  const row=all(name)
  assert.equal(row.length,71)
  for(const o of row){
    const box=bounds(o),midi=o.parent.userData.damper
    if(name==='Damper wire')check('wireBoard',midi,clearance(box,board),.005)
    else check('bendBelowBoard',midi,glue-box.max.y-.005,.001)
    check('wireBelly',midi,clearance(box,limit),.005)
  }
}
const railGap=guideGap(board),run=guideGap(limit)
assert(Number.isFinite(railGap)&&railGap>.002,'Guide reaches panel edge')
assert(Number.isFinite(run)&&run>.005,'Guide reaches belly rail')
const report={glue:mm(glue),guideBoard:mm(railGap),guideBelly:mm(run)}
if(belly.length){
  // Check the 5 mm setback along all cut edges, including the curved
  // treble return, at intervals no greater than 1 mm across the scale.
  let inset=Infinity
  for(const {a,dx,dz}of land){
    const n=Math.max(1,Math.ceil(dz*1000))
    for(let i=0;i<=n;i++)inset=Math.min(inset,a.x+dx*i/n-boardFront(a.z+dz*i/n))
  }
  assert(inset>relief-.00005,'Insufficient front relief on belly rail')
  report.bellyInset=mm(inset)
}
for(const [name,{midi,gap}]of Object.entries(stats))report[name]={midi,mm:mm(gap)}
console.log('Clearance bounds in mm',report)
