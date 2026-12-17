// The pack stores every vertex in the world frame at full stick.
// Compose from that pose each time so repeated changes never accumulate.
import {Matrix4} from 'three'
import {pitch,shortPitch,pinY,pinZ,lift,board,foldX,foldRise,heel,joint} from './piano/lid-plan.mjs'

export const lidParts=['mirror','lid','fly','prop','half']
const translate=(...p)=>new Matrix4().makeTranslation(...p)
const turnX=t=>new Matrix4().makeRotationX(t)
const leaf=t=>translate(0,pinY,pinZ).multiply(turnX(-t)).multiply(translate(0,lift,-pinZ))
const stick=t=>translate(...heel).multiply(turnX(-t))
const fromLeaf=leaf(pitch).invert(),fromStick=stick(pitch).invert()

function position(angle,unfold,raise){
  const lid=leaf(angle).multiply(fromLeaf)
  const fly=unfold?leaf(angle).multiply(translate(foldX,board+foldRise,0))
    .multiply(new Matrix4().makeRotationZ(Math.PI))
    .multiply(translate(-foldX,-board-foldRise,0)).multiply(fromLeaf):lid
  const prop=stick(Math.PI/2).multiply(fromStick)
  const half=raise?stick(Math.PI/2).multiply(translate(0,joint,0))
    .multiply(turnX(Math.PI/2-angle)).multiply(translate(0,-joint,0)).multiply(fromStick):prop
  return {lid,mirror:lid,fly,prop,half}
}
const poses={
  full:Object.fromEntries(lidParts.map(name=>[name,new Matrix4()])),
  short:position(shortPitch,false,true),
  closed:position(0,true,false)
}

export function lidPoses(objects){
  let wanted='full',active='',preset='grand',removed=false,desk=true
  function apply(){
    const pose=!removed&&(preset==='grand'||preset==='lacquer')?wanted:'full'
    objects.rest.visible=desk&&!removed&&pose!=='closed'
    for(const name of lidParts){
      const mesh=objects[name]
      mesh.visible=!removed
      if(pose===active)continue
      mesh.matrixAutoUpdate=false
      mesh.matrix.copy(poses[pose][name])
      mesh.updateMatrixWorld(true)
    }
    active=pose
  }
  return {
    view(open,name){
      removed=open;preset=name
      apply()
    },
    setDesk(show){
      desk=!!show
      apply()
    },
    setLid(pose){
      if(typeof pose!=='string'||!Object.hasOwn(poses,pose))throw new RangeError('Unknown lid position')
      wanted=pose
      apply()
    }
  }
}
