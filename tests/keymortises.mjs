// Run directly on the source solids. Front parts get the same 10 µm
// position rounding as grand.bin. The action frame moves with the keys.
import assert from 'node:assert/strict'
import * as T from 'three'
import {keyboard} from '../src/instrument/piano/keyboard.mjs'
import {keyPlan,keyframe,sticks} from '../src/instrument/keyframe.mjs'
import {balanceHeight,register} from '../src/instrument/register.mjs'
import {keybed} from '../src/instrument/piano/keybed.mjs'
import {keyslip} from '../src/instrument/piano/keyslip.mjs'
import {hammerFrame} from '../src/instrument/hammer-frame.mjs'
import {shiftMm} from '../src/action/shift.mjs'

const V=(...p)=>new T.Vector3(...p),axis=1000*balanceHeight,steps=32
const front=new T.Group()
keyboard(front);front.position.y=.009;front.updateMatrixWorld(true)
const keys=front.children.filter(o=>o.userData.key).map(o=>{
  const {midi,black}=o.userData.key,b=new T.Box3().setFromObject(o)
  return [midi,(b.min.z+b.max.z)/2,+black]
})
assert.deepEqual(keys.map(k=>k[0]),Array.from({length:88},(_,i)=>21+i))
const plans=keyPlan(keys),row=sticks(keys),frame=keyframe(keys)
row.updateMatrixWorld(true);frame.updateMatrixWorld(true)

const report={}
function record(name,n){
  assert(Number.isFinite(n),name)
  report[name]=Math.min(report[name]??Infinity,n)
}
function solid(o,packed=false){
  const {index,attributes:{position}}=o.geometry
  const points=Array.from({length:position.count},(_,i)=>{
    const v=V().fromBufferAttribute(position,i).applyMatrix4(o.matrixWorld)
    if(packed)return V(...v.toArray().map(n=>Math.round(n*1e5)/100))
    return v.multiplyScalar(1000)
  })
  const tri=[]
  const at=i=>points[index?index.getX(i):i]
  for(let i=0;i<(index?.count??points.length);i+=3)tri.push([at(i),at(i+1),at(i+2)])
  return {name:o.name,points,tri,box:new T.Box3().setFromPoints(points)}
}
const noses=plans.map(({midi})=>front.children.filter(o=>o.userData.key?.midi===midi||
  o.name==='Key lip '+midi||o.userData.motion?.[1]===midi).map(o=>solid(o,true)))
const bodies=row.children[0].children.map((key,i)=>{
  const parts=[]
  key.traverse(o=>{
    if(!o.isMesh)return
    assert.equal(o.userData.note,i+21)
    parts.push(solid(o))
  })
  return parts
})
const ray=new T.Ray(),hit=V()
function read(parts,p,d){
  ray.set(p,d)
  let gap=Infinity
  for(const {tri}of parts)for(const [a,b,c]of tri)
    if(ray.intersectTriangle(a,b,c,false,hit))gap=Math.min(gap,p.distanceTo(hit))
  return gap
}

// Distance to the entire projected triangle, including interiors of the
// end caps. Contract X so the full oval pin becomes a circle.
function distance(points){
  let negative=false,positive=false,d=Infinity
  for(let i=0;i<3;i++){
    const {x,z}=points[i],q=points[(i+1)%3],dx=q.x-x,dz=q.z-z
    const cross=x*q.z-z*q.x
    negative||=cross<0;positive||=cross>0
    const f=T.MathUtils.clamp(-(x*dx+z*dz)/(dx*dx+dz*dz||1),0,1)
    d=Math.min(d,(x+f*dx)**2+(z+f*dz)**2)
  }
  return negative===positive?Math.sqrt(d):0
}

// Bound motion between samples, including rotation of the back edge
// toward the pin. Over each angular interval the maximum derivatives
// of X and Y bound the movement of every point in each triangle.
function sweep(parts,p,pin,atFront,moving=true){
  const centre=pin.box.getCenter(V()),tip=pin.box.max.y
  const shoulder=atFront?tip-26.08+5:0
  const head=pin.points.filter(v=>v.y>=shoulder-.0001)
  const rx=Math.max(...head.map(v=>Math.abs(v.x-centre.x)))
  const rz=Math.max(...head.map(v=>Math.abs(v.z-centre.z)))
  // Opposite the punchings, include the full round shank below the oval.
  const radius=moving?rz:rx,ratio=radius/rx,angle=moving?p.angle:0,n=moving?steps:1
  assert(Math.abs(rz-(atFront?.131:.146)*12.7)<.001&&rx>=rz-.001)
  assert(atFront?Math.abs(rx-2.10)<.001:Math.abs(rx-rz)<.001)
  const points=[V(),V(),V()],delta=angle/(2*n)
  const poses=Array.from({length:n},(_,i)=>[Math.sin((2*i+1)*delta),Math.cos((2*i+1)*delta)])
  for(const {tri,box,name}of parts){
    if(box.min.x>centre.x+8||box.max.x<centre.x-8)continue
    for(const t of tri){
      const dx=Math.max(...t.map(v=>Math.abs(v.x-p.balance)))
      const dy=Math.max(...t.map(v=>Math.abs(v.y-axis)))
      const vx=dx*Math.sin(angle)+dy,vy=dy*Math.sin(angle)+dx
      if(t.every(v=>v.x>centre.x+3+angle*vx)||t.every(v=>v.x<centre.x-3-angle*vx))continue
      for(const [s,c]of poses){
        let y=Infinity,base=Infinity
        for(let k=0;k<3;k++){
          const v=t[k],a=v.x-p.balance,b=v.y-axis
          const x=p.balance-centre.x+a*c-b*s,h=axis+a*s+b*c
          points[k].set(x*ratio,h,v.z-centre.z)
          y=Math.min(y,h)
          base=Math.min(base,h-x*s/c)
        }
        const lateral=distance(points)-radius-vx*delta
        const gap=Math.max(lateral,y-tip-vy*delta)
        assert(gap>.03,p.midi+' '+name+' against '+pin.name+' '+gap)
        record(!moving?'punching':atFront?'front':'balance',gap)
        if(moving&&atFront){
          // Below the oval the root is circular. Bound the *whole* key
          // at the far edge of that wider post, including inter-pose travel.
          const margin=base-(rx+vx*delta)*s/c-vy*delta-shoulder
          assert(margin>.55,'Root under '+name)
        }
      }
    }
  }
}

// Check the two exposed ends of each transverse plug against its own
// stock. Both plugs and balance buttons must clear independently moving
// neighbours. Clip to their swept X extent and project across the fan.
let plugs=0
function neighbours(list,i,angled){
  const own=list[i],p=plans[i],stock=own.find(o=>/^(Key stick|Natural|Sharp) /.test(o.name))
  const slope=angled?p.centre(244)-p.centre(243):0
  const shift=(v,m)=>Math.abs(v.x-m.balance)*(1-Math.cos(m.angle))+Math.abs(v.y-axis)*Math.sin(m.angle)
  for(const part of own.filter(o=>/lead |Key button /.test(o.name))){
    const plug=part.name.includes('lead ')
    if(plug)plugs++
    const centre=part.box.getCenter(V()),travel=Math.max(...part.points.map(v=>shift(v,p)))
    for(const side of [-1,1]){
      if(plug){
        const d=V(0,0,side)
        const exposure=read([part],centre,d)-read([stock],centre,d)
        assert(Math.abs(exposure-.04)<.011,'Plug seating '+part.name+' '+exposure)
      }
      const neighbour=list[i+side]
      if(!neighbour)continue
      const along=v=>side*(v.z-slope*(v.x-centre.x))
      const edge=Math.max(...part.points.map(along))+Math.abs(slope)*travel
      let gap=Infinity
      for(const {tri}of neighbour)for(const t of tri){
        const move=Math.max(...t.map(v=>shift(v,plans[i+side])))
        const a=part.box.min.x-travel-move,b=part.box.max.x+travel+move
        const check=v=>{gap=Math.min(gap,along(v)-Math.abs(slope)*move-edge)}
        for(let k=0;k<3;k++){
          const u=t[k],v=t[(k+1)%3]
          if(u.x>=a&&u.x<=b)check(u)
          for(const x of [a,b])if((u.x-x)*(v.x-x)<0)check(u.clone().lerp(v,(x-u.x)/(v.x-u.x)))
        }
      }
      assert(gap>.15,'Against neighbour '+part.name+' '+gap)
      record(plug?'lead':'button',gap)
    }
  }
}

for(const [i,p]of plans.entries()){
  const get=name=>solid(frame.getObjectByName(name+' '+p.midi))
  const top=get('Balance pin'),guide=get('Front pin'),wood=noses[i],stick=bodies[i]
  sweep(wood,p,guide,true)
  sweep(stick,p,top,false)
  sweep([get('Dip felt'),get('Front punching')],p,guide,true,false)
  const pack=[get('Balance bearing'),get('Balance cloth')]
  if(frame.getObjectByName('Balance punching '+p.midi))pack.push(get('Balance punching'))
  sweep(pack,p,top,false,false)
  // Check both halves of each bushing, a blind roof in the front and
  // a completely open centre path through the button and the stick.
  for(const f of [true,false]){
    const key=f?wood:stick,pin=f?guide:top
    const centre=pin.box.getCenter(V())
    const cloth=key.find(o=>o.name.includes('bushing'))
    assert(Math.abs(cloth.box.max.y-cloth.box.min.y-4.7625)<.011)
    const mid=centre.clone().setY(cloth.box.getCenter(V()).y)
    for(const side of [-1,1]){
      const d=V(0,0,side)
      const gap=read(key,mid,d)-read([pin],mid,d)
      assert(Math.abs(gap-(f?.10:.09))<.007,'Side fit '+p.midi)
    }
    const bottom=centre.clone().setY(700)
    const roof=read(key,bottom,V(0,1,0))+bottom.y
    if(f){
      assert(Math.abs(roof-cloth.box.min.y-21.6)<.011)
      const tip=pin.box.max.y
      const atDip=axis+(tip-axis)*Math.cos(p.angle)-(centre.x-p.balance)*Math.sin(p.angle)
      record('roof',roof-atDip)
      record('engagement',tip-cloth.box.max.y)
    }else assert.equal(roof,Infinity)
  }
  neighbours(noses,i,false);neighbours(bodies,i,true)
}
assert.equal(plugs,161)
assert(report.engagement>5&&report.roof>1.45)
console.log('Key mortises and guides passed',{keys:keys.length,steps,plugs,
  minimumMm:Object.fromEntries(Object.entries(report).map(([k,v])=>[k,+v.toFixed(5)]))})

// The end pins move with the cross rail. The guide plates belong to
// the lift-off cheeks. A guide must hold its pin down without blocking
// axial motion. Check the actual slot walls and the relief behind them.
const fixed=new T.Group()
keybed(fixed);keyslip(fixed);fixed.updateMatrixWorld(true)
const span=shiftMm(false)
const near=(a,b,e=.001)=>assert(Math.abs(a-b)<e,a+' vs '+b)
const all=(name,g=fixed)=>g.getObjectsByProperty('name',name)
const piece=(name,s=1,g=fixed)=>{
  const matches=all(name,g).filter(o=>new T.Box3().setFromObject(o,true).getCenter(V()).z*s>=0)
  assert.equal(matches.length,1,name)
  return solid(matches[0],true)
}
const rail=solid(front.getObjectByName('Key frame'),true)
const measures={}
const minimum=(k,v)=>{measures[k]=Math.min(measures[k]??Infinity,+v.toFixed(5))}
for(const s of [-1,1]){
  const guide=piece('Keyframe end pin',s,front),block=piece('Cheek block',s)
  const bronze=piece('Keyblock guide plate',s),throat=piece('Guide plate bearing',s)
  const {x,y}=guide.box.getCenter(V()),r=guide.box.max.x-x
  near(r,2.5);near(r,guide.box.max.y-y)
  const inside=V(0,0,-s),outside=V(0,0,s),up=V(0,1,0)
  const farEnd=box=>s>0?box.max.z:-box.min.z
  const tip=farEnd(guide.box),end=farEnd(rail.box)
  const through=read([rail],V(x,y,s*630),inside)
  near(630-through,s>0?guide.box.min.z:-guide.box.max.z)
  near(read([rail],V(x,y,s*605),V(1,0,0)),r)
  const back=end+read([block],V(x,y,s*end),outside)
  assert(back>=625)
  // A full cylinder encloses the chamfered nose. Project the complete
  // triangles onto its normal plane. The only tangent is at the top.
  for(const [part,gap]of [[throat,0],[bronze,.6],[block,2.5]]){
    const reach=part.tri.filter(t=>t.some(v=>s*v.z<=tip+span))
    const d=Math.min(...reach.map(t=>distance(t.map(v=>({x:v.x-x,z:v.y-y})))))
    near(d-r,gap)
    const z=part===block?621:part.box.getCenter(V()).z*s
    // A closed slot or a solid wall hiding behind the plate fails here.
    for(const dx of [-2.49,0,2.49]){
      const h=read([part],V(x+dx,675,s*z),up)+675
      assert(h>=y+r-.001&&h<705)
      if(part===throat)near(h,y+r)
    }
    for(const dir of [-1,1]){
      const play=read([part],V(x,y,s*z),V(dir,0,0))-r
      near(play,part===throat?.14:gap)
      if(part===throat)minimum('flank',play)
    }
  }
  const hardware=fixed.getObjectByName('Cheek guides').children
    .filter(o=>o.userData.train==='blocks').map(o=>solid(o,true)).filter(o=>s*o.box.getCenter(V()).z>0)
  const minZ=Math.min(...hardware.map(o=>s>0?o.box.min.z:-o.box.max.z))
  // Z is the only moving coordinate. The endpoint inequalities therefore
  // also cover every intermediate shift and the shorter concert stroke.
  for(const travel of [0,shiftMm(true),span]){
    const dz=travel*s,reach=tip+dz-farEnd(bronze.box)
    const pocket=back-tip-dz,hardwareGap=minZ-end-dz
    assert(reach>1.2&&pocket>3.1&&hardwareGap>.30)
    minimum('throughPlate',reach);minimum('pocketEnd',pocket);minimum('railToHardware',hardwareGap)
  }
}

const stop=piece('Shift stop screw'),pad=piece('Shift stop pad',1,front)
const {x:stopX,y:stopY}=stop.box.getCenter(V())
const aim=V(stopX+.3,stopY,600),toward=V(0,0,1)
const stopFace=read([stop],aim,toward)+600
near(stopFace,stop.box.min.z)
near(pad.box.min.z,rail.box.max.z)
near(pad.box.max.z,638-read([pad],aim.clone().setZ(638),V(0,0,-1)))
for(const concert of [false,true]){
  const setting=shiftMm(concert)
  for(let i=0;i<=32;i++){
    const moved=setting*i/32
    near(stopFace+setting-span-(pad.box.max.z+moved),setting-moved)
  }
  const cheek=piece('Cheek block')
  const floor=read([cheek],aim,toward)+600
  assert(stop.box.max.z+setting-span<floor-.35)
  near(read([cheek],V(stopX,stopY,621),V(1,0,0)),1.86)
}
for(const name of ['Keyframe end pin','Shift stop pad'])
  for(const m of all(name,front))assert.equal(m.userData.train,'keyframe')
assert.equal(fixed.getObjectByName('Shift stop screw').userData.train,'shiftstop')
for(const name of ['Cheek block','Keyblock guide plate','Guide plate bearing','Guide plate screw'])
  for(const m of all(name))assert.equal(m.userData.train,'blocks')

// A thin graphite facing underneath each overhang seats on the actual
// slider beyond the rear foot. Also check the rib below the bass stop.
const runners=frame.getObjectsByProperty('isMesh',true).map(o=>solid(o)).filter(({box:b})=>
  Math.abs(b.max.x-617)<.01&&Math.abs(b.min.x-392)<.01).sort((a,b)=>a.box.min.z-b.box.min.z)
assert.equal(runners.length,5)
const dags=all('Keyframe dag'),lips=all('Graphited bearing')
assert.equal(dags.length,runners.length);assert.equal(lips.length,dags.length)
const hangers=hammerFrame(keys.map((_,i)=>register(i)))
hangers.updateMatrixWorld(true)
let last=0
for(const o of hangers.getObjectsByProperty('isMesh',true)){
  const b=new T.Box3().setFromObject(o,true)
  if(b.min.y<.697)last=Math.max(last,b.max.x*1000)
}
for(const [i,o]of dags.entries()){
  const dag=solid(o,true),lip=solid(lips[i],true),run=runners[i]
  assert.equal(o.userData.train,'bed')
  near(dag.box.min.y,679);near(lip.box.min.y,run.box.max.y)
  assert(dag.box.min.x>last+4&&dag.box.max.y<698)
  const z=lip.box.getCenter(V()).z
  near(640-read([dag],V(640,685,z),V(-1,0,0)),632)
  const rear=600+read([dag],V(600,685,z),V(1,0,0))
  near(rear-run.box.max.x,3)
  for(const dz of [0,span]){
    for(const x of [610,616])for(const q of [-9,0,9]){
      const a=V(x,690,z+q),up=V(0,1,0)
      const bearing=read([lip],a,up)
      near(bearing,read([run],a.clone().setZ(a.z-dz),up))
      near(read([dag],a,up)-bearing,.20)
    }
    minimum('dagSide',Math.min(lip.box.min.z-run.box.min.z-dz,run.box.max.z+dz-lip.box.max.z))
  }
}
const rest=piece('Keyframe rest felt',-1),wood=piece('Keyframe rest block',-1)
near(wood.box.min.z,-707.5);near(wood.box.max.z,rest.box.min.z)
near(rest.box.max.z,runners[0].box.min.z)
assert(measures.dagSide>4.7)
console.log('Keyblock guide and stop clearances in mm',measures)

// Optional integration check after an instrument bake. Switching the
// regulation moves only the screw. Pressing the pedal brings the felt
// to it. Hiding the cheeks must take their stop screw with them.
if(process.argv.includes('--packed')){
  const {readFileSync}=await import('node:fs')
  const {createInstrument}=await import('../src/instrument/scene.mjs')
  const save=globalThis.fetch
  let app
  try{
    globalThis.fetch=async path=>new Response(readFileSync(new URL('../assets/'+path,import.meta.url)))
    app=await createInstrument({extensions:{has:()=>false},domElement:{clientHeight:742}})
    const get=name=>app.scene.getObjectByName(name)
    const screw=get('shiftstop'),cross=get('keyframe')
    assert(screw&&cross)
    const v=V(),p=cross.geometry.attributes.position
    let far=-Infinity
    for(let i=0;i<p.count;i++){
      v.fromBufferAttribute(p,i).multiplyScalar(1000)
      if(Math.abs(v.x-stopX)<6&&Math.abs(v.y-stopY)<6)far=Math.max(far,v.z)
    }
    near(far,pad.box.max.z)
    for(const concert of [false,true])for(const soft of [false,true]){
      app.setOpenwork(false,'grand')
      app.update(new Map(),false,0,{concert,soft})
      const at=new T.Box3().setFromObject(screw,true).min.z*1000
      near(at-far-1000*cross.position.z,soft?0:shiftMm(concert))
      for(const view of ['regulation','exploded','keybed','grand']){
        app.setOpenwork(view!=='grand',view)
        assert.equal(screw.visible,get('blocks').visible)
        assert.equal(screw.visible,view==='grand')
      }
    }
    console.log('Packed shift stop contact and visibility passed')
  }finally{globalThis.fetch=save;app?.dispose()}
}
