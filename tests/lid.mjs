// Geometry in metres. Evaluate the open assembly, then re-pose the
// authored meshes on their pins and compare with the packed viewer.
import * as T from 'three'
import assert from 'node:assert/strict'
import {buildPiano} from '../src/instrument/piano.mjs'
import {rimClearance} from '../src/instrument/piano/case-plan.mjs'
import {shortPitch} from '../src/instrument/piano/stays.mjs'

const piano=buildPiano()
piano.updateMatrixWorld(true)
const get=name=>piano.getObjectByName(name),all=(o,name)=>o.getObjectsByProperty('name',name)
const V=(...a)=>new T.Vector3(...a),world=o=>o.getWorldPosition(V())
const box=o=>new T.Box3().setFromObject(o,true)
const xyz=(o,p)=>p.applyMatrix4(o.matrixWorld)
const local=(o,p)=>p.applyMatrix4(o.matrixWorld.clone().invert())
const near=(a,b)=>assert(Math.abs(a-b)<2e-7,a+' vs '+b)
const clearances={}
function min(key,gap,limit){
  assert(gap>limit,key+' '+gap)
  clearances[key]=Math.min(clearances[key]??Infinity,+(gap*1000).toFixed(4))
}
function points(o,frame){
  const m=frame?frame.matrixWorld.clone().invert().multiply(o.matrixWorld):o.matrixWorld
  const p=o.geometry.attributes.position
  return Array.from({length:p.count},(_,j)=>V().fromBufferAttribute(p,j).applyMatrix4(m))
}
function triangles(o,vertices,f){
  const {index}=o.geometry,v=j=>vertices[index?index.getX(j):j]
  for(let j=0;j<(index?.count??vertices.length);j+=3)f(v(j),v(j+1),v(j+2))
}
function clip(polygon,axis,edge,dir){
  if(!polygon.length)return polygon
  const keep=[]
  let a=polygon.at(-1),da=(a[axis]-edge)*dir
  for(const p of polygon){
    const d=(p[axis]-edge)*dir
    if((da<0)!==(d<0))keep.push(a.clone().lerp(p,da/(da-d)))
    if(d>=0)keep.push(p)
    a=p;da=d
  }
  return keep
}
const panel=get('Lid underside'),main=get('Rolled lid'),fly=get('Fly pivot'),flap=get('Fly lid')
const hinge=get('Open lid'),prop=get('Folding lid prop'),half=get('Half stick pivot')
const rail=get('Mortised lid rail'),base=get('Lid prop hinge'),rest=get('Music rest')
const side=[1,2,3].map(k=>[get('Spine hinge '+k),get('Lid hinge '+k)])
near(hinge.rotation.x,-.536)
// The desk stays raised for playing. Remove it for the closing study.
const raised=rest.getObjectsByProperty('isMesh',true).map(box).filter(b=>b.max.y>.986)
assert(raised.length)
min('deskToFold',box(fly).min.x-Math.max(...raised.map(b=>b.max.x)),.012)
min('deskToHinge',box(base).min.x-box(rest).max.x,.009)
const tables=all(rest,'Desk end table'),lands=all(rest,'Desk table land')
const returns=all(rest,'Desk table return'),furniture=[...tables,...lands,...returns]
assert.equal(tables.length,2);assert.equal(lands.length,4);assert.equal(returns.length,2)
const rails=[get('Desk ledge'),get('Desk rear rail'),...all(rest,'Desk runner')]
const extentZ=o=>Math.max(Math.abs(box(o).min.z),Math.abs(box(o).max.z))
for(const table of tables){
  const b=box(table),inner=Math.min(Math.abs(b.min.z),Math.abs(b.max.z))
  // The panel and its hardware turn about Z, so this separation holds
  // at every rack setting. The short score lip also misses the tables.
  min('tableToPanel',inner-extentZ(get('Music panel')),.0045)
  min('tableToLip',inner-extentZ(get('Score lip')),.0029)
  min('tableToRim',.7075-extentZ(table),.0044)
  const supports=[...lands,...returns].filter(o=>world(o).z*world(table).z>0)
  assert.equal(supports.length,3)
  // At every corner of each bearing, the flat on the rail or runner
  // must meet its bottom and the table must meet its top.
  const seats=new Set()
  for(const support of supports){
    const block=box(support)
    for(const x of [block.min.x,block.max.x])for(const z of [block.min.z,block.max.z]){
      const p=V(x,block.getCenter(V()).y,z)
      const seat=new T.Raycaster(p,V(0,-1,0)).intersectObjects(rails,false)[0]
      const top=new T.Raycaster(p,V(0,1,0)).intersectObject(table,false)[0]
      near(seat.point.y,block.min.y);near(top.point.y,block.max.y)
      seats.add(seat.object.name)
    }
  }
  assert.equal(seats.size,3)
}
function checkTables(){
  const end=Math.max(...tables.map(o=>box(o).max.x))
  min('tableToProp',box(prop).min.x-end,.08)
  min('tableToLid',Math.min(box(main).min.x,box(fly).min.x,box(get('Fold hinge')).min.x)-end,.012)
}
checkTables()
rest.removeFromParent()

// Optionally check the actual build, including which parts disappear
// with the lid and which remain on the case in the exploded view.
const grid=p=>p.multiplyScalar(1e5).round()
const key=p=>p.toArray().join('/')
const moving=['mirror','lid','fly','prop','half']
const source=new Map(),start=new Map()
for(const [mount,name]of [[hinge,'lid'],[main,'mirror'],[fly,'fly'],[prop,'prop'],[half,'half']])
  mount.traverse(m=>{if(m.isMesh)source.set(m,name)})
let app,packed
const mesh=name=>app.scene.getObjectByName(name)
if(process.argv.includes('--packed')){
  const {readFileSync}=await import('node:fs')
  const {createInstrument}=await import('../src/instrument/scene.mjs')
  const saved=globalThis.fetch
  try{
    globalThis.fetch=async path=>new Response(readFileSync(new URL('../assets/'+path,import.meta.url)))
    app=await createInstrument({extensions:{has:()=>false},domElement:{clientHeight:742}})
    packed={}
    const ebony=new Set()
    for(const batch of [...moving,'case','rest','blocks']){
      const {position:p,tags}=mesh(batch).geometry.attributes
      const set=new Set(),v=V(),movingPart=moving.includes(batch)
      for(let i=0;i<p.count;i++){
        if(movingPart)assert.equal(tags.getW(i),15*128)
        if(tags.getY(i)===74)assert.equal(batch,'rest')
        if(batch==='rest'&&tags.getY(i)===5)ebony.add(key(grid(v.fromBufferAttribute(p,i))))
        if(batch!=='rest'||tags.getY(i)===74)set.add(key(grid(v.fromBufferAttribute(p,i))))
      }
      packed[batch]=set
    }
    for(const p of points(rest.getObjectByName('Desk panel')))assert(packed.rest.has(key(grid(p))))
    for(const o of furniture)triangles(o,points(o).map(grid),(a,b,c)=>{
      assert(new T.Triangle(a,b,c).getArea()>0,o.name+' collapsed in packing')
      for(const p of [a,b,c])assert(ebony.has(key(p)),o.name+' missing from music rest')
    })
    piano.traverse(m=>{
      if(m.userData.train==='blocks'&&m.isMesh)
        for(const p of points(m))assert(packed.blocks.has(key(grid(p))),m.name)
    })
  }finally{globalThis.fetch=saved}
}
const checked=new Set()
for(const o of [hinge,base,...side.map(([a])=>a)])o.traverse(m=>{
  if(!m.isMesh)return
  const q=points(m).map(grid),batch=source.get(m)??'case'
  // Avoid collapsed triangles on the near-straight edges and pin caps.
  triangles(m,q,(a,b,c)=>assert(new T.Triangle(a,b,c).getArea()>0,m.name+' collapsed in packing'))
  if(packed){
    start.set(m,m.matrixWorld.clone())
    const {index}=m.geometry
    for(let j=0;j<(index?.count??q.length);j++){
      const k=key(q[index?index.getX(j):j])
      assert(packed[batch].has(k),m.name+' missing from '+batch+' at '+k)
      checked.add(batch+'/'+k)
    }
  }
})
if(packed)console.log('Distinct packed lid and hardware positions',checked.size)

// Compare every authored hardware transform with its packed batch,
// including the case leaves, which must remain fixed in all three poses.
function matchPose(name){
  if(!app)return
  app.setLid(name)
  assert.equal(mesh('rest').visible,name!=='closed')
  for(const [m,initial]of start){
    const owner=mesh(source.get(m)??'case')
    assert(owner.visible)
    const delta=owner.matrixWorld.clone().multiply(initial).elements
    m.matrixWorld.elements.forEach((x,i)=>near(x,delta[i]))
  }
  // Observe the real reflection cameras through a minimal renderer.
  const {scene,camera}=app,u=mesh('mirror').material.uniforms
  camera.position.set(-.47,.89,1.2);camera.lookAt(.62,.95,0)
  camera.aspect=1.75;camera.fov=60;camera.updateProjectionMatrix();camera.updateMatrixWorld()
  const seen=[]
  scene.onBeforeRender({
    getDrawingBufferSize:v=>v.set(1240,708),getRenderTarget:()=>null,setRenderTarget(){},
    render(s,c){
      const {value:v}=u.clip
      if(v.x<-.9){
        seen.push('board')
        assert(mesh('blocks').visible&&mesh('fly').visible&&!mesh('rest').visible)
      }else if(v.y<0){
        seen.push('lid')
        const n=V(0,-1,0).transformDirection(panel.matrixWorld)
        near(n.distanceTo(u.leafNormal.value),0)
        near(n.distanceTo(v),0)
        near(n.dot(world(panel))+v.w,0)
        const d=n.dot(camera.position)+v.w
        near(c.position.distanceTo(camera.position.clone().addScaledVector(n,-2*d)),0)
        assert.equal(mesh('rest').visible,name!=='closed')
      }
    }
  },scene,camera)
  assert.deepEqual(seen,['lid','board'])
}

// Distance to a projected edge, including the chord of a polygon bore.
// The projected boards and rim all lie to one side of the pin axis.
function radii(o,axis,centre){
  const p=points(o).map(v=>v.sub(centre).setComponent(axis,0))
  let inner=Infinity,outer=0
  const d=V(),q=V()
  function edge(a,b){
    d.subVectors(b,a)
    q.copy(a).addScaledVector(d,T.MathUtils.clamp(-a.dot(d)/(d.lengthSq()||1),0,1))
    inner=Math.min(inner,q.length())
    outer=Math.max(outer,a.length())
  }
  triangles(o,p,(a,b,c)=>{edge(a,b);edge(b,c);edge(c,a)})
  return {inner,outer}
}
function barrels(owner,other,axis,centre,radius,count){
  const units=[...all(owner,'Knuckle'),...all(other,'Knuckle')]
  assert.equal(units.length,count)
  const key=axis?'z':'x'
  units.sort((a,b)=>world(a)[key]-world(b)[key])
  let end=-Infinity,last
  for(const o of units){
    assert.notEqual(o.parent,last)
    near(world(o).sub(centre).setComponent(axis,0).length(),0)
    const {inner,outer}=radii(o,axis,centre),b=box(o)
    min('pinToSleeve',inner-radius,.00012)
    min('knuckleEnds',b.min[key]-end,.00014)
    near(outer,axis?.00331:.00418)
    end=b.max[key];last=o.parent
  }
}

// Probe through the corners of each tip, up the actual hole, until
// each ray stops on the lining. Test first the long stick, then the short.
function seat(shaft,name,dx,dz){
  const sock=get(name),tip=new T.Box3().setFromPoints(points(shaft,panel))
  const bottom=new T.Box3().setFromPoints(points(sock,panel)).min
  const p=tip.getCenter(V()),centre=local(panel,world(sock))
  near(p.x,centre.x);near(p.z,centre.z);near(tip.max.y,bottom.y)
  near(shaft.getWorldQuaternion(new T.Quaternion()).angleTo(panel.getWorldQuaternion(new T.Quaternion())),0)
  for(const i of [-1,1])for(const j of [-1,1]){
    const origin=xyz(panel,V(p.x+dx*i,-.016,p.z+dz*j))
    const ray=new T.Raycaster(origin,V(0,1,0).transformDirection(panel.matrixWorld))
    const hit=ray.intersectObjects([rail,sock],false)[0]
    assert.equal(hit.object,sock);near(hit.distance,.016+bottom.y)
  }
}
near(world(prop).distanceTo(world(get('Prop hinge pin'))),0)
near(world(half).distanceTo(world(get('Half stick pin'))),0)
seat(get('Full lid prop'),'Long prop socket',.011,.0095)
matchPose('full')

// Withdraw a tip by lifting the lid an extra 0.015 rad. Clip through
// the rail, including the long edges of the shaft, then swing it down.
function stow(shaft,arm,end,round){
  const pitch=-hinge.rotation.x,start=arm.rotation.x
  const lip=new T.Box3().setFromPoints(points(rail,panel)).min.y
  const centre=local(panel,world(get(round?'Short prop cup':'Long prop socket')))
  for(let i=0;i<=15;i++){
    hinge.rotation.x=-pitch-.001*i
    hinge.updateMatrixWorld(true)
    triangles(shaft,points(shaft,panel),(a,b,c)=>{
      for(const p of clip([a,b,c],'y',lip,1)){
        const x=Math.abs(p.x-centre.x),z=Math.abs(p.z-centre.z)
        // Inscribed limits also clear the rolled edges of the holes.
        if(round)assert(Math.hypot(x,z)<.0116)
        else assert(x<.01098&&z<.01098)
      }
    })
  }
  for(let i=0;i<=48;i++){
    arm.rotation.x=T.MathUtils.lerp(start,end,i/48)
    arm.updateMatrixWorld(true)
    const b=new T.Box3().setFromPoints(points(shaft,panel))
    min('withdrawnToRail',lip-b.max.y,.006)
  }
}
piano.attach(prop)
stow(get('Full lid prop'),prop,-Math.PI/2,false)
half.rotation.x=Math.PI/2-shortPitch
hinge.rotation.x=-shortPitch
piano.updateMatrixWorld(true)
seat(get('Nested half stick'),'Short prop cup',.0065,.008)
checkTables()
matchPose('short')
stow(get('Nested half stick'),half,0,true)
hinge.rotation.x=0
piano.updateMatrixWorld(true)

const rim=get('Case'),lid=box(main),origin=world(hinge)
near(lid.min.y,.991)
const rimNormal=main.geometry.attributes.normal
for(const [i,p] of points(main).entries()){
  if(Math.abs(rimNormal.getY(i))<.001&&p.x>.641)near(rimClearance(p.x,p.z),-.009)
}
for(const [fixed,moving]of side){
  const pin=fixed.getObjectByName('Spine pin'),axis=world(pin)
  near(axis.y,origin.y);near(axis.z,origin.z)
  const shaft=points(pin).map(v=>v.sub(axis)).filter(p=>Math.abs(p.x)<.0257)
  assert(shaft.length)
  barrels(fixed,moving,0,axis,Math.max(...shaft.map(p=>Math.hypot(p.y,p.z))),5)
  const a=box(fixed.getObjectByName('Brass hinge leaf')),b=box(moving.getObjectByName('Brass hinge leaf'))
  near(a.min.y,box(rim).max.y);near(b.max.y,lid.min.y)
  min('rimFlat',Math.min(a.min.z+.7725,-.7145-a.max.z),.0004)
  min('buttLeaves',b.min.y-a.max.y,.00039)
  for(const o of [fixed,moving]){
    const straps=all(o,'Hinge strap')
    assert.equal(straps.length,o===fixed?3:2)
    for(const t of straps){
      const u=box(t)
      assert(u.min.z<axis.z+.0035&&u.max.z>(o===fixed?a:b).min.z)
      min('strapToSplit',o===fixed?axis.y-u.max.y:u.min.y-axis.y,.00021)
    }
  }
}
min('knuckleToRim',radii(rim,0,origin).inner-.00418,.004)
min('knuckleToLid',radii(main,0,origin).inner-.00418,.002)
const root=get('Fold hinge'),fold=world(get('Fold pin'))
const rod=radii(get('Fold pin'),2,fold)
barrels(root,fly,2,fold,rod.outer,60)
for(const o of [main,flap])min('foldToRoll',radii(o,2,fold).inner-.00331,.00095)
const lower=box(root.getObjectByName('Fold leaf')),upper=box(fly.getObjectByName('Fold leaf'))
near(lower.min.y,lid.max.y);near(upper.max.y,box(flap).min.y)
min('foldLeaves',upper.min.y-lower.max.y,.0008)
for(const o of [root,fly]){
  const plate=box(o.getObjectByName('Fold leaf')),tabs=all(o,'Fold strap')
  assert.equal(tabs.length,30)
  for(const tab of tabs){
    const b=box(tab)
    assert(plate.intersectsBox(b)&&b.min.x<fold.x+.0026)
    min('tabToSplit',o===root?fold.y-b.max.y:b.min.y-fold.y,.00044)
  }
}
for(const b of [get('Mortised lid rail'),get('Lid brace')]){
  near(box(b).max.y,lid.min.y)
  for(const p of points(b))min('battenToRim',rimClearance(p.x,p.z)-.066,.016)
}
for(const o of [get('Prop rail'),get('Rear lid stiffener')])
  min('railToIron',box(o).min.y-box(get('Scale and plate')).max.y,.0019)
near(box(get('Clevis plate')).max.z,.7075)
min('stowedToRail',box(get('Prop rail')).min.y-box(prop).max.y,.001)
min('earToRail',box(rail).min.y-box(base).max.y,.00075)
for(const ear of all(base,'Clevis ear')){
  const b=box(ear),shaft=box(get('Full lid prop'))
  min('earToProp',Math.max(b.min.x-shaft.max.x,shaft.min.x-b.max.x),.00041)
}

// Clip projected iron triangles to a box under the stowed stick. The
// high points of two iron ribs are elsewhere, outside this footprint.
function clearanceUnder(o){
  const b=box(o)
  let top=-Infinity
  get('Scale and plate').traverse(m=>{
    if(!m.isMesh)return
    const c=box(m)
    if(c.max.y<=top||c.min.x>b.max.x||c.max.x<b.min.x||c.min.z>b.max.z||c.max.z<b.min.z)return
    triangles(m,points(m),(i,j,k)=>{
      let polygon=[i,j,k]
      for(const axis of ['x','z'])for(const dir of [-1,1]){
        polygon=clip(polygon,axis,(dir>0?b.min:b.max)[axis],dir)
      }
      for(const p of polygon)top=Math.max(top,p.y)
    })
  })
  return b.min.y-top
}
min('stowedToIron',clearanceUnder(get('Full lid prop')),.008)
const tack=box(get('Prop button')),p=tack.getCenter(V())
const restPoint=new T.Raycaster(p,V(0,-1,0)).intersectObject(get('Treble rib'),false)[0]
near(restPoint.point.y,tack.min.y)
min('clevisToIron',clearanceUnder(base),.015)

// Main roll, folded fly, stowed prop. The wood is clear of the side
// barrels throughout the lift as its radial distances stay invariant.
for(let i=0;i<=32;i++){
  hinge.rotation.x=-.536*i/32
  hinge.updateMatrixWorld(true)
  for(const [,moving]of side)for(const o of all(moving,'Knuckle')){
    const p=world(o);near(p.y,origin.y);near(p.z,origin.z)
  }
  min('woodToRim',box(main).min.y-.986,.0049)
}
hinge.rotation.x=0;hinge.updateMatrixWorld(true)
const up=V(0,1,0)
function contact(o,y,surface){
  const b=box(o),p=b.getCenter(V())
  near(b.min.y,y)
  for(let j=0;j<8;j++){
    const a=j*Math.PI/4
    const ray=new T.Raycaster(V(p.x+.0078*Math.cos(a),y+.0001,p.z+.0078*Math.sin(a)),up.clone().negate())
    near(ray.intersectObject(surface,false)[0].distance,.0001)
  }
}
const buttons=panel.children.filter(p=>p.name==='Lid button')
assert.equal(buttons.length,6);assert.equal(all(fly,'Lid button').length,4)
for(const o of buttons)contact(o,.986,rim)
for(const o of all(fly,'Lid button'))if(box(o).min.y<box(flap).min.y)contact(o,lid.max.y,main)

// With the desk withdrawn the fly swings up and over a half turn.
// During the first quadrant the fly is above the main lid. During
// the second its aft edge is clear forward of the main leading edge.
const railParts=flap.parent.children.filter(o=>o!==flap&&o.name!=='Lid button')
const fallboard=box(get('Fallboard'))
for(let i=0;i<=90;i++){
  fly.rotation.z=i*Math.PI/90
  fly.updateMatrixWorld(true)
  for(const o of all(fly,'Knuckle')){
    const p=world(o);near(p.x,fold.x);near(p.y,fold.y)
  }
  const b=box(flap)
  min('panelSweep',Math.max(b.min.y-lid.max.y,lid.min.x-b.max.x),.0026)
  min('fallboard',Math.min(...railParts.map(o=>box(o).min.y))-fallboard.max.y,.002)
}
const front=box(flap)
for(const o of railParts){
  const b=box(o)
  min('railToCheek',Math.min(b.min.z+.7075,.7075-b.max.z),.02)
}
near(front.min.y,lid.min.y);near(front.max.y,lid.max.y)
near(front.min.z,lid.min.z);near(front.max.z,lid.max.z)
near(front.min.x,.171);near(lid.min.x-front.max.x,.0027)
near(front.max.z,.7825)
for(const o of all(fly,'Lid button'))if(box(o).min.y<front.min.y)contact(o,.986,rim)
matchPose('closed')
if(app){
  // The same ray reaches middle C with only its blocker hidden.
  const z=app.keys.find(k=>k[0]===60)[1]
  for(const [name,eye]of [['fly',V(.47,1.65,z)],['blocks',V(-.16,.56,z)]]){
    const ray=new T.Raycaster(eye,V(.065,.7515,z).sub(eye).normalize())
    assert.equal(app.pick(ray),null)
    mesh(name).visible=false
    assert.equal(app.pick(ray),60)
    mesh(name).visible=true
  }
  const closed=mesh('fly').matrixWorld.clone()
  for(const name of ['keys','pedals','underside','trapwork','casters']){
    app.setOpenwork(false,name)
    assert(mesh('rest').visible)
    for(const part of moving)assert(mesh(part).matrixWorld.equals(new T.Matrix4()))
  }
  app.setOpenwork(false,'lacquer')
  assert(mesh('fly').matrixWorld.equals(closed)&&!mesh('rest').visible)
  for(const name of ['strings','exploded','hammers','panel','ribs']){
    app.setOpenwork(true,name)
    app.setLid('short')
    assert.equal(mesh('board').visible,name==='strings')
    assert.equal(mesh('blocks').visible,mesh('board').visible)
    for(const part of [...moving,'rest'])assert(!mesh(part).visible)
  }
  app.setOpenwork(false,'grand')
  near(mesh('mirror').matrixWorld.elements[5],Math.cos(.536-shortPitch))
  assert(mesh('rest').visible&&mesh('blocks').visible)
  assert.throws(()=>app.setLid('invalid'),RangeError)
  matchPose('closed')
  app.dispose()
}
console.log('Lid clearances in mm',clearances)
