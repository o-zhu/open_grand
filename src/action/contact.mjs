import * as T from 'three'
import {H,shank,crown,stringY,smooth} from './linkage.mjs'
import {woolProfile} from './hammer.mjs'

const {PI,sin,cos,abs,min,max,sqrt,exp}=Math
const firstX=383,length=202

// The instrument template retains the light extruded cap. For examination
// at the single-action scale give the outer felt an actual curved surface
// across the width, with enough vertices to distinguish individual unisons.
function inspectionFelt(extra) {
  const points=[],index=[],uv=[]
  const edge=.08,half=10.71/2-edge
  const rows=[]
  for(let j=7;j>0;j--)rows.push([-half-edge*sin(j*PI/14),edge*(1-cos(j*PI/14))])
  for(let j=0;j<=76;j++)rows.push([half*(j/38-1),0])
  for(let j=1;j<=7;j++)rows.push([half+edge*sin(j*PI/14),edge*(1-cos(j*PI/14))])
  const arc=168,cheek=extra?28:14,columns=arc+1+cheek*2
  const add=(x,y,z)=>{
    points.push(x,y,z)
    uv.push((x+.2*z)/28,(y+.92*z)/28)
    return points.length/3-1
  }
  for(const [k,[z,inset]] of rows.entries()){
    const {r:radius,y:center,a:angle,flank:curve}=woolProfile(extra,inset)
    // The cut cheeks narrow to the staple. Blend with the circular cap.
    const flank=(sign,j)=>{
      const k=3*Math.floor(j/14),u=(j%14)/14,v=1-u
      const at=p=>v**3*curve[k][p]+3*v*v*u*curve[k+1][p]+3*v*u*u*curve[k+2][p]+u**3*curve[k+3][p]
      add(sign*at(0),at(1),z)
    }
    for(let j=0;j<cheek;j++)flank(-1,j)
    for(let j=0;j<=arc;j++){
      const f=j/arc*2-1,theta=angle*f*(.62+.38*f*f)
      add(radius*sin(theta),center+radius*cos(theta),z)
    }
    for(let j=cheek-1;j>=0;j--)flank(1,j)
    if(k)for(let j=0;j<columns;j++){
      const a=(k-1)*columns+j,b=(k-1)*columns+(j+1)%columns
      index.push(a,a+columns,b,b,a+columns,b+columns)
    }
  }
  for(const k of [0,rows.length-1]){
    const mid=add(0,24,rows[k][0])
    for(let j=0;j<columns;j++){
      const a=k*columns+j,b=k*columns+(j+1)%columns
      if(k)index.push(mid,b,a)
      else index.push(mid,a,b)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(points,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setAttribute('color',new T.BufferAttribute(new Float32Array(points.length).fill(1),3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

// World-space y offsets in mm at 1 mm intervals, held constant beyond the
// two cropped ends. Both the solid cores and copper follow the same data.
function displacement(w,x){
  const t=max(0,min(length,x)),i=min(length-1,Math.floor(t))
  return w[i]+(t-i)*(w[i+1]-w[i])
}

// Deform the crown against the round underside of each moving wire. An
// elastic halo around each groove fades across the felt. The pressure
// solver gives the peak deflection, not a measured 3-D strain field.
export function deformFelt(head,m,extra=0) {
  const base=head.getObjectByName('Felt crown')
  const felt=m.contactWool=m.white.clone()
  felt.onBeforeCompile=m.white.onBeforeCompile
  felt.vertexColors=true
  const original=base.geometry,restZ=base.position.z
  const g=inspectionFelt(extra)
  const shoulder=crown+extra-5.5
  const {position,normal,color}=g.attributes
  const rest=position.array.slice()
  position.setUsage(T.DynamicDrawUsage)
  normal.setUsage(T.DynamicDrawUsage)
  color.setUsage(T.DynamicDrawUsage)
  const active=[]
  for(let i=0;i<rest.length;i+=3)if(rest[i+1]>shoulder)active.push(i)
  let dirty=false
  const apply=(impact,q,course,shift)=>{
    if(!impact){
      if(!dirty)return
      base.position.z=restZ
      base.geometry=original
      base.material=m.white
      dirty=false
      return
    }else{
      base.position.z=0
      base.geometry=g
      base.material=felt
      const {wires,feltMm}=impact
      const c=cos(q),s=sin(q),r=course.radius,pitch=course.spacing
      const centerX=H[0]+shank*c-firstX,centerY=H[1]+shank*s-stringY-extra
      const width=1.20+r*.48+min(1,max(0,feltMm))*.58
      const invWidth=1/(2*width*width),n=wires.length
      const first=impact.soft&&!impact.concert&&n===3?1:0
      const pos=position.array,tint=color.array
      for(let k=0;k<active.length;k++){
        const i=active[k],x=rest[i],y=rest[i+1],z=rest[i+2]*head.scale.z+shift
        // First-order displacement of the loaded end of the twisting
        // shank. Fade the small tilt into the unmoving cheek below.
        const tilt=(impact.roll||0)*(z-shift)*smooth((y-shoulder)/3.5)
        const wx=centerX+x*c-y*s,wy=centerY+x*s+y*c+tilt
        let sink=0,shadow=0
        for(let j=first;j<n;j++){
          const dz=abs(z-(j-(n-1)/2)*(pitch+(wx-79)*course.fan))
          const h=wy-displacement(wires[j],wx)
          // Compression of the surrounding pad, constrained by the local
          // wire surface even on the steeply sloped shortest speaking lengths.
          const depth=min(max(0,feltMm),max(0,h))
          const halo=depth*exp(-dz*dz*invWidth)
          const exact=dz<r?h-r+sqrt(r*r-dz*dz):0
          sink=max(sink,halo,exact)
          shadow=max(shadow,exp(-max(0,-h)*1.35-dz*dz/(2.4+2.8*r*r)))
        }
        // Move along the world vertical while the hammer turns on its pin.
        sink-=tilt
        pos[i]=x-s*sink
        pos[i+1]=y-c*sink
        const shade=shadow*.86*smooth((y-shoulder)/2)
        tint[i]=1-shade*.93;tint[i+1]=1-shade;tint[i+2]=1-shade*1.06
      }
      g.computeVertexNormals()
      dirty=true
    }
    position.needsUpdate=normal.needsUpdate=color.needsUpdate=true
  }
  apply.dispose=()=>{
    apply(null)
    g.dispose()
    felt.dispose()
    delete m.contactWool
  }
  return apply
}

// Dynamic buffers are made only on first use. The regular straight cores
// and shared helix remain in the scene for instantaneous restoration.
export function deformStrings(parent,courses,helix) {
  let group,coreShape
  const bank=[]
  function allocate(i,wound) {
    if(!group){
      group=new T.Group()
      group.name='Displaced wires'
      parent.add(group)
      coreShape=new T.CylinderGeometry(1,1,length,24,length)
      coreShape.rotateZ(-PI/2)
      coreShape.translate(length/2,0,0)
    }
    const copy=(shape,name,material)=>{
      const mesh=new T.Mesh(shape.clone(),material)
      mesh.name=name
      mesh.frustumCulled=false
      for(const attr of ['position','normal'])mesh.geometry.attributes[attr].setUsage(T.DynamicDrawUsage)
      group.add(mesh)
      return mesh
    }
    const slot=bank[i]??={core:copy(coreShape,'Displaced wire '+(i+1),courses[i].core.material)}
    if(wound&&!slot.wrap)slot.wrap=copy(helix,'Displaced winding '+(i+1),courses[i].wrapping.material)
    return slot
  }
  function bend(mesh,source,w,sx,r,n,fan){
    const g=mesh.geometry,p=g.attributes.position,a=source.attributes.position.array
    const normal=g.attributes.normal,b=source.attributes.normal.array
    for(let i=0;i<3*n;i+=3){
      const x=a[i]*sx
      const d=displacement(w,x)
      const slope=.5*(displacement(w,x+1)-displacement(w,x-1))
      p.array[i]=x
      p.array[i+1]=a[i+1]*r+d
      p.array[i+2]=a[i+2]*r+x*fan
      // Inverse transpose of the axial/radial scaling and the two shears.
      const nx=b[i]*r/sx-b[i+1]*slope-b[i+2]*fan,ny=b[i+1],nz=b[i+2]
      const inv=1/sqrt(nx*nx+ny*ny+nz*nz)
      normal.array[i]=nx*inv
      normal.array[i+1]=ny*inv
      normal.array[i+2]=nz*inv
    }
    for(const attr of [p,normal]){
      attr.clearUpdateRanges()
      attr.addUpdateRange(0,3*n)
      attr.needsUpdate=true
    }
  }
  return (impact,course)=>{
    if(!impact&&!group?.visible)return
    if(group)group.visible=!!impact
    for(const [i,{core,wrapping}] of courses.entries()){
      const used=i<course.count
      core.visible=used&&!impact
      wrapping.visible=core.visible&&course.wound
      if(!impact)continue
      if(!used){
        if(bank[i])bank[i].core.visible=false
        if(bank[i]?.wrap)bank[i].wrap.visible=false
        continue
      }
      const slot=allocate(i,course.wound)
      const w=impact.wires[i]
      slot.core.visible=true
      slot.core.material=core.material
      const fan=course.fan*(i-(course.count-1)*.5)
      slot.core.position.set(firstX,core.position.y,core.position.z-101*fan)
      bend(slot.core,coreShape,w,1,core.scale.x,coreShape.attributes.position.count,fan)
      if(slot.wrap)slot.wrap.visible=course.wound
      if(course.wound){
        slot.wrap.position.copy(wrapping.position)
        slot.wrap.geometry.setDrawRange(0,helix.drawRange.count)
        // TubeGeometry draws six indices per cell and eight vertices per ring.
        const rings=helix.drawRange.count/(6*(helix.parameters.radialSegments))+1
        bend(slot.wrap,helix,w,wrapping.scale.x,course.radius,rings*(helix.parameters.radialSegments+1),fan)
      }
    }
  }
}
